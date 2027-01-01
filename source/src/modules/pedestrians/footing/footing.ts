import type { Agent, State } from '../agent.ts';
import { bandAt, type Band, type Corridor } from '../corridor.ts';
import { walkEdge, type NetHit, type WEdge, type WNode } from '../network.ts';
import type { Sim } from '../sim.ts';
import type { Spot } from '../spots.ts';
import { clamp, crosses, dist, segT, type Sample } from '../util.ts';
import { SeatWays } from '../ncrowd/seatway.ts';
import { Pockets } from '../people-street/pockets.ts';
import { gaveUp, rounds } from '../people-street/snags.ts';
import { Around, lengthOf, type Clearance } from './around.ts';
import { Lanes, type CurbSource } from './lanes.ts';
import { linked, mend, plain, roomAt, type Mending } from './mend.ts';
import { sweep } from './sweep.ts';

export type Goal = NonNullable<Agent['goal']>;
export interface Way { pts: number[]; i: number;   out?: boolean; tries?: number;   detour?: boolean;   by?: [number, number] }
interface Escape { x: number; z: number; hit?: NetHit; over: number }
type Pt = { x: number; z: number };

export interface FootingHost {
  curb?: CurbSource;
  built: boolean;
  rejoin(a: Agent): void;
  setEdge(a: Agent, e: WEdge, dir: number, s: number): void;
  ensure(e: WEdge): void;
  slice?: number;
  place(a: Agent): void;
  leaveSpot(a: Agent): void;
  release(a: Agent): void;
  aloft(a: Agent): boolean;
  taken(x: number, z: number, y: number, r: number): boolean;
}

const STRAIGHT: number[] = [];
const GRAZE = 1.2;
const RANGE = 90;
const WALLS = 75;
const FAST = 8;
const RIDING = 45;
const BY = 1.2;
const q: Sample = { x: 0, z: 0, dx: 0, dz: 0 };
const band: Band = { lo: 0, hi: 0, min: 0, max: 0 };
const A: Pt = { x: 0, z: 0 }, B: Pt = { x: 0, z: 0 };
const still = (s: State) => s === 'idle' || s === 'chat' || s === 'phone';
const barred = (e: WEdge, n: WNode) => !!e.corridor?.barred && n === (e.corridor.barred === 'a' ? e.a : e.b);
const gapTo = (e: WEdge, x: number, z: number) => { const b = e.line.box(); return dist(Math.max(b[0] - x, 0, x - b[2]), Math.max(b[1] - z, 0, z - b[3])); };
const follower = (a: Agent) => !!a.group && a.group.leader !== a;

export class Footing {
  readonly lanes: Lanes;
  readonly around: Around;
  readonly seats: SeatWays;
  private pockets: Pockets;
  readonly target: Pt = { x: 0, z: 0 };
  private range = RANGE;
  wallRange = WALLS;
  private todo = new Map<WEdge, { shown: Corridor; raw: Corridor }>();
  private due = 0;
  private left: WEdge[] = [];
  private job: { e: WEdge; c: Corridor; run: Mending } | null = null;
  private young = new Set<WEdge>();
  private sim: Sim;
  private h: FootingHost;
  private clock = 0;
  private seen = 0;
  private spent = 0;
  private rest = 0;
  private memo = new Map<string, { pts: number[] | null; at: number }>();
  private joined = new WeakMap<Corridor, Map<WEdge, { c: Corridor; ok: boolean }>>();

  constructor(sim: Sim, host: FootingHost) {
    this.sim = sim; this.h = host;
    this.lanes = new Lanes(sim.net, host.curb);
    this.around = new Around(sim.obs, this.lanes);
    this.seats = new SeatWays(sim.obs, (x, z) => this.lanes.on(x, z), () => sim.time);
    this.pockets = new Pockets(sim, { host, opens: (e, c, n) => this.joins(e, c, n, true), pending: (e) => (this.todo.has(e) && this.reaches(e)) || this.job?.e === e, usable: (e) => this.usable(e), settle: (a) => this.settle(a) });
  }
  reset() { this.pockets.reset(); this.memo.clear(); this.lost.clear(); this.severed.length = 0; this.clock = this.seen = 0; this.left = []; this.young.clear(); this.range = this.reach(); }

  private own(a: Agent) { const g = a.goal; return g?.way?.by ? this.spare(a) : g?.free ?? (a.spot?.anchor ? undefined : a.spot?.prop); }
  spare(a: Agent) {
    const g = a.goal!, b = g.way!.by!;
    return (a.position.x - b[0]) ** 2 + (a.position.z - b[1]) ** 2 < BY * BY ? g.free : undefined;
  }

