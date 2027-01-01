
import type { XZ } from '../../../core/data.ts';
import { GROUP, groups, RAPIER } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Anim } from '../../characters/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Guide } from '../bugactors/guide.ts';
import { clamp, dist, Path } from '../nav.ts';
import { keepGoing } from '../people-cops/keepgoing.ts';
import { OffDuty } from '../people-cops/offduty.ts';
import { ASCENT } from './climb.ts';
import { covered, landing, outside, shore, through, via } from './porch.ts';
import type { Host, Officer } from '../tactics/host.ts';
import { block, inside, meets, round, Snags, splice, type Around, type Block } from './detour.ts';

export interface Runner extends Officer { path: Path | null; s: number; goal: XZ; barred: boolean; car: { v: Vehicle } | null }
export interface Post extends Host { cops: Runner[]; startBust(): void }

interface Hop { ax: number; az: number; ay: number; bx: number; bz: number; by: number; t: number; len: number; up: number; speed: number }
interface Gait {
  look: number; up: number; shore: boolean;
  laid: Path | null; until: number;
  ax: number; az: number; t: number; sx: number; sz: number;
  stuck: number;
  fails: number;
  hx: number; hz: number; hung: number;
  hold: number; holdAt: XZ;
  waitX: number; waitZ: number; waits: number;
  hop: Hop | null; hopped: number;
  trail: number;
}

const WALLS = GROUP.static | GROUP.prop;
const MASK = groups(GROUP.all, WALLS);
const FLAGS = RAPIER.QueryFilterFlags.EXCLUDE_SENSORS;
const ID = { x: 0, y: 0, z: 0, w: 1 };
const body = new RAPIER.Capsule(0.2, 0.26);
const ray = new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 1, y: 0, z: 0 });
const rest = (v: Vehicle) => Math.abs(v.speed) < 2.5;

export class Stride {
  readonly snags = new Snags();
  readonly tally = { detours: 0, hops: 0, stalls: 0, moved: 0 };
  readonly crumbs: XZ[] = [];
  private vaults: XZ[] = [];
  ways?: { move(c: Runner, dt: number): boolean; guide?: Guide };
  private kept = false;
  private offDuty: OffDuty;
  private ctx: Ctx;
  private h: Post;
  private gaits = new WeakMap<Runner, Gait>();
  private budget = 0;
  private stamp = -1;
  private reach: number;
  private porch: { x: number; z: number; at: XZ | null; t: number } | null = null;
  wades: (far: number) => boolean = () => true;
  foot: (x: number, y: number, z: number, lx: number, lz: number) => XZ | null = () => null;
  climb: (c: Runner) => void = () => {};
  toSteps?: (c: Runner) => void;

  constructor(ctx: Ctx, h: Host) {
    this.ctx = ctx; this.h = h as Post;
    this.reach = ctx.config.quality === 'low' ? 60 : 80;
    this.offDuty = new OffDuty(h.obs, (ax, az, bx, bz, y) => {
      const l = dist(ax, az, bx, bz), dx = (bx - ax) / l, dz = (bz - az) / l;
      if (this.cast(ax, y + 0.9, az, dx, dz, l)) return false;
      for (const v of ctx.services.vehicles?.near((ax + bx) / 2, (az + bz) / 2, l / 2 + 4) ?? []) {
        const b = block(v.position.x, v.position.z, v.yaw, v.size.x, v.size.z, 0.4);
        if (!inside(b, ax, az) && meets(b, ax, az, dx, dz, l) < l) return false;
      }
      return true;
    });
  }

  start() {
    const ev = this.ctx.events, mark = () => {
      const p = this.ctx.services.player.position;
      if (!this.h.wanted.level || this.h.indoors) return;
      this.vaults.push([p.x, p.z]); if (this.vaults.length > 12) this.vaults.shift();
    };
    ev.on('player:traverse', mark);
    ev.on('player:jump', mark);
  }

  reset() { this.porch = null; this.snags.clear(); this.crumbs.length = 0; this.vaults.length = 0; }

