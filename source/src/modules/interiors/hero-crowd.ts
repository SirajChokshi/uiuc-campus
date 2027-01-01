import * as THREE from 'three/webgpu';
import type { XZ } from '../../core/data.ts';
import { GROUP, type V3 } from '../../core/physics.ts';
import type { Ctx, Quality } from '../../core/types.ts';
import type { Anim, Appearance } from '../characters/api.ts';
import { INDOOR, isSeatActivity } from '../characters/climb/indoor/names.ts';
import type { NpcOptions } from '../pedestrians/api.ts';
import { edgeDist, inRect } from './geom.ts';
import { seatLift } from './int-interiors/stool-seats.ts';
import { roomIn, type HeroLevel, type HeroRoom, type HeroSpec, type Place } from './hero-spec.ts';

type HeroPerson = HeroSpec['people'][number];
import { Roster } from './int-interiors/after-dark-crowd.ts';
import { widen } from './int-interiors/bar-crowd.ts';

const OUTFITS = new Set<string>(['casual', 'student', 'staff', 'athlete']);
const ANIMS = new Set<string>(['idle', 'sit', 'talk', 'phone', 'interact', 'drink', 'cheer', 'wave', ...INDOOR]);
const ROOM: Record<Quality, [each: number, total: number]> = { low: [6, 6], medium: [16, 16], high: [16, 24], ultra: [16, 24] };
const EVERY = 0.5;
const JUMP = 8;
const FAR = 60;
const OVERLOOK = 0.25;
const SAME = 8, STAFF = 6, OTHER = 8;
const nearer = (come: number, go: number) => go - come > Math.max(0, come) * 0.3 + 4;

export interface Figure { p: HeroPerson; room: HeroRoom | null; seed: number; off: (() => void) | null;   opts?: NpcOptions; now?: () => XZ }
interface One extends Figure { f: Floor; at: V3; look: Appearance; anim: Anim; d: number; seen: number }

export interface Lively {
  dress(f: Figure, o: NpcOptions): void;
  lift?(f: Figure): number;
  shown(l: HeroLevel, fresh: boolean): void;
  gone(): void;
}
let liven: ((c: HeroCrowd, spec: HeroSpec) => Lively) | null = null;
export const livenCrowds = (make: typeof liven) => { liven = make; };
interface Floor { l: HeroLevel; all: One[]; on: One[]; away: One[]; quota: number; every?: One[] }

export function pick<T, K>(ranked: T[], aside: (t: T) => boolean, total: number, group: (t: T) => K, each = total): Set<T> {
  const out = new Set<T>(), n = new Map<K, number>(), keep = Math.round(total * OVERLOOK);
  const take = (t: T) => {
    const k = group(t), have = n.get(k) ?? 0;
    if (have >= each || out.has(t)) return;
    out.add(t); n.set(k, have + 1);
  };
  for (const t of ranked) if (out.size < keep && aside(t)) take(t);
  for (const t of ranked) { if (out.size >= total) break; take(t); }
  return out;
}

function wearOf(spec: HeroSpec, p: HeroPerson, i: number): Appearance {
  const seed = (Math.abs(Math.floor(p.at[0] * 7919 + p.at[1] * 104729)) + i) % 1e9;
  const studenty = /academic|research|dorm|library|union|student|dining/.test(spec.layout.kind);
  return { seed, outfit: (OUTFITS.has(p.outfit) ? p.outfit : studenty ? 'student' : 'casual') as Appearance['outfit'], ...(p.occupation && { occupation: p.occupation }), ...(p.shirt && { shirt: p.shirt }) };
}

function roomAt(l: HeroLevel, at: Place['at'], y?: number): HeroRoom | null {
  const r = roomIn(l, ...at, y);
  if (r) return r;
  let best: HeroRoom | null = null, gap = 3;
  for (const q of l.rooms) if (inRect(q.box, ...at, gap)) { const d = edgeDist(q.room.polygon, ...at); if (d < gap) { gap = d; best = q; } }
  return best;
}

export class HeroCrowd {
  private ctx: Ctx;
  private spec: HeroSpec;
  private total: number;
  private each: number;
  private floors = new Map<number, Floor>();
  private people = new Map<number, Floor>();
  private last: V3 = { x: NaN, y: 0, z: 0 };
  private here = 0;
  private room: HeroRoom | null = null;
  private level: HeroLevel | null = null;
  private t = 0;
  private tick = 0;
  private rays = 0;
  private busy = false;
  private fresh = false;
  private lively: Lively | null = null;
  private changed = false;
  private frustum = new THREE.Frustum();
  private roster: Roster<One, Floor> | null = null;
  private m = new THREE.Matrix4();
  private ball = new THREE.Sphere(new THREE.Vector3(), 1.5);