  private clearance(a: Agent, road: Clearance['road'], ignore = this.own(a)): Clearance {
    const { x: x0, y, z: z0 } = a.position, g = a.goal, inside = this.h.taken(x0, z0, y, 0.3), end = !!g && this.h.taken(g.x, g.z, y, 0.3);
    return { road, ignore, taken: (x, z, r) => this.h.taken(x, z, y, r * 0.7) && !(inside && (x - x0) ** 2 + (z - z0) ** 2 < 6) && !(end && (x - g!.x) ** 2 + (z - g!.z) ** 2 < 6) };
  }
  private inRoad(a: Agent) { return this.lanes.on(a.position.x, a.position.z) && !this.h.aloft(a); }
  across(ax: number, az: number, bx: number, bz: number) { return this.lanes.over(ax, az, bx, bz) > GRAZE; }

  sameSide(a: Agent, x: number, z: number) { return !this.across(a.position.x, a.position.z, x, z); }
  fits(s: Spot, x: number, z: number) { return s.kind === 'seat' || !this.barred(x, z); }
  barred(x: number, z: number) { return this.lanes.drawn && this.lanes.on(x, z); }

  rows(x: number, z: number) { return this.lanes.drawn && this.lanes.by(x, z) ? 5 : 3; }


  mend(e: WEdge, c: Corridor) {
    if (e.deck) return c;
    const was = e.corridor;
    this.todo.delete(e);
    if (was?.cutOff) { c.cutOff = true; this.severed.push(e); }
    if (plain(e, c, this.sim.obs, this.lanes)) return c;
    const near = this.reaches(e);
    if (this.h.slice !== undefined || !near) {
      if (!was && this.sim.populating) this.young.add(e);
      this.todo.set(e, { shown: near && was && this.mended.has(was) ? was : c, raw: c });
      return this.todo.get(e)!.shown;
    }
    const run = this.mending(e, c);
    for (;;) { const r = run.next(); if (r.done) return r.value; }
  }
  private mended = new WeakSet<Corridor>();
  private reaches(e: WEdge) {
    const f = this.sim.focus;
    return gapTo(e, f.x, f.z) < this.range + 15;
  }
  private *mending(e: WEdge, c: Corridor): Mending {
    let built = false;
    if (e.through && this.h.built) {
      built = true;
      for (const f of [0.1, 0.5, 0.9]) {
        e.line.sample(e.len * f, q);
        const b = this.sim.obs.buildingAt(q.x, q.z);
        if (b?.landmark && !this.sim.obs.outlined.has(b.id)) built = false;
      }
    }
    const out = yield* mend(e, c, this.sim.obs, this.lanes, e.shift ?? 0, built);
    if (out.closed || out.barred) this.severed.push(e);
    this.mended.add(out);
    return out;
  }
  mendNow(e: WEdge, now: boolean) {
    this.young.delete(e);
    const t = this.todo.get(e);
    if (!now || !t || e.corridor !== t.shown) return;
    this.todo.delete(e);
    const c = t.shown !== t.raw ? t.raw : { ...t.raw, lo: t.raw.lo.slice(), hi: t.raw.hi.slice(), min: t.raw.min.slice(), max: t.raw.max.slice() };
    const run = this.mending(e, c);
    for (;;) { const r = run.next(); if (r.done) { if (t.shown.cutOff) r.value.cutOff = true; e.corridor = r.value; return; } }
  }
  private catchUp(dt: number) {
    const f = this.sim.focus, now = performance.now();
    const end = now + (this.h.slice ?? 1) * (this.sim.populating ? 1 : this.range < RANGE ? 0.25 : 0.5) * clamp(dt * 60, 1, 2.5);
    let listed = this.left.length > 0;
    do {
      if (!this.job) {
        if (!listed) {
          listed = true;
          const gap = new Map<WEdge, number>();
          const x = f.x + f.vx * 2, z = f.z + f.vz * 2;
          for (const e of this.todo.keys()) { const d = gapTo(e, x, z); if (d < this.range + 15) gap.set(e, d); }
          this.left = [...gap.keys()].sort((a, b) => gap.get(b)! - gap.get(a)!);
        }
        const e = this.left.pop();
        if (!e) return;
        const t = this.todo.get(e);
        if (!t) continue;
        this.todo.delete(e);
        if (e.corridor !== t.shown) continue;
        const c = t.raw, w: Corridor = t.shown !== c ? c : { ...c, lo: c.lo.slice(), hi: c.hi.slice(), min: c.min.slice(), max: c.max.slice() };
        this.job = { e, c: t.shown, run: this.mending(e, w) };
      }
      const { e, c, run } = this.job, r = run.next();
      if (!r.done) continue;
      this.job = null;
      if (e.corridor !== c || this.todo.has(e)) continue;
      e.corridor = r.value;
      if (c.cutOff) r.value.cutOff = true;
      if (r.value.spine && !r.value.closed) this.severed.push(e);
      if (this.young.has(e)) { this.young.delete(e); if (r.value !== c) this.resettle(e); }
    } while (performance.now() < end);
  }
  private resettle(e: WEdge) {
    const c = e.corridor!, gone = this.closed(e);
    if (!gone && !c.spine) return;
    if (!this.sim.populating) return;
    for (const a of this.sim.agents.slice()) {
      if (!a.alive || a.edge !== e || a.goal || a.state !== 'walk' || follower(a)) continue;
      const raw = a.dir > 0 ? a.s : e.len - a.s, all = a.group ? a.group.members.slice() : [a];
      if (gone || raw < c.from || raw > c.to) { for (const b of all) this.sim.remove(b); continue; }
      const dx = a.position.x, dz = a.position.z;
      this.h.place(a);
      const mx = a.position.x - dx, mz = a.position.z - dz;
      for (const b of all) {
        if (b !== a) {
          if (mx * mx + mz * mz > 1) { this.sim.remove(b); continue; }
          b.position.x += mx; b.position.z += mz;
        }
        b.checkX = b.position.x; b.checkZ = b.position.z; b.coast = false; b.coasted = 0;
      }
    }
  }