  track() {
    const p = this.ctx.services.player, cr = this.crumbs;
    if (this.h.indoors || p.mode !== 'foot') return;
    const { x, z } = p.position, l = cr[cr.length - 1], d = l ? dist(l[0], l[1], x, z) : 99;
    if (d < 2) return;
    if (d > 15) cr.length = 0;
    if (!this.h.seen && this.h.wanted.unseen > 3) return;
    cr.push([x, z]);
    if (cr.length > 60) cr.shift();
  }

  private of(c: Runner): Gait {
    let g = this.gaits.get(c);
    if (!g) this.gaits.set(c, (g = { look: (c.id % 7) * 0.04, up: 0, shore: false, laid: null, until: 0, ax: c.position.x, az: c.position.z, t: 0, sx: 0, sz: 0, stuck: 0, fails: 0, hx: c.position.x, hz: c.position.z, hung: 0, hold: 0, holdAt: [0, 0], waitX: 0, waitZ: 0, waits: 0, hop: null, hopped: -9, trail: 0 }));
    return g;
  }

  stranded(c: Runner) { const g = this.gaits.get(c); return !!g && g.fails >= 2 && (g.stuck > 4 || g.hold > this.ctx.time - 1); }

  hopping(c: Runner) { return !!this.gaits.get(c)?.hop; }

  private get P() { return this.ctx.services.player; }

  pre(c: Runner, dt: number): boolean {
    if (!this.kept && this.ways?.guide) {
      this.kept = true;
      const w = this.ctx.physics.world;
      keepGoing(this.ways.guide, (ax, az, bx, bz, y, half) => {
        const l = dist(ax, az, bx, bz);
        if (!(l >= 0.02) || !Number.isFinite(y)) return true;
        const dx = (bx - ax) / l, dz = (bz - az) / l;
        ray.dir.x = dx; ray.dir.z = dz;
        for (let i = 0; i < 4; i++) {
          const side = i & 1 ? half : -half;
          ray.origin.x = ax - dz * side; ray.origin.z = az + dx * side; ray.origin.y = y + (i < 2 ? 0.68 : 1.15);
          const hit = w.castRayAndGetNormal(ray, l, true, FLAGS, MASK);
          if (hit && hit.timeOfImpact > 0.01 && Math.abs(hit.normal.y) < 0.6) return false;
        }
        return true;
      });
    }
    if (this.ways?.move(c, dt)) return true;
    const now = this.ctx.time;
    if (this.stamp !== now) { this.stamp = now; this.budget = 2; }
    if (c.state === 'leave' || c.state === 'patrol') this.offDuty.watch(c, dt, this.P.position);
    if (c.state !== 'chase' && c.state !== 'search' && c.state !== 'return') { const g = this.gaits.get(c); if (g) { g.hop = null; g.hold = 0; } return false; }
    const g = this.of(c), o = c.position, p = this.P;
    if (g.hop) return this.fly(c, g, g.hop, dt);
    const dp = dist(o.x, o.z, p.position.x, p.position.z);
    if (c.state !== 'chase') g.hold = 0;
    if (g.hold > now) {
      if (dist(this.h.known[0], this.h.known[1], g.holdAt[0], g.holdAt[1]) < (g.waits > 1 ? 16 : 6) && !this.h.indoors) { this.stand(c, dt); return true; }
      g.hold = 0; g.fails = Math.min(g.fails, 1); c.repath = 0;
    }
    if (c.wait > 0) { this.settle(c, g); return false; }
    if (c.barred && c.state === 'chase' && g.shore && (!c.path || c.s > c.path.len - 0.8) && !this.h.indoors) { g.shore = false; if (!this.follow(c, g)) { this.pause(c, g, 6); return true; } }
    if ((g.t += dt) >= 0.6) {
      const going = c.state === 'chase' ? !this.h.indoors && dp > (this.P.vehicle ? 5 : 3) && dist(o.x, o.z, c.goal[0], c.goal[1]) > 2.5 : !!c.path && c.s < c.path.len - 1;
      const went = dist(o.x, o.z, g.ax, g.az);
      if (going && (went < 0.45 || (g.stuck > 0 && dist(o.x, o.z, g.sx, g.sz) < 1.3))) { if (!g.stuck) { g.sx = g.ax; g.sz = g.az; } g.stuck += g.t; }
      else { if (went > 1.5 && g.hung < 2.5) g.fails = Math.max(0, g.fails - 0.5); g.stuck = 0; }
      if (!going || dist(o.x, o.z, g.hx, g.hz) > 4) { g.hx = o.x; g.hz = o.z; g.hung = 0; }
      else g.hung += g.t;
      g.t = 0; g.ax = o.x; g.az = o.z;
      if ((g.stuck >= 0.6 || (g.hung >= 4 && g.fails >= 2)) && (this.budget > 0 || g.stuck >= 1.5)) this.recover(c, g, dp);
    }
    if (c.state === 'chase' && dp < ASCENT && (dp < 12 || this.porch?.at)) {
      const at = this.porch?.at;
      if (g.up > 0.08 && at && dist(o.x, o.z, at[0], at[1]) < 1.5) g.up = 0.08;
      if ((g.up -= dt) <= 0) { g.up = 0.4 + (c.id % 4) * 0.05; this.climb(c); }
    }
    if (c.path && dp < 120 && (g.look -= dt) <= 0 && this.budget > 0) {
      g.look = dp < 60 ? 0.25 : 0.6;
      this.ahead(c, g, dp < this.reach);
    }
    return false;
  }