  constructor(ctx: Ctx, spec: HeroSpec) {
    this.ctx = ctx; this.spec = spec;
    const roster = (this.roster = Roster.of<One, Floor>(ctx, spec, {
      go: (f, o) => this.go(f, o), free: (o) => this.free(o),
      look: () => { this.tick++; this.rays = 16; const c = ctx.camera; c.updateMatrixWorld(); this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse), c.coordinateSystem); },
      afresh: () => { this.busy = true; this.fresh = false; this.afresh(ctx.services.player.position, this.level); if (this.level) this.tell(this.level, true); },
      wake: (fs) => {
        const me = ctx.services.player.position;
        this.rank(fs, me, me.x, me.z, true);
        for (const f of fs) f.away = f.all.filter((o) => !o.off);
        this.busy = true; this.t = 0;
        if (this.changed && this.level) this.tell(this.level, false);
      },
    }));
    if (roster) {
      const update = this.update.bind(this), arrive = this.arrive.bind(this);
      this.update = (dt, me, here) => { if (!(this.floors.size && roster.update(dt, this.floors))) update(dt, me, here); };
      this.arrive = () => { roster.arrive(); arrive(); };
    }
    if (spec.barCrowd) widen<Floor>(this, ctx, spec, ROOM[ctx.config.quality] ?? ROOM.high);
    [this.each, this.total] = ROOM[ctx.config.quality] ?? ROOM.high;
  }

  private of(l: HeroLevel) {
    let f = this.people.get(l.level);
    if (!f) {
      const g: Floor = (f = { l, all: [], on: [], away: [], quota: 0 });
      g.all = this.spec.people.filter((p) => p.level === l.level).map((p, i) => {
        const look = wearOf(this.spec, p, i);
        return { f: g, p, at: { x: p.at[0], y: p.y, z: p.at[1] }, room: roomAt(l, p.at, p.y), look, seed: look.seed ?? 0, anim: (ANIMS.has(p.anim) ? p.anim : 'idle') as Anim, off: null, d: 0, seen: 0 };
      });
      g.every = g.all;
      this.people.set(l.level, g);
    }
    this.roster?.ready(f, this.floors.get(l.level) === f, !this.floors.size);
    if (this.keep) this.narrow(f);
    return f;
  }

  keep: ((p: HeroPerson) => boolean) | null = null;
  keepAt: ((level: number, at: XZ) => boolean) | null = null;
  private narrow(f: Floor) {
    const keep = this.keep!, had = new Set(f.every!.map((o) => o.p)), listed = new Set(this.spec.people.filter((p) => p.level === f.l.level));
    if (had.size !== listed.size || [...listed].some((p) => !had.has(p))) {
      const every = f.every!.filter((o) => listed.has(o.p));
      for (const o of [...f.on]) if (!listed.has(o.p)) this.go(f, o);
      for (const p of listed) if (!had.has(p)) {
        const look = wearOf(this.spec, p, every.length);
        every.push({ f, p, at: { x: p.at[0], y: p.y, z: p.at[1] }, room: roomAt(f.l, p.at), look, seed: look.seed ?? 0, anim: (ANIMS.has(p.anim) ? p.anim : 'idle') as Anim, off: null, d: 0, seen: 0 });
      }
      f.every = every;
    }
    const all = f.every!.filter((o) => keep(o.p));
    for (const o of [...f.on]) {
      if (!keep(o.p)) { this.go(f, o); continue; }
      if (o.now && this.keepAt && !this.keepAt(o.p.level, o.now()) && Math.hypot(o.now()[0] - o.p.at[0], o.now()[1] - o.p.at[1]) > 0.3) this.restore(o);
    }
    f.away = f.away.filter((o) => keep(o.p) && listed.has(o.p));
    if (this.roster) this.roster.only(f, all); else f.all = all;
  }
  regroup(here: HeroLevel, settle = true) {
    if (!this.keep) return;
    for (const f of this.floors.values()) this.narrow(f);
    if (!settle || !this.floors.size) return;
    const me = this.ctx.services.player.position, floors = [...this.floors.values()];
    this.stand(here, me);
    this.rank(floors, me, me.x, me.z, true);
    for (const f of floors) {
      const room = f.quota - f.on.length, come = f.all.filter((o) => !o.off).sort((a, b) => a.d - b.d);
      for (const o of come.slice(0, Math.max(0, room))) this.come(f, o);
      f.away = f.all.filter((o) => !o.off);
    }
    this.busy = true; this.t = 0;
    if (this.changed) this.tell(here, false);
  }

  open(l: HeroLevel, here: HeroLevel, seen: (q: HeroLevel) => boolean) {
    const f = this.of(l);
    if (!(this.keep ? f.every!.length : f.all.length) || !this.ctx.services.pedestrians?.spawnNpc) return () => {};
    if (liven) this.lively ??= liven(this, this.spec);
    this.floors.set(l.level, f);
    const me = this.ctx.services.player.position, ls = this.spec.levels.filter((q) => q === l || seen(q)).map((q) => this.of(q));
    this.stand(here, me);
    this.rank(ls, me, me.x, me.z);
    const spare = this.moved(me) || !this.shown() ? this.total : this.total - this.shown(), want = f.quota;
    f.quota = Math.max(0, Math.min(want, spare));
    this.choose(f);
    f.quota = want;
    if (Number.isNaN(this.last.x)) this.mark(me);
    return () => {
      for (const o of f.on) { o.off?.(); o.off = null; }
      f.on = []; f.away = [];
      if (this.floors.get(l.level) === f) this.floors.delete(l.level);
    };
  }
  arrive() { this.fresh = true; }
  settle(here: HeroLevel) {
    this.busy = true; this.t = 0;
    const me = this.ctx.services.player.position;
    const fresh = this.moved(me);
    if (fresh && this.floors.size) this.afresh(me, here);
    this.fresh = false;
    if (this.floors.size) this.tell(here, fresh);
  }
  private afresh(me: V3, here: HeroLevel | null) {
    const floors = [...this.floors.values()];
    if (this.keep) for (const f of floors) this.narrow(f);
    this.stand(here, me); this.mark(me);
    this.rank(floors, me, me.x, me.z);
    for (const f of floors) this.choose(f);
  }
  reset() { this.last.x = NaN; this.fresh = false; this.room = null; this.level = null; this.lively?.gone(); }

  get all(): Figure[] { return [...this.floors.values()].flatMap((f) => f.all); }
  figure(p: HeroPerson): Figure | undefined { return this.floors.get(p.level)?.all.find((o) => o.p === p); }
  restore(f: Figure) { const o = f as One; if (o.off) { o.off(); if (this.keep && !this.keep(o.p)) { o.off = null; this.go(o.f, o); } else this.spawn(o); } }
  private tell(l: HeroLevel, fresh: boolean) { this.changed = false; this.lively?.shown(l, fresh); }

  private shown() { let n = 0; for (const f of this.floors.values()) n += f.on.length; return n; }
  private moved(me: V3) { return this.fresh || Number.isNaN(this.last.x) || Math.hypot(me.x - this.last.x, me.y - this.last.y, me.z - this.last.z) > JUMP; }
  private mark(me: V3) { this.last.x = me.x; this.last.y = me.y; this.last.z = me.z; }
  follow(me: V3) { if (!this.busy && this.floors.size && !this.fresh) { if (this.moved(me)) this.fresh = true; else this.mark(me); } }
  private stand(l: HeroLevel | null, me: V3) {
    if (!l) return;
    this.room = roomIn(l, me.x, me.z, me.y) ?? (this.level === l ? this.room : null);
    this.level = l; this.here = l.level;
  }
  private other(o: One, me: V3) { return o.f.l.level !== this.here && Math.abs(o.at.y - me.y) > 1.5; }
  private rank(floors: Floor[], me: V3, ax: number, az: number, hold = false) {
    this.roster?.muster(floors);
    const sum = floors.reduce((n, f) => n + f.all.length, 0);
    if (sum <= this.total && floors.every((f) => f.all.length <= this.each)) { for (const f of floors) f.quota = f.all.length; return; }
    const all: One[] = [];
    for (const f of floors) for (const o of f.all) {
      const up = this.other(o, me);
      o.d = Math.hypot(o.at.x - ax, (o.at.y - me.y) * 1.5, o.at.z - az) + (up ? OTHER : o.look.outfit === 'staff' ? -STAFF : 0) - (this.room && o.room === this.room ? SAME : 0);
      all.push(o);
    }
    const lean = (o: One) => o.d - (hold && o.off ? 4 : 0);
    all.sort((a, b) => lean(a) - lean(b));
    for (const f of floors) f.quota = 0;
    for (const o of pick(all, (o) => this.other(o, me) && Math.hypot(o.at.x - me.x, o.at.z - me.z) < FAR, this.total, (o) => o.f, this.each)) o.f.quota++;
  }
  private come(f: Floor, o: One) {
    if (this.keep && !this.keep(o.p)) return;
    this.spawn(o);
    f.on.push(o); this.changed = true;
  }
  private spawn(o: One) {
    const opts: NpcOptions = { indoor: true, anyFloor: true, anim: o.anim, appearance: o.look };
    if (this.lively) { this.lively.dress(o, opts); o.opts = opts; }
    o.at.y = o.p.y + (seatLift(o.p) || (this.lively?.lift?.(o) ?? 0));
    o.off = this.ctx.services.pedestrians.spawnNpc({ ...o.at }, o.p.yaw, opts);
  }
  private go(f: Floor, o: One) {
    this.changed = true;
    o.off?.(); o.off = null;
    f.on.splice(f.on.indexOf(o), 1);
  }
  private choose(f: Floor) {
    const keep = f.all.length > f.quota ? [...f.all].sort((a, b) => a.d - b.d) : f.all, want = new Set(keep.slice(0, f.quota));
    for (const o of [...f.on]) if (!want.has(o)) this.go(f, o);
    for (const o of f.all) if (!o.off && want.has(o)) this.come(f, o);
    f.away = keep.slice(f.quota);
  }

  update(dt: number, me: V3, here: number) {
    if (!this.busy || !this.floors.size) return;
    const jumped = this.moved(me);
    if (!jumped && (this.t -= dt) > 0) return;
    this.t = EVERY; this.fresh = false;
    const level = this.spec.levels.find((l) => l.level === here) ?? null, floors = [...this.floors.values()];
    if (floors.every((f) => !f.away.length)) { this.mark(me); this.busy = false; return; }
    if (jumped) { this.afresh(me, level); if (level) this.tell(level, true); return; }
    const mx = me.x - this.last.x, mz = me.z - this.last.z, step = Math.hypot(mx, mz);
    const lead = step < 0.2 ? 0 : Math.min(3, step * 4) / step;
    this.mark(me);
    this.stand(level, me);
    this.rank(floors, me, me.x + mx * lead, me.z + mz * lead, true);
    this.tick++; this.rays = 16;
    const cam = this.ctx.camera;
    cam.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), cam.coordinateSystem);
    floors.sort((a, b) => a.quota - a.on.length - (b.quota - b.on.length));
    for (const f of floors) if (f.away.length || f.on.length > f.quota) this.swap(f, me);
    if (this.changed && level) this.tell(level, false);
  }

  private swap(f: Floor, me: V3) {
    const out = [...f.on].sort((a, b) => b.d - a.d);
    f.away.sort((a, b) => a.d - b.d);
    let k = 0, swaps = 0, spare = this.total - this.shown();
    const gone = (): One | null => {
      while (k < out.length && k < 6) { const o = out[k++]; if (this.free(o)) return o; }
      return null;
    };
    const leave = (o: One) => { this.go(f, o); f.away.push(o); spare++; };
    while (f.on.length > f.quota) { const o = gone(); if (!o) return; leave(o); }
    let leaving: One | null = null;
    for (const o of f.away.slice(0, 8)) {
      if (swaps >= 3) break;
      const full = f.on.length >= f.quota || spare <= 0, next = leaving ?? out[k];
      if (full && (!next || !nearer(o.d, next.d))) break;
      if (Math.hypot(o.at.x - me.x, o.at.z - me.z) < 1.5 && Math.abs(o.at.y - me.y) < 2) continue;
      if (this.sees(o)) continue;
      if (full) {
        leaving ??= gone();
        if (!leaving || !nearer(o.d, leaving.d)) break;
        leave(leaving); leaving = null;
      }
      f.away.splice(f.away.indexOf(o), 1);
      this.come(f, o); swaps++; spare--;
    }
  }

  private free(o: One) {
    if (this.sees(o)) return false;
    if (o.now) return true;
    return this.ctx.services.pedestrians.near(o.at.x, o.at.z, 0.3).some((q) => Math.abs(q.position.y - o.at.y) < 0.3 && q.state === 'npc' && !q.reaction);
  }

  private sees(o: One): boolean {
    if (Math.abs(o.seen) === this.tick) return o.seen > 0;
    const s = this.look(o);
    o.seen = s ? this.tick : -this.tick;
    return s;
  }
  private look({ at: home, anim, now }: One) {
    const q = now?.(), at = q ? { x: q[0], y: home.y, z: q[1] } : home;
    const me = this.ctx.services.player.position, d = Math.hypot(at.x - me.x, at.z - me.z), c = this.ctx.camera.position;
    if (d > FAR + 1) return false;
    this.ball.center.set(at.x, at.y + 0.9, at.z);
    if (!this.frustum.intersectsSphere(this.ball)) return this.ball.center.distanceTo(c) < 3;
    const top = anim === 'sit' || isSeatActivity(anim) ? 1.25 : 1.65;
    return this.clear(c, at, top) || this.clear(c, at, top * 0.6);
  }
  private clear(c: V3, at: V3, up: number) {
    if (this.rays-- <= 0) return true;
    const dx = at.x - c.x, dy = at.y + up - c.y, dz = at.z - c.z, l = Math.hypot(dx, dy, dz);
    return l < 1 || !this.ctx.physics.raycast(c, { x: dx / l, y: dy / l, z: dz / l }, l - 0.6, GROUP.static);
  }
}