  closed(e: WEdge) { return !!(e.corridor?.closed || e.corridor?.cutOff); }

  private severed: WEdge[] = [];
  private prune() {
    for (let n = 0; this.severed.length && n < 4; n++) this.pockets.examine(this.severed.pop()!);
  }

  joins(e: WEdge, c: WEdge, n: WNode, ground = false) {
    const k = e.corridor, m = c.corridor;
    if (!k || !m) return true;
    if (m.closed || (!ground && m.cutOff && !k.cutOff) || barred(c, n) || barred(e, n)) return false;
    if ((!k.solid && e.through) || (!m.solid && c.through) || c.deck || e.deck || k.closed) return true;
    let row = this.joined.get(k);
    if (!row) this.joined.set(k, (row = new Map()));
    const had = row.get(c);
    if (had && had.c === m) return had.ok;
    const obs = this.sim.obs;
    let ok = true;
    if (obs.busy(n.x, n.z)) {
      roomAt(e, e.a === n ? Math.min(e.len, 1) : Math.max(0, e.len - 1), A);
      roomAt(c, c.a === n ? Math.min(c.len, 1) : Math.max(0, c.len - 1), B);
      ok = linked(obs, A.x, A.z, B.x, B.z);
      if (!ok) {
        const na = { ...roomAt(e, e.a === n ? 0 : e.len) }, nb = roomAt(c, c.a === n ? 0 : c.len);
        ok = linked(obs, na.x, na.z, nb.x, nb.z) && dist(na.x - nb.x, na.z - nb.z) < 1;
      }
    }
    if (!ok) this.severed.push(e, c);
    row.set(c, { c: m, ok });
    return ok;
  }

  weigh(a: Agent, c: WEdge, n: WNode, w: number) {
    if (a.dist > this.range || (a.dist >= 80 && !c.corridor)) return this.closed(c) ? 0 : w;
    this.h.ensure(c);
    if (!this.joins(a.edge!, c, n)) return 0;
    return w * this.pockets.weigh(a, c, n);
  }

  approach(a: Agent, e: WEdge) {
    if ((a.state !== 'walk' && a.state !== 'cross') || e.kind === 'crossing') return;
    a.state = this.lanes.on(a.position.x, a.position.z) ? 'cross' : 'walk';
  }

  trailing(a: Agent, e: WEdge | null, st: State): State {
    if (st !== 'walk' || !e || a.dist > this.range || !(e.corridor?.curbside || e.cross || a.goal || a.group!.leader.goal || e.corridor?.approach)) return st;
    return this.lanes.on(a.position.x, a.position.z) && !this.h.aloft(a) ? 'cross' : st;
  }

  look(a: Agent, e: WEdge, look: number, speed: number) {
    const c = e.corridor!;
    if (c.spine) {
      const raw = a.dir > 0 ? a.s : e.len - a.s, i = clamp(Math.round((raw / e.len) * c.last), 0, c.last);
      return c.max[i] - c.min[i] < 1.2 ? a.s + 0.8 + speed * 0.2 : a.s + 1 + speed * 0.3;
    }
    return look;
  }