  rouse(c: Runner) { const g = this.gaits.get(c); if (g) { g.hold = g.fails = g.hung = g.waits = g.until = 0; g.laid = null; this.settle(c, g); } }

  private settle(c: Runner, g: Gait) { g.t = 0; g.stuck = 0; g.ax = c.position.x; g.az = c.position.z; }

  private stand(c: Runner, dt: number) {
    const o = c.position, p = this.P.position;
    c.age += dt; c.wait -= dt; c.timer -= dt; c.speed = 0; c.stuck = 0; c.anchor = [o.x, o.z]; c.anchorT = 0;
    const want = Math.atan2(-(p.x - o.x), -(p.z - o.z)), d = Math.atan2(Math.sin(want - c.yaw), Math.cos(want - c.yaw));
    c.yaw += clamp(d, -6 * dt, 6 * dt);
    this.h.anim(c, c.id % 3 === 0 ? 'hands_on_hips' : c.id % 3 === 1 ? 'look_around' : 'talk');
    c.ch.object.position.set(o.x, o.y, o.z); c.ch.object.rotation.y = c.yaw;
    if (dist(o.x, o.z, p.x, p.z) < 160) c.ch.update(dt);
  }

  planned(c: Runner) {
    const g = this.gaits.get(c);
    if (c.state === 'chase' && !this.h.indoors) { this.approach(c); this.toSteps?.(c); }
    if (!g || !c.path) return;
    const old = g.laid;
    if (old && g.until > 0 && c.path !== old) {
      const o = c.position, s = old.project(o.x, o.z, 0, g.until + 2);
      if (s.d < 1 && s.s < g.until - 0.5) {
        const e = old.at(g.until), on = c.path.project(e.x, e.z, 0, g.until * 2 + 10);
        if (on.d < 4) {
          const keep: XZ[] = [[o.x, o.z]];
          for (let i = 1; i < old.pts.length; i++) if (old.cum[i] > s.s + 0.05 && old.cum[i] < g.until - 0.05) keep.push(old.pts[i]);
          keep.push([e.x, e.z]);
          this.lay(c, g, keep, c.path, on.s);
          return;
        }
      }
    }
    g.laid = null; g.until = 0;
    const p = this.P.position, dp = dist(c.position.x, c.position.z, p.x, p.z);
    if (c.state === 'chase' && c.barred && dp < 120 && g.fails < 3) this.follow(c, g);
    if (dp < 120 && this.budget > 0 && c.path) this.ahead(c, g, dp < this.reach);
  }

