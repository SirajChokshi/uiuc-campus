import { finish, flood, type Field, type Job } from '../../actors/grid.ts';
import type { Agent } from '../../agent.ts';
import { linked, roomAt } from '../../footing/mend.ts';
import type { WEdge, WNode } from '../../network.ts';
import { fills, ground, sound, type Parked } from '../../people-street/wayout.ts';
import type { Crowd } from '../../reactions/crowd.ts';
import type { Act } from '../../reactions/mind.ts';
import type { Sim } from '../../sim.ts';
import { cellKey, dist, type Sample } from '../../util.ts';

export interface Disc { x: number; z: number; r: number }
export interface WayOut { legs: { x: number; z: number }[]; edge: WEdge; s: number; dir: number }

const ONWARD = 16;
const AGAIN = 30;
const RETRY = 12;

const q: Sample = { x: 0, z: 0, dx: 0, dz: 0 }, at = { x: 0, z: 0 };
const inside = (areas: readonly Disc[], x: number, z: number, pad: number) => {
  for (const o of areas) if ((x - o.x) ** 2 + (z - o.z) ** 2 < (o.r + pad) ** 2) return true;
  return false;
};
const rawOf = (e: WEdge, dir: number, s: number) => (dir > 0 ? s : e.len - s);

export function leadsOn(sim: Sim, areas: readonly Disc[], e: WEdge, dir: number, s: number, need = ONWARD): boolean {
  const { ensure } = sim.host();
  let budget = 10;
  const walk = (e: WEdge, dir: number, s: number, left: number): boolean => {
    if (--budget < 0) return true;
    ensure(e);
    const c = e.corridor!, end = dir > 0 ? c.to : e.len - c.from;
    for (; s < end; s += 1.5, left -= 1.5) {
      if (left <= 0) return true;
      e.line.sample(rawOf(e, dir, s), q);
      if (inside(areas, q.x, q.z, 1)) return false;
    }
    if (end < e.len - 0.1 && (!e.clipped || c.barred)) return false;
    const n: WNode = dir > 0 ? e.b : e.a;
    for (const m of n.edges) {
      if (m === e) continue;
      ensure(m);
      if (!sim.footing.joins(e, m, n)) continue;
      if (walk(m, m.a === n ? 1 : -1, 0, left)) return true;
    }
    return false;
  };
  return walk(e, dir, s, need);
}

function standing(c: Crowd, x: number, z: number, r: number) {
  const list: Parked[] = [];
  for (const v of c.vehicles) {
    const p = v.position;
    if (!p || Math.abs(p.x - x) > r || Math.abs(p.z - z) > r || Math.abs(v.speed || 0) > 0.8) continue;
    const hw = (v.size?.x || 1.9) / 2, hl = (v.size?.z || 4.5) / 2;
    list.push({ v, x: p.x, y: p.y, z: p.z, fx: -Math.sin(v.yaw), fz: -Math.cos(v.yaw), hw, hl, small: hl < 1.5 });
  }
  return list;
}

export function walkable(c: Crowd, ax: number, az: number, bx: number, bz: number, y: number) {
  const f = c.sim.footing;
  if (!f.lanes.on(ax, az) && f.across(ax, az, bx, bz)) return false;
  const len = dist(bx - ax, bz - az), cars = standing(c, (ax + bx) / 2, (az + bz) / 2, len / 2 + 8);
  if (!cars.length) return true;
  const n = Math.ceil(len / 0.6);
  for (const car of cars) {
    if (fills(car, ax, az, y, 0.3)) continue;
    for (let i = 1; i <= n; i++) if (fills(car, ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n, y, 0.25)) return false;
  }
  return true;
}

interface Spot { e: WEdge; dir: number; s: number; x: number; z: number }