  private find(ax: number, az: number, bx: number, bz: number, c: Clearance, limit?: number) {
    const k = `${Math.round(ax * 2)},${Math.round(az * 2)},${Math.round(bx * 4)},${Math.round(bz * 4)},${c.road},${c.ignore ?? ''},${c.tag ?? ''}`;
    const f = `!${Math.round(ax / 2)},${Math.round(az / 2)},${Math.round(bx / 2)},${Math.round(bz / 2)},${c.road},${c.ignore ?? ''},${c.tag ?? ''},${limit ?? ''}`;
    const now = this.sim.time, had = this.memo.get(k) ?? this.memo.get(f);
    if (had && now - had.at < (had.pts ? 20 : 60)) return had.pts;
    this.spent++;
    const pts = this.around.find(ax, az, bx, bz, c, limit);
    if (this.memo.size > 300) this.memo.clear();
    this.memo.set(pts ? k : f, { pts, at: now });
    return pts;
  }

  plan(a: Agent, g: Goal): boolean {
    if (g.way) return true;
    const p = a.position, d = Math.hypot(g.x - p.x, g.z - p.z);
    if (a.dist > this.range || d < 0.5 || this.h.aloft(a)) { g.way = { pts: STRAIGHT, i: 0 }; return true; }
    const to = g.next ?? g, own = this.own(a);
    if (g.then === 'door' && a.mind?.rider === 'on') return this.route(a, g, 'any', true);
    const over = this.lanes.over(p.x, p.z, to.x, to.z);
    if (over > GRAZE) {
      if (this.lanes.on(p.x, p.z)) {
        const e = this.escape(p.x, p.z, a);
        if (e && !(g.then === 'route' && over <= e.over + 1)) { this.h.leaveSpot(a); this.leave(a, e); return false; }
        return this.route(a, g, 'out', true);
      }
      if (g.then !== 'route') return this.drop(a, false);
      if (this.sim.time - a.refused > 8) { a.refused = this.sim.time; return this.drop(a, true); }
      return this.route(a, g, 'out', true);
    }
    if (own !== undefined && d < 1.6) { g.way = { pts: STRAIGHT, i: 0 }; return true; }
    if (g.free !== undefined && this.visitor(a, g, over > 0 ? 'any' : 'keep')) return true;
    return this.route(a, g, over > 0 ? 'any' : 'keep', false);
  }

  private visitor(a: Agent, g: Goal, road: 'keep' | 'any') {
    const p = a.position, coming = g.then === 'spot' && !!a.spot?.anchor && a.spot.anchor !== 'seat';
    if (!coming && !(g.then === 'route' && a.visited)) return false;
    a.visited = false;
    const by: [number, number] = coming ? [g.x, g.z] : [p.x, p.z], len = dist(g.x - p.x, g.z - p.z) || 1, ux = ((g.x - p.x) / len) * BY, uz = ((g.z - p.z) / len) * BY;
    if (!sweep(this.sim.obs, coming ? p.x : p.x + ux, coming ? p.z : p.z + uz, coming ? g.x - ux : g.x, coming ? g.z - uz : g.z, 0.15)) return false;
    const base = this.clearance(a, road), obs = this.sim.obs;
    const c: Clearance = { road, ignore: g.free, tag: 'v', taken: (x, z, r) => !!base.taken!(x, z, r) || ((x - by[0]) ** 2 + (z - by[1]) ** 2 > BY * BY * 0.7 && obs.hits(x, z, r)) };
    const straight = this.around.clear(p.x, p.z, g.x, g.z, 0.25, c, 0.3, 0.3);
    if (!straight && this.spent > 0) return false;
    const pts = straight ? STRAIGHT : this.find(p.x, p.z, g.x, g.z, c);
    if (!pts || lengthOf(p.x, p.z, pts) > len * 2 + 8) return false;
    g.way = { pts, i: 0, by };
    return true;
  }

  private drop(a: Agent, anew: boolean) {
    const onward = !anew && !!a.edge && walkEdge(a.edge);
    this.h.leaveSpot(a); a.goal = null; a.next = null;
    if (!onward) this.h.rejoin(a);
    if (!anew) a.timer = Math.max(a.timer, 10);
    return false;
  }