  private approach(c: Runner) {
    const obs = this.h.obs, o = c.position, [tx, tz] = c.goal;
    if (!covered(obs, tx, tz) || !obs.inBounds(tx, tz, 2) || covered(obs, o.x, o.z) || dist(o.x, o.z, tx, tz) > 220) return;
    const direct = c.path?.pts.length === 2, straight = direct && through(obs, o.x, o.z, tx, tz, 2) > 3;
    if (obs.inBuilding(tx, tz)) {
      if (!direct && !c.barred && !this.known(tx, tz)) return;
      const at = this.landingAt(tx, tz), near = dist(o.x, o.z, tx, tz);
      if (!at) {
        if (!straight || through(obs, o.x, o.z, tx, tz, 2) <= 12) return;
        const side = outside(obs, tx, tz);
        if (side && dist(o.x, o.z, side[0], side[1]) < 4) return;
        const way = side && via(obs, o.x, o.z, side, tx, tz);
        if (way) { c.path = way; c.s = 0; c.barred = c.barred && way.len < 25; } else this.toShore(c, near < 60);
        return;
      }
      const way = via(obs, o.x, o.z, at, tx, tz);
      if (way) { c.path = way; c.s = 0; c.barred = false; if (near < Math.max(15, dist(at[0], at[1], tx, tz) + 4)) this.of(c).trail = this.ctx.time + 4; }
      else if (straight) this.toShore(c, true);
      return;
    }
    if (!straight && !c.barred) return;
    this.toShore(c, !this.wades(through(obs, o.x, o.z, tx, tz, 1.5)));
  }

  private toShore(c: Runner, barred: boolean) {
    const way = shore(this.h.obs, c.position.x, c.position.z, c.goal[0], c.goal[1], ((c.id % 5) - 2) * 2.5);
    c.path = way; c.s = 0; c.barred = barred;
    if (barred && way && !this.h.obs.inBuilding(c.goal[0], c.goal[1])) this.of(c).shore = true;
    if (barred) c.repath = Math.max(c.repath, 1.5);
  }

  known(x: number, z: number) { const q = this.porch; return q && dist(q.x, q.z, x, z) < 1.5 ? q.at : null; }

  private landingAt(x: number, z: number): XZ | null {
    const q = this.porch, now = this.ctx.time, p = this.P.position;
    if (q && dist(q.x, q.z, x, z) < 1 && now - q.t < (q.at ? 10 : 5)) return q.at;
    if (dist(p.x, p.z, x, z) > 6) return null;
    let tries = 0;
    const at = landing(this.h.obs, x, z, 16, (lx, lz) => (tries++ < 10 && this.foot(x, p.y, z, lx, lz)) || false);
    this.porch = { x, z, at, t: now };
    return at;
  }

  private lay(c: Runner, g: Gait, pts: XZ[], path: Path, s: number) {
    const len = new Path(pts).len;
    c.path = g.laid = splice(pts, path, s); g.until = len; c.s = 0;
  }

  private follow(c: Runner, g: Gait) {
    const cr = this.crumbs, o = c.position, p = this.P.position;
    if (cr.length < 3 || dist(c.goal[0], c.goal[1], p.x, p.z) > 4 || (covered(this.h.obs, p.x, p.z) && !this.h.obs.inBuilding(p.x, p.z))) return false;
    if (this.porch?.at && dist(this.porch.x, this.porch.z, p.x, p.z) < 2) return false;
    let k = -1, bd = 14;
    for (let i = cr.length - 1; i >= 0; i--) { const d = dist(o.x, o.z, cr[i][0], cr[i][1]); if (d < bd) { bd = d; k = i; } }
    if (k < 0 || k >= cr.length - 2) return false;
    if (this.h.obs.crosses(o.x, o.z, cr[k][0], cr[k][1], true)) return false;
    if (bd > 0.5 && this.cast(o.x, o.y + 0.9, o.z, (cr[k][0] - o.x) / bd, (cr[k][1] - o.z) / bd, bd)) return false;
    const pts: XZ[] = [[o.x, o.z], ...cr.slice(k), [p.x, p.z]];
    c.path = g.laid = new Path(pts); g.until = c.path.len; c.s = 0; c.barred = false; g.trail = this.ctx.time + 6;
    return true;
  }

  private blocks(c: Runner, x: number, z: number, r: number) {
    const out: Block[] = [];
    for (const v of this.ctx.services.vehicles?.near(x, z, r + 6) ?? []) {
      if (!rest(v) || Math.abs(v.position.y - c.position.y) > 3 || (c.state === 'return' && v === c.car?.v)) continue;
      if (dist(v.position.x, v.position.z, x, z) > r + v.size.z / 2) continue;
      out.push(block(v.position.x, v.position.z, v.yaw, v.size.x, v.size.z, 0.42));
    }
    return out;
  }