function* search(c: Crowd, a: Agent, areas: readonly Disc[]): Job<WayOut | null> {
  const sim = c.sim, { x, y, z } = a.position, { ensure, levels } = sim.host(), lanes = sim.footing.lanes;
  let deep = 0;
  for (const o of areas) deep = Math.max(deep, o.r - dist(x - o.x, z - o.z));
  const reach = Math.min(45, Math.max(24, deep + 20)), layered = levels.near(x, z);
  const grid = new Map<number, Spot[]>();
  let edges = 0, found = 0;
  const near = sim.net.edgesNear(x, z, reach).filter((e) => e.kind !== 'crossing' && e.kind !== 'steps' && !e.deck && !e.passage && !e.through)
    .map((e) => { const s = e.line.project(x, z); e.line.sample(s, q); return { e, s, d: dist(q.x - x, q.z - z) }; })
    .filter((k) => k.d <= reach).sort((u, v) => u.d - v.d);
  for (const { e, s: s0 } of near) {
    if (++edges > 24) break;
    ensure(e);
    if (!sound(e)) continue;
    const cor = e.corridor!;
    for (let raw = Math.max(cor.from, s0 - reach); raw <= Math.min(cor.to, s0 + reach); raw += 2.5) {
      roomAt(e, raw, at);
      const lx = at.x, lz = at.z, d = dist(lx - x, lz - z);
      if (d < 2.5 || d > reach || inside(areas, lx, lz, 2.5) || lanes.on(lx, lz) || sim.obs.hits(lx, lz, 0.25)) continue;
      if (layered && Math.abs(levels.on(e, raw) - y) > 1.2) continue;
      e.line.sample(raw, q);
      const first = (lx - x) * q.dx + (lz - z) * q.dz >= 0 ? 1 : -1;
      const dir = leadsOn(sim, areas, e, first, rawOf(e, first, raw)) ? first : leadsOn(sim, areas, e, -first, rawOf(e, -first, raw)) ? -first : 0;
      if (!dir) continue;
      const spot = { e, dir, s: rawOf(e, dir, raw), x: lx, z: lz }, k = cellKey(Math.floor(lx / 2), Math.floor(lz / 2)), l = grid.get(k);
      if (l) l.push(spot); else grid.set(k, [spot]);
      found++;
    }
    if (edges % 4 === 0) yield;
  }
  if (!found) return null;
  const cars = standing(c, x, z, reach + 8), base = ground(sim, a, () => cars, lanes.on(x, z) ? 1.5 : 6);
  const others = areas.filter((o) => !inside([o], x, z, 1.2)), mine = areas.filter((o) => !others.includes(o));
  const field: Field = {
    cost: (u, v) => {
      if (others.length && inside(others, u, v, 0.8)) return 0;
      const k = base.cost(u, v);
      return k && mine.length && inside(mine, u, v, 0.8) ? k * 2.5 : k;
    },
    step: base.step,
    clear: (u, v, w, t) => {
      if (others.length) for (let i = 1; i < 8; i++) if (inside(others, u + ((w - u) * i) / 8, v + ((t - v) * i) / 8, 0.6)) return false;
      return base.clear(u, v, w, t);
    },
  };
  const hit = (u: number, v: number) => {
    const i = Math.floor(u / 2), j = Math.floor(v / 2);
    for (let m = i - 1; m <= i + 1; m++) for (let n = j - 1; n <= j + 1; n++) {
      const l = grid.get(cellKey(m, n));
      if (l) for (const o of l) if ((o.x - u) ** 2 + (o.z - v) ** 2 < 1 && linked(sim.obs, u, v, o.x, o.z)) return { v: o, extra: 0, x: o.x, z: o.z };
    }
    return null;
  };
  const got = yield* flood<Spot>(field, x, z, hit, { cell: reach > 30 ? 0.9 : 0.6, reach, limit: 1600 });
  if (!got.pts) return null;
  const legs: { x: number; z: number }[] = [];
  for (let i = 2; i < got.pts.length; i += 2) {
    const l = { x: got.pts[i], z: got.pts[i + 1] }, prev = legs[legs.length - 1];
    if (prev && dist(prev.x - l.x, prev.z - l.z) < 0.8) legs[legs.length - 1] = l; else legs.push(l);
  }
  return legs.length ? { legs, edge: got.v.e, s: got.v.s, dir: got.v.dir } : null;
}

interface Turned { n: number; at: number; x: number; z: number; tried: number }
interface Pending { a: Agent; o: Disc; act: Act; run: Job<WayOut | null> | null; wait: boolean; otherwise?: () => void }