  private route(a: Agent, g: Goal, how: 'keep' | 'any' | 'out', must: boolean): boolean {
    const p = a.position, road = how === 'out' ? 'shy' : how, c = this.clearance(a, 'any'), d = Math.hypot(g.x - p.x, g.z - p.z), out = how === 'out';
    const tail = g.then === 'route' ? 0.6 : 0.25, firm = this.around.clear(p.x, p.z, g.x, g.z, 0.27, c, 0.45, tail);
    if (firm) { g.way = { pts: STRAIGHT, i: 0, out }; return true; }
    const tight = this.around.clear(p.x, p.z, g.x, g.z, 0.15, c, 0.45, tail);
    if (tight && (d < 3 || must)) { g.way = { pts: STRAIGHT, i: 0, out }; return true; }
    if (this.spent > 0) return false;
    let pts = this.find(p.x, p.z, g.x, g.z, { ...c, road });
    if (pts && lengthOf(p.x, p.z, pts) > d * 2 + 10) pts = null;
    if (pts) { g.way = { pts, i: 0, out }; return true; }
    if (tight || must || d > 45) { g.way = { pts: STRAIGHT, i: 0, out }; return true; }
    if (g.then !== 'route') return this.drop(a, false);
    if (this.rehome(a, c.ignore)) return false;
    g.way = { pts: STRAIGHT, i: 0, out };
    return true;
  }

  aim(a: Agent, g: Goal): Pt {
    const w = g.way!, p = a.position, pts = w.pts, o = this.target;
    if (w.out) a.state = this.lanes.on(p.x, p.z) || a.edge?.kind === 'crossing' ? 'cross' : 'walk';
    o.x = g.x; o.z = g.z;
    while (w.i < pts.length - 2) {
      const x = pts[w.i], z = pts[w.i + 1], nx = pts[w.i + 2], nz = pts[w.i + 3], d = dist(x - p.x, z - p.z);
      if (d < 1.3 && rounds(this.sim, a, d, nx, nz, this.own(a))) { w.i += 2; continue; }
      o.x = x; o.z = z;
      break;
    }
    return o;
  }

  retry(a: Agent, g: Goal) {
    const w = g.way, e = a.edge;
    if (w?.detour && e) {
      const s = e.line.project(a.position.x, a.position.z);
      a.goal = null; a.s = a.dir > 0 ? s : e.len - s; a.state = 'walk'; gaveUp(this.sim, a);
      return true;
    }
    if (!w || (w.tries ?? 0) >= 1 || a.dist > this.range || a.mind?.rider === 'on' || this.h.aloft(a) || this.spent > 0) return false;
    if (w.by) return false;
    const p = a.position, c = this.clearance(a, this.lanes.on(p.x, p.z) ? 'shy' : 'keep');
    w.tries = 1; this.spent++;
    const pts = this.around.find(p.x, p.z, g.x, g.z, c, 800);
    if (!pts || pts.length < 4) return false;
    w.pts = pts; w.i = 0;
    return true;
  }

  arrived(a: Agent) { if (a.state === 'cross' && a.edge && walkEdge(a.edge)) a.state = 'walk'; }


  private usable(e: WEdge) {
    if (!walkEdge(e) || e.deck) return false;
    const c = e.corridor;
    return !e.through || !!c?.solid ? !c?.closed && !c?.cutOff && !c?.shut && !(e.clipped && !c?.spine) : false;
  }
  private candidates(x: number, z: number, r: number, n: number) {
    const out: { e: WEdge; s: number; d: number }[] = [];
    for (const e of this.sim.net.edgesNear(x, z, r)) {
      if (!this.usable(e) || e.through) continue;
      const s = e.line.project(x, z);
      e.line.sample(s, q);
      const d = dist(q.x - x, q.z - z);
      if (d <= r) out.push({ e, s, d });
    }
    return out.sort((u, v) => u.d - v.d).slice(0, n);
  }
  private landing(e: WEdge, s: number, x: number, z: number): NetHit | null {
    this.h.ensure(e);
    if (!this.usable(e)) return null;
    const c = e.corridor!;
    s = clamp(s, c.from, c.to);
    e.line.sample(s, q);
    let lx = q.x, lz = q.z;
    const b = bandAt(e, s, 1, band), o = clamp(e.shift ?? 0, b.min, b.max);
    if (o !== 0 || this.sim.obs.hits(lx, lz, 0.25)) { lx = q.x - q.dz * o; lz = q.z + q.dx * o; }
    return { edge: e, s, x: lx, z: lz, dist: dist(lx - x, lz - z) };
  }