  private cast(x: number, y: number, z: number, dx: number, dz: number, len: number) {
    const hit = this.ctx.physics.raycast({ x, y, z }, { x: dx, y: 0, z: dz }, len, WALLS);
    return hit && hit.dist > 0.01 && Math.abs(hit.normal.y) < 0.6 ? hit : null;
  }

  private obstructed(path: Path, s: number, span: number, bs: Block[], y: number, feel: boolean) {
    let a = path.at(s);
    for (let d = 0; d < span; d += 2.5) {
      const e = Math.min(span, d + 2.5), b = path.at(s + e), l = dist(a.x, a.z, b.x, b.z);
      if (l < 0.05) break;
      const dx = (b.x - a.x) / l, dz = (b.z - a.z) / l;
      let hit = Infinity;
      for (const k of bs) hit = Math.min(hit, meets(k, a.x, a.z, dx, dz, l, -0.04));
      if (feel) { const w = this.cast(a.x, y + 0.9, a.z, dx, dz, Math.min(l, hit)); if (w) return d + w.dist; }
      if (hit < Infinity) return d + hit;
      a = b;
    }
    return Infinity;
  }

  private ahead(c: Runner, g: Gait, feel: boolean) {
    const path = c.path!, o = c.position, left = path.len - c.s;
    if (left < 1) return;
    if (path === g.laid && c.s < g.until - 0.8 && g.trail < this.ctx.time) return;
    const s = path.project(o.x, o.z, c.s, 8), span = Math.min(left, clamp(c.speed * 0.8, 5.5, 9)), m = path.at(s.s + span / 2);
    const bs = this.blocks(c, m.x, m.z, span / 2 + 1);
    if (!bs.length && !feel) return;
    const hit = this.obstructed(path, s.s, span, bs.filter((b) => !inside(b, o.x, o.z)), o.y, feel);
    if (hit === Infinity) return;
    if (feel && hit < 1.6 && this.tryHop(c, g, path.at(s.s + hit + 0.2), false)) return;
    this.detour(c, g, Math.min(left, hit + 7), feel, false);
  }

  private ground(c: Runner, bs: Block[], feel: boolean, cx: number, cz: number, r: number, tight = false): Around {
    const obs = this.h.obs, o = c.position, y = o.y, w = this.ctx.physics.world;
    const inB = obs.inBuilding(o.x, o.z);
    const mine = bs.filter((b) => inside(b, o.x, o.z)), others = mine.length ? bs.filter((b) => !mine.includes(b)) : bs;
    const snags = this.snags.near(cx, cz, r + 8, this.ctx.time).filter((q) => dist(q.x, q.z, o.x, o.z) > 0.6);
    const at = { x: 0, y: 0, z: 0 };
    const buried = feel && !!w.intersectionWithShape({ x: o.x, y: y + 0.95, z: o.z }, ID, body, FLAGS, MASK);
    const loose = this.gaits.get(c)!.trail > this.ctx.time || inB;
    return {
      open: (x, z) => {
        for (const b of others) if (inside(b, x, z, tight ? -0.06 : 0.03)) return false;
        for (const b of mine) if (inside(b, x, z, -0.5)) return false;
        if (!loose && !obs.free(x, z, tight ? 0.3 : 0.36)) return false;
        if (feel && !buried) {
          at.x = x; at.z = z; at.y = (loose ? y : this.h.groundY(x, z, y)) + 0.95;
          if (w.intersectionWithShape(at, ID, body, FLAGS, MASK)) return false;
        }
        return true;
      },
      cost: snags.length ? (x, z) => { for (const q of snags) if (Math.abs(q.x - x) < 1.2 && Math.abs(q.z - z) < 1.2) return 3; return 0; } : undefined,
      link: loose ? undefined : (ax, az, bx, bz) => !obs.crosses(ax, az, bx, bz, false),
    };
  }