export class Escapes {
  readonly name = 'spare';
  private c: Crowd;
  private areas: readonly Disc[];
  private send: (a: Agent, o: Disc, w: WayOut) => boolean;
  private turned = new WeakMap<Agent, Turned>();
  private held = new WeakMap<Act, Disc>();
  private queue: Pending[] = [];
  readonly tally = { routed: 0, waited: 0, none: 0 };

  constructor(c: Crowd, areas: readonly Disc[], send: (a: Agent, o: Disc, w: WayOut) => boolean) { this.c = c; this.areas = areas; this.send = send; }
  reset() { this.queue.length = 0; }

  private of(a: Agent) {
    let t = this.turned.get(a);
    if (!t) this.turned.set(a, (t = { n: 0, at: -100, x: 0, z: 0, tried: -100 }));
    return t;
  }
  leadsOn(e: WEdge, dir: number, s: number) { return leadsOn(this.c.sim, this.areas, e, dir, s); }
  walkable(ax: number, az: number, bx: number, bz: number, y: number) { return walkable(this.c, ax, az, bx, bz, y); }

  instead(a: Agent, o: Disc, counted: boolean) {
    const e = a.edge;
    if (!e || a.goal) return false;
    return ((!counted && this.circling(a)) || !this.leadsOn(e, -a.dir, e.len - a.s)) && this.free(a, o, true);
  }

  circling(a: Agent) {
    const t = this.of(a), now = this.c.now, p = a.position;
    if (now - t.at > AGAIN || now < t.at || dist(p.x - t.x, p.z - t.z) > 20) { t.n = 0; t.x = p.x; t.z = p.z; }
    t.at = now;
    return ++t.n >= 3;
  }

  free(a: Agent, o: Disc, wait: boolean, otherwise?: () => void) {
    const c = this.c, t = this.of(a), now = c.now;
    if (a.dist > 70 || (a.edge && !c.mobile(a)) || a.goal?.free !== undefined) return false;
    if (now >= t.tried && now - t.tried < RETRY) return wait && !!this.hold(a, o, true);
    if (!c.sim.host().world.harvest) { t.tried = now; return this.settle(a, o, finish(search(c, a, this.areas)), wait); }
    if (this.queue.length >= 12) return false;
    const act = this.hold(a, o, false, 6);
    if (!act) return false;
    t.tried = now;
    this.queue.push({ a, o, act, run: null, wait, otherwise });
    return true;
  }

  private settle(a: Agent, o: Disc, w: WayOut | null, wait: boolean) {
    const c = this.c;
    if (w) {
      if (a.mind?.errand) c.living.done(a);
      c.host.release(a);
      if (this.send(a, o, w)) { this.tally.routed++; this.of(a).n = 1; return true; }
    }
    this.tally.none++;
    return wait && !!this.hold(a, o, true);
  }

  private hold(a: Agent, o: Disc, long: boolean, len = RETRY + this.c.r(0, 6)) {
    const c = this.c, p = a.position;
    if (long && (c.sim.footing.lanes.on(p.x, p.z) || inside(this.areas, p.x, p.z, 0.6))) return null;
    if (long && a.mind?.errand) c.living.done(a);
    const act = c.start(a, 'detour', len, long && a.id % 3 ? 'phone' : 'idle', { x: o.x, z: o.z });
    if (!act) return null;
    this.held.set(act, o);
    if (long) this.tally.waited++;
    return act;
  }

  tick(a: Agent, act: Act) {
    const o = this.held.get(act);
    if (!o) {
      if (act.go && this.c.sim.footing.lanes.on(a.position.x, a.position.z)) { a.adrift = 0; act.speed = Math.max(act.speed, 2); }
      return false;
    }
    if (act.t >= act.len || !this.areas.includes(o)) this.c.end(a);
    return true;
  }

  update() {
    if (!this.queue.length) return;
    const end = performance.now() + 0.8;
    while (this.queue.length) {
      const j = this.queue[0], a = j.a;
      if (!a.alive || a.mind?.act !== j.act || a.state !== j.act.show) { this.queue.shift(); this.of(a).tried = -100; continue; }
      const r = (j.run ??= search(this.c, a, this.areas)).next();
      if (r.done) {
        this.queue.shift();
        if (!this.settle(a, j.o, r.value, j.wait)) { this.c.end(a); if (a.alive) j.otherwise?.(); }
      }
      if (performance.now() > end) return;
    }
  }
}