  stranded(a: Agent): boolean {
    if (a.state === 'flee' || a.npc || a.dist > this.range) return false;
    const p = a.position, was = a.resume === 'cross' && a.edge?.kind === 'crossing' ? a.edge : null;
    if (!this.inRoad(a)) return false;
    if (was && !this.closed(was)) {
      const s = was.line.project(p.x, p.z);
      was.line.sample(s, q);
      if (dist(q.x - p.x, q.z - p.z) < 6.5 && linked(this.sim.obs, p.x, p.z, q.x, q.z)) {
        this.settle(a);
        this.h.setEdge(a, was, a.dir, a.dir > 0 ? s : was.len - s);
        a.goal = null; a.state = 'cross';
        return true;
      }
    }
    const e = this.escape(p.x, p.z, a);
    if (e) this.leave(a, e);
    return !!e;
  }

  better(x: number, z: number, h: NetHit, same: (e: WEdge) => boolean): NetHit | null {
    if (!this.watches(x, z)) return null;
    this.h.ensure(h.edge);
    const shut = this.closed(h.edge);
    if (!shut && (h.edge.deck || !this.across(x, z, h.x, h.z))) return null;
    for (const c of this.candidates(x, z, Math.min(45, h.dist + 20), 10)) {
      if (c.e === h.edge || !same(c.e)) continue;
      const l = this.landing(c.e, c.s, x, z);
      if (l && !this.across(x, z, l.x, l.z) && !this.sim.obs.crossesWall(x, z, l.x, l.z)) return l;
    }
    return null;
  }

  private escape(x: number, z: number, a: Agent): Escape | null {
    const c = this.clearance(a, 'any'), L = this.lanes;
    c.ignore = undefined;
    let best: Escape | null = null, score = Infinity;
    for (const k of this.candidates(x, z, 24, 8)) {
      if (k.d * 1.5 > score) break;
      const l = this.landing(k.e, k.s, x, z);
      if (!l || L.on(l.x, l.z)) continue;
      const over = L.over(x, z, l.x, l.z), cost = over * 3 + l.dist;
      if (cost < score && this.around.clear(x, z, l.x, l.z, 0.22, c, 0.3, 0)) { score = cost; best = { x: l.x, z: l.z, hit: l, over }; }
    }
    const hint = L.exit(x, z), base = hint ? Math.atan2(hint.nz, hint.nx) : 0;
    for (let i = 0; i < 16; i++) {
      const ang = base + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (Math.PI / 8), ux = Math.cos(ang), uz = Math.sin(ang);
      let t = 0.75;
      while (t < 20 && t * 4 < score && L.on(x + ux * t, z + uz * t)) t += 0.75;
      if (t >= 20 || t * 4 >= score) continue;
      const ex = x + ux * (t + 0.8), ez = z + uz * (t + 0.8);
      if (L.on(ex, ez) || !this.around.open(ex, ez, 0.3, c)) continue;
      const h = this.sim.net.nearest(ex, ez, 16, (e) => this.usable(e));
      const cost = (t + 0.8) * 4 + (h ? h.dist * 0.6 : best ? 100 : 16);
      if (cost >= score || (h ? this.across(ex, ez, h.x, h.z) : !!best) || !this.around.clear(x, z, ex, ez, 0.22, c, 0.3, 0)) continue;
      score = cost; best = { x: ex, z: ez, over: t };
    }
    return best;
  }

  private settle(a: Agent) {
    a.resume = 'walk'; a.avoid = a.veer = 0; a.stuck = 0; a.checkT = 0; a.checkX = a.position.x; a.checkZ = a.position.z; a.adrift = 0;
    if (a.timer < 5) a.timer = 15;
  }
  private join(a: Agent, h: NetHit) { const dir = a.id % 2 ? 1 : -1; this.h.setEdge(a, h.edge, dir, dir > 0 ? h.s : h.edge.len - h.s); }
  private leave(a: Agent, e: Escape) {
    this.settle(a);
    if (e.hit) this.join(a, e.hit); else { a.edge = null; a.next = null; }
    a.goal = { x: e.x, z: e.z, then: 'route', way: { pts: STRAIGHT, i: 0, out: true } };
    a.state = 'cross';
  }