  private detour(c: Runner, g: Gait, span: number, feel: boolean, hard: boolean) {
    this.budget -= hard ? 2 : 1;
    const path = c.path!, o = c.position, s0 = path.project(o.x, o.z, c.s, 8).s;
    let s1 = Math.min(path.len, s0 + span), e = path.at(s1);
    const r = dist(o.x, o.z, e.x, e.z) / 2 + 8, cx = (o.x + e.x) / 2, cz = (o.z + e.z) / 2;
    const bs = this.blocks(c, cx, cz, r + 5), G = this.ground(c, bs, feel, cx, cz, r, hard && g.fails > 1);
    for (let i = 0; i < 10 && s1 < path.len && !G.open(e.x, e.z); i++) { s1 = Math.min(path.len, s1 + 1.5); e = path.at(s1); }
    const L = dist(o.x, o.z, e.x, e.z);
    if (L < 0.8) return false;
    const w = this.ctx.physics.world, fine = hard;
    const G2 = feel ? { ...G, link: (ax: number, az: number, bx: number, bz: number) => {
      if (G.link && !G.link(ax, az, bx, bz)) return false;
      const l = dist(ax, az, bx, bz);
      if (l >= 1) return !this.cast(ax, this.h.groundY(ax, az, o.y) + 0.9, az, (bx - ax) / l, (bz - az) / l, l);
      if (!fine || l < 0.05) return true;
      ray.origin.x = ax; ray.origin.y = this.h.groundY(ax, az, o.y) + 0.9; ray.origin.z = az; ray.dir.x = (bx - ax) / l; ray.dir.z = (bz - az) / l;
      const hit = w.castRayAndGetNormal(ray, l, true, FLAGS, MASK);
      return !hit || hit.timeOfImpact < 0.01 || Math.abs(hit.normal.y) > 0.6;
    } } : G;
    const row = bs.length > 1;
    const res = round(G2, o.x, o.z, e.x, e.z, (hard || row) && L > 12 ? 0.7 : feel || row ? 0.6 : 0.5, hard ? 11 : row ? 10 : 5.5, hard ? 1400 : row ? 1100 : feel ? 450 : 700);
    if (res.pts.length < 2) return false;
    if (!res.whole && (!hard || new Path(res.pts).len < 2)) { g.look = 0.8; return false; }
    this.tally.detours++;
    g.trail = path === g.laid && g.trail > this.ctx.time ? g.trail : 0;
    const [lx, lz] = res.pts[res.pts.length - 1], on = path.at(s1 + 0.5), jl = dist(lx, lz, on.x, on.z) || 1;
    if (!res.whole && (bs.some((b) => meets(b, lx, lz, (on.x - lx) / jl, (on.z - lz) / jl, jl) < jl) || (G2.link && !G2.link(lx, lz, on.x, on.z)))) {
      c.path = g.laid = new Path(res.pts); g.until = c.path.len; c.s = 0; c.repath = Math.max(c.repath, 1.5);
      return true;
    }
    this.lay(c, g, res.pts, path, s1);
    return true;
  }

  private recover(c: Runner, g: Gait, dp: number) {
    const o = c.position, now = this.ctx.time, feel = dp < 90;
    g.fails = Math.floor(g.fails) + 1;
    if (g.fails === 1) this.tally.stalls++;
    const again = g.waits > 0 && dist(o.x, o.z, g.waitX, g.waitZ) < 4;
    if (!again) g.waits = 0;
    const ended = !c.path || c.s > c.path.len - 1;
    if (c.state === 'chase' && ended) {
      if (!again && g.fails < 3 && this.follow(c, g)) return;
      if (g.stuck > 1 && dist(o.x, o.z, c.goal[0], c.goal[1]) < 25 && this.tryHop(c, g, { x: c.goal[0], z: c.goal[1] }, true)) return;
      if (feel && !again && g.fails < 3 && dist(o.x, o.z, c.goal[0], c.goal[1]) < 30) {
        const was = c.path;
        c.path = new Path([[o.x, o.z], c.goal]); c.s = 0;
        if (this.detour(c, g, 30, true, true) && c.path) {
          const e = c.path.at(g.until);
          if (dist(e.x, e.z, c.goal[0], c.goal[1]) < 2.5) { c.barred = false; c.repath = 3; return; }
        }
        c.path = was; g.laid = null; g.until = 0;
      }
      if (c.barred || again || g.fails >= 3) { this.pause(c, g, 2.5); return; }
      return;
    }
    if (!c.path) return;
    const t = c.path.at(c.s + 1.2);
    this.snags.add(t.x, t.z, now);
    const long = g.stuck >= (c.state === 'chase' ? 1.5 : 2.4) || (again && (g.waits > 1 || g.stuck >= 1.2)) || (g.hung >= 4 && g.fails >= 3);
    if (feel && g.fails >= 2 && this.tryHop(c, g, t, true)) return;
    if (!long) { this.detour(c, g, 8 + Math.min(g.fails, 4) * 2, feel, true); return; }
    if (feel && g.fails < 2 && this.tryHop(c, g, t, true)) return;
    if (c.state !== 'chase') { c.path = null; g.stuck = g.hung = g.fails = 0; c.stuck = 0; c.repath = 0; c.timer = 0; return; }
    if (!this.visible(o.x, o.y, o.z) && dp > (again ? 6 : 10) && this.rejoin(c, g)) return;
    this.pause(c, g, 2);
  }