  private rehome(a: Agent, ignore: string | undefined) {
    const { x, z } = a.position, old = this.clearance(a, 'keep');
    old.ignore = ignore;
    let n = 0;
    for (const k of this.candidates(x, z, 25, 6)) {
      if (k.e === a.edge) continue;
      const l = this.landing(k.e, k.s, x, z);
      if (!l || this.across(x, z, l.x, l.z)) continue;
      if (++n > 2) break;
      const pts = this.around.clear(x, z, l.x, l.z, 0.27, old, 0.4, 0.3) ? STRAIGHT : this.find(x, z, l.x, l.z, old, 800);
      if (!pts) continue;
      this.join(a, l);
      a.goal = { x: l.x, z: l.z, then: 'route', way: { pts, i: 0 } };
      if (ignore !== undefined) a.goal.free = ignore;
      return true;
    }
    return false;
  }

  private wander(a: Agent) {
    const { x, z } = a.position;
    const list = this.candidates(x, z, 40, 8).map((k) => k.e).filter((e) => { this.h.ensure(e); return this.usable(e); });
    if (!list.length) return false;
    const key = `?${Math.round(x / 3)},${Math.round(z / 3)}`, had = this.lost.get(key);
    if (had !== undefined && this.sim.time - had < 60) return false;
    this.spent++;
    const hit = (u: number, v: number) => {
      if (this.lanes.on(u, v)) return null;
      for (const e of list) {
        const s = e.line.project(u, v);
        roomAt(e, s, A);
        if ((A.x - u) ** 2 + (A.z - v) ** 2 < 2.5 && s >= e.corridor!.from && s <= e.corridor!.to && linked(this.sim.obs, u, v, A.x, A.z)) return { v: e, x: A.x, z: A.z };
      }
      return null;
    };
    const got = this.around.seek(x, z, this.clearance(a, 'shy'), hit);
    if (!got) { if (this.lost.size > 50) this.lost.clear(); this.lost.set(key, this.sim.time); return false; }
    this.join(a, { edge: got.v, s: got.v.line.project(got.x, got.z), x: got.x, z: got.z, dist: 0 });
    this.settle(a);
    a.goal = { x: got.x, z: got.z, then: 'route', way: { pts: got.pts, i: 0, out: true, tries: 1 } };
    a.state = 'walk';
    return true;
  }
  private lost = new Map<string, number>();


  unstick(a: Agent) {
    const e = a.edge, p = a.position;
    if (!e || e.cross || a.dist > this.range || e.deck || (e.through && !e.corridor!.solid) || this.spent > 0 || this.sim.time - a.unstuck < 20) return false;
    a.unstuck = this.sim.time;
    const c = this.clearance(a, 'keep');
    if (this.closed(e)) {
      if (this.wander(a)) return true;
      a.unstuck = -100;
      if (this.sim.obs.hits(p.x, p.z, 0.2)) return false;
      this.h.release(a); a.resume = 'walk';
      a.state = 'phone'; a.anim = 'phone'; a.timer = 30 + (a.id % 20);
      return true;
    }
    for (const ahead of [5, 9]) {
      const s = Math.min(e.len, a.s + ahead);
      if (s - a.s < 3) continue;
      const l = roomAt(e, a.dir > 0 ? s : e.len - s, { x: 0, z: 0 });
      if (this.h.taken(l.x, l.z, p.y, 0.4) || this.h.taken(p.x, p.z, p.y, 1.5)) return false;
      if (this.around.clear(p.x, p.z, l.x, l.z, 0.25, c, 0.3)) return false;
      this.spent++;
      const pts = this.find(p.x, p.z, l.x, l.z, c, 800);
      if (!pts) return false;
      if (pts.length < 4) continue;
      a.goal = { x: l.x, z: l.z, then: 'route', way: { pts, i: 0, detour: true, tries: 1 } };
      a.s = s; a.next = null; a.avoid = a.veer = 0;
      return true;
    }
    return false;
  }

  threaded(a: Agent) {
    if (a.goal) return (a.goal.way?.pts.length ?? 0) > 2 && (a.stuck === 0 || !!a.goal.way!.tries);
    return !!a.edge?.corridor?.spine && a.stuck < 1 && !follower(a);
  }
  firm(a: Agent) { return this.h.built && a.dist < this.range; }
  push(a: Agent, ox: number, oz: number, r: number, own: string | undefined) {
    const p = a.position, o = this.sim.obs, dx = p.x - ox, dz = p.z - oz, l = dist(dx, dz);
    if (l < 0.3 || !this.firm(a)) { o.push(p, r, own, a.stuck >= 3 && !this.firm(a)); return; }
    if (!sweep(o, ox, oz, p.x, p.z, r, own)) return;
    const n = Math.min(8, Math.ceil(l / 0.25));
    p.x = ox; p.z = oz;
    for (let i = 0; i < n; i++) { p.x += dx / n; p.z += dz / n; o.push(p, r, own); }
  }
  loose(a: Agent) {
    const e = a.edge;
    if (!e || a.goal) return false;
    const c = e.corridor;
    if (e.through) return !c?.solid;
    if (c?.closed) return !this.firm(a);
    return !!e.clipped && !c?.spine;
  }
  hold(a: Agent, ox: number, oz: number) {
    const p = a.position, list = this.sim.obs.realAt(p.x, p.z);
    if (!list) return;
    const give = a.stuck >= 3 && !this.firm(a);
    for (const b of list) {
      if (crosses(ox, oz, p.x, p.z, b.ax, b.az, b.bx, b.bz) && !give) { p.x = ox; p.z = oz; return; }
      const t = segT(p.x, p.z, b.ax, b.az, b.bx, b.bz), dx = p.x - (b.ax + (b.bx - b.ax) * t), dz = p.z - (b.az + (b.bz - b.az) * t), m = 0.25 + b.r, d = Math.hypot(dx, dz);
      if (d < m && d > 1e-4 && !give) { p.x += (dx / d) * (m - d); p.z += (dz / d) * (m - d); }
    }
  }


  private watches(x: number, z: number) { const f = this.sim.focus; return (x - f.x) ** 2 + (z - f.z) ** 2 < this.range ** 2; }
  private reach() {
    const f = this.sim.focus, t = this.sim.time;
    if (f.onFoot) return RANGE;
    if (f.vx * f.vx + f.vz * f.vz > FAST * FAST) this.fast = t;
    return t - this.fast < 3 && t >= this.fast ? RIDING : RANGE;
  }
  private fast = -100;

  update(dt: number) {
    this.range = this.reach();
    this.wallRange = this.range ? this.range < RANGE ? 60 : WALLS : 60;
    if (this.young.size && !this.sim.populating) this.young.clear();
    if (this.job || this.left.length || (this.todo.size && (this.due -= dt) <= 0)) { this.due = 0.25; this.catchUp(dt); }
    if (this.h.slice && this.spent && this.rest-- > 0) this.spent = 1;
    else { this.spent = 0; this.rest = 3; }
    if (this.severed.length) this.prune();
    this.pockets.update(dt);
    const list = this.sim.agents;
    this.clock = Math.min(1, this.clock + dt);
    const i0 = Math.floor(this.seen * list.length), i1 = Math.floor(this.clock * list.length);
    this.seen = this.clock;
    if (this.clock >= 1) this.clock = this.seen = 0;
    for (let i = i1 - 1; i >= i0; i--) {
      const a = list[i];
      if (a?.alive && a.dist < this.range) { if (a.edge?.corridor?.cutOff) this.pockets.watch(a); this.watch(a); }
    }
  }

  private watch(a: Agent) {
    const s = a.state, p = a.position, act = a.reaction ? a.mind!.act : null;
    if (!act && s !== 'walk' && s !== 'wait' && !still(s)) { a.adrift = 0; return; }
    const e = a.edge;
    if (!act && s === 'walk' && !a.goal && e?.corridor && !e.corridor.curbside && a.s > 4 && a.s < e.len - 4 && !a.group) { a.adrift = 0; return; }
    if (!this.lanes.on(p.x, p.z)) { a.adrift = 0; return; }
    if (++a.adrift < (act ? 3 : 2) || this.h.aloft(a) || a.mind?.rider === 'on') return;
    a.adrift = 0;
    if (act) {
      const k = act.kind;
      if (k === 'talk' || k === 'fight' || k === 'intervene' || k === 'rise' || k === 'help' || k === 'confront' || k === 'shove') return;
      this.sim.crowd.end(a);
      const now: State = a.state;
      if (!a.alive || !(now === 'walk' || now === 'wait' || still(now))) return;
    } else if (e?.corridor?.approach && !a.goal && s === 'walk') { a.state = 'cross'; return; }
    else if (e && !a.goal && s === 'walk' && !follower(a) && e.corridor) {
      const here = roomAt(e, a.dir > 0 ? a.s : e.len - a.s, A);
      if (!this.lanes.on(here.x, here.z) && dist(here.x - p.x, here.z - p.z) < 3.5 && linked(this.sim.obs, p.x, p.z, here.x, here.z)) {
        this.settle(a);
        a.goal = { x: here.x, z: here.z, then: 'route', way: { pts: STRAIGHT, i: 0, out: true } };
        a.state = 'cross';
        return;
      }
    }
    const out = this.escape(p.x, p.z, a);
    if (!out) return;
    this.h.release(a);
    a.timer = 15;
    this.leave(a, out);
  }
}