  private pause(c: Runner, g: Gait, s: number) {
    g.waits = g.waits && dist(c.position.x, c.position.z, g.waitX, g.waitZ) < 4 ? g.waits + 1 : 1; g.waitX = c.position.x; g.waitZ = c.position.z;
    g.hold = this.ctx.time + s * Math.min(3, g.waits); g.holdAt = [this.h.known[0], this.h.known[1]];
    g.laid = null; g.until = g.hung = 0; c.path = null; c.repath = 0; c.barred = true;
    this.settle(c, g);
    if (g.waits > 2 && !this.visible(c.position.x, c.position.y, c.position.z)) { g.hold = 0; if (this.rejoin(c, g)) g.fails = 0; else g.hold = this.ctx.time + s; }
  }

  visible(x: number, y: number, z: number) {
    const cam = this.ctx.camera, dx = x - cam.position.x, dz = z - cam.position.z, d = Math.hypot(dx, dz);
    if (d > 110) return false;
    const e = cam.matrixWorld.elements, l = Math.hypot(e[8], e[10]) || 1;
    if ((-e[8] * dx - e[10] * dz) / (l * (d || 1)) < 0.35 && d > 3) return false;
    if (!this.h.obs.sees(cam.position.x, cam.position.z, x, z)) return false;
    const dy = y + 1.2 - cam.position.y, n = Math.hypot(dx, dy, dz) || 1;
    const hit = this.ctx.physics.raycast(cam.position, { x: dx / n, y: dy / n, z: dz / n }, n, GROUP.static);
    return !hit || hit.dist > n - 1;
  }

  private rejoin(c: Runner, g: Gait) {
    const o = c.position, obs = this.h.obs, p = this.P.position;
    if (this.P.mode === 'foot' && dist(o.x, o.z, p.x, p.z) > 35 && !this.h.inView(o.x, o.z)) { g.stuck = Math.max(g.stuck, 4.2); g.fails = Math.max(g.fails, 2); return false; }
    for (let k = 0; k < 16; k++) {
      const a = Math.atan2(c.goal[1] - o.z, c.goal[0] - o.x) + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.4, r = 4 + (k % 4) * 3;
      const x = o.x + Math.cos(a) * r, z = o.z + Math.sin(a) * r;
      if (!obs.free(x, z, 1) || dist(x, z, p.x, p.z) < 12 || this.ctx.services.vehicles?.near(x, z, 5).length) continue;
      const y = this.h.groundY(x, z);
      if (this.visible(x, y, z)) continue;
      if (this.ctx.physics.raycast({ x, y: y + 20, z }, { x: 0, y: -1, z: 0 }, 19.5, GROUP.static)) continue;
      o.x = x; o.y = y; o.z = z;
      c.ch.object.position.set(x, y, z);
      c.path = null; c.repath = 0; c.anchor = [x, z]; c.anchorT = 0; c.stuck = 0; g.laid = null; g.until = g.fails = g.hung = g.waits = 0;
      this.settle(c, g); this.tally.moved++;
      return true;
    }
    return false;
  }

  private tryHop(c: Runner, g: Gait, t: { x: number; z: number }, forced: boolean) {
    const o = c.position, now = this.ctx.time;
    if (c.state !== 'chase' || now - g.hopped < 1.2) return false;
    if (!forced && !this.vaults.some((v) => dist(v[0], v[1], o.x, o.z) < 6)) return false;
    const l = dist(o.x, o.z, t.x, t.z);
    if (l < 0.3) return false;
    const dx = (t.x - o.x) / l, dz = (t.z - o.z) / l, ph = this.ctx.physics;
    const low = ph.raycast({ x: o.x, y: o.y + 0.75, z: o.z }, { x: dx, y: 0, z: dz }, 1.6, WALLS | GROUP.vehicle) ?? ph.raycast({ x: o.x, y: o.y + 0.4, z: o.z }, { x: dx, y: 0, z: dz }, 1.6, WALLS | GROUP.vehicle);
    const bs = this.blocks(c, o.x + dx * 2, o.z + dz * 2, 3);
    let near = low?.dist ?? Infinity;
    for (const b of bs) near = Math.min(near, meets(b, o.x, o.z, dx, dz, 1.6, -0.42));
    const mapped = !this.h.obs.clear(o.x, o.z, o.x + dx * 1.5, o.z + dz * 1.5);
    if (near === Infinity && !(forced && mapped)) return false;
    if (near === Infinity) near = 0.6;
    let top = 0;
    for (let d = near + 0.15; d < near + 3; d += 0.3) {
      const x = o.x + dx * d, z = o.z + dz * d;
      const hit = ph.raycast({ x, y: o.y + 2.4, z }, { x: 0, y: -1, z: 0 }, 3.4, WALLS | GROUP.vehicle | GROUP.ground);
      if (!hit || hit.dist < 0.01) return false;
      const up = hit.point.y - o.y;
      if (up > top) top = up;
      if (top > (forced ? 1.5 : 1.25)) return false;
      if (up < 0.35 && d > near + 0.3 && !bs.some((b) => inside(b, x, z, -0.2))) {
        const lx = x + dx * 0.45, lz = z + dz * 0.45;
        if (this.h.obs.inBuilding(lx, lz) || this.h.obs.crosses(o.x, o.z, lx, lz, true) || !this.h.obs.free(lx, lz, 0.3, false)) return false;
        if (this.cast(o.x, o.y + top + 0.7, o.z, dx, dz, d + 0.45)) return false;
        const C = this.ctx.services.characters, ly = this.h.groundY(lx, lz, o.y);
        if (Math.abs(ly - o.y) > 1) return false;
        const len = clamp((d + 0.45) / 4.5, 0.55, 0.95);
        const anim: Anim = C.clipInfo?.('vault') ? 'vault' : 'jump';
        if (anim === 'jump' || !c.ch.oneShot?.(anim, { seconds: len })) this.h.anim(c, 'jump');
        g.hop = { ax: o.x, az: o.z, ay: o.y, bx: lx, bz: lz, by: ly, t: 0, len, up: Math.max(0.35, top * 0.8), speed: (d + 0.45) / len };
        g.hopped = now; this.tally.hops++;
        c.yaw = Math.atan2(-dx, -dz);
        if (dist(o.x, o.z, this.P.position.x, this.P.position.z) < 25) this.ctx.services.audio?.play('jump', { at: { x: o.x, y: o.y, z: o.z }, volume: 0.5 });
        return true;
      }
    }
    return false;
  }

  private fly(c: Runner, g: Gait, j: Hop, dt: number) {
    j.t = Math.min(1, j.t + dt / j.len);
    const o = c.position, k = j.t, y = j.ay + (j.by - j.ay) * k, arc = Math.sin(Math.PI * k) * j.up;
    o.x = j.ax + (j.bx - j.ax) * k; o.z = j.az + (j.bz - j.az) * k; o.y = y;
    c.age += dt; c.stuck = 0; c.anchor = [o.x, o.z]; c.anchorT = 0;
    if (c.anim.startsWith('jump')) c.ch.air?.(Math.cos(Math.PI * k) * 3, { airtime: j.len });
    c.ch.object.position.set(o.x, y + arc, o.z); c.ch.object.rotation.y = c.yaw;
    c.ch.update(dt);
    if (k >= 1) {
      g.hop = null; c.speed = Math.max(c.speed, Math.min(5, j.speed)); c.path = null; c.repath = 0; g.laid = null; g.until = 0; g.fails = 0;
      if (c.anim.startsWith('jump')) c.anim = '';
      this.settle(c, g);
    }
    return true;
  }
}
