import { yawFromDir } from '../../../core/geo.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Agent } from '../agent.ts';
import type { Way } from '../footing/footing.ts';
import { linked } from '../footing/mend.ts';
import type { Sim } from '../sim.ts';
import { dist, type Sample } from '../util.ts';
import { onward, type Leg } from './onward.ts';

export interface Standing { v: Vehicle; x: number; y: number; z: number; fx: number; fz: number; hw: number; hl: number; small: boolean }

const ROOM = 0.65;
const LOOK = 3.5;
const MOST = 13;
const q: Sample = { x: 0, z: 0, dx: 0, dz: 0 };

const inside = (c: Standing, x: number, z: number, r: number) => {
  const ox = x - c.x, oz = z - c.z;
  return Math.abs(ox * c.fx + oz * c.fz) < c.hl + r && Math.abs(oz * c.fx - ox * c.fz) < c.hw + r;
};

function further(l: Leg, d: number): Leg {
  let c: Leg = { e: l.e, dir: l.dir, s: l.s + d };
  for (let i = 0; i < 8 && c.s > c.e.len; i++) {
    const n = onward(c.e, c.dir);
    if (!n) break;
    n.s = c.s - c.e.len; c = n;
  }
  c.s = Math.min(c.s, c.e.len);
  return c;
}
const spot = (l: Leg) => l.e.line.sample(l.dir > 0 ? l.s : l.e.len - l.s, q);

export class Bypass {
  private sim: Sim;
  private near: (x: number, z: number) => readonly Standing[];
  private rest = new WeakMap<Agent, number>();
  private ways = new WeakMap<Way, { v: Vehicle; x: number; z: number; back: Leg; held: number }>();

  constructor(sim: Sim, near: (x: number, z: number) => readonly Standing[]) { this.sim = sim; this.near = near; }

  private taken(x: number, z: number, y: number, r: number) {
    for (const c of this.near(x, z)) if (Math.abs(c.y - y) < 2.5 && inside(c, x, z, r)) return true;
    return false;
  }
  private open(ax: number, az: number, bx: number, bz: number, y: number) {
    const len = dist(bx - ax, bz - az), n = Math.ceil(len / 0.4);
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      if (this.taken(ax + (bx - ax) * t, az + (bz - az) * t, y, t * len < 0.8 ? 0.15 : 0.3)) return false;
    }
    return linked(this.sim.obs, ax, az, bx, bz, 0.2);
  }

  check(a: Agent): boolean {
    const e = a.edge!, p = a.position, now = this.sim.time;
    if (a.dist > 60 || e.kind !== 'crossing' || e.deck) return false;
    const list = this.near(p.x, p.z);
    if (!list.length || now < (this.rest.get(a) ?? 0)) return false;
    this.rest.set(a, now + 0.3);
    const here: Leg = { e, dir: a.dir, s: a.s };
    spot(here);
    const ux = q.dx * a.dir, uz = q.dz * a.dir;
    let hit: Standing | undefined, at = 0;
    for (const c of list) {
      if (c.small || Math.abs(c.x - p.x) > c.hl + LOOK || Math.abs(c.z - p.z) > c.hl + LOOK || Math.abs(c.y - p.y) > 2.5) continue;
      for (let d = 0.5; d <= LOOK && (!hit || d < at); d += 0.5) if (inside(c, p.x + ux * d, p.z + uz * d, 0.2)) { hit = c; at = d; break; }
    }
    if (!hit) return false;
    let d = at + 0.5, to = further(here, d);
    for (; d < 16; d += 0.5) {
      to = further(here, d); spot(to);
      if (!this.taken(q.x, q.z, p.y, ROOM)) break;
    }
    to = further(here, d + 1.5); spot(to);
    const tx = q.x, tz = q.z;
    if (this.taken(tx, tz, p.y, 0.4)) { this.rest.set(a, now + 2); return false; }

    let best: number[] | null = null, cost = Infinity;
    for (const pts of this.options(hit, p.x, p.z, tx, tz)) {
      let len = 0, x = p.x, z = p.z, ok = true;
      for (let i = 0; i < pts.length && ok; i += 2) { len += dist(pts[i] - x, pts[i + 1] - z); ok = this.open(x, z, pts[i], pts[i + 1], p.y); x = pts[i]; z = pts[i + 1]; }
      if (!ok) continue;
      const front = (pts[0] - hit.x) * hit.fx + (pts[1] - hit.z) * hit.fz > 0;
      const k = len + (front && hit.v.driver !== 'none' ? 1.5 : 0);
      if (k < cost) { cost = k; best = pts; }
    }
    if (!best || cost > dist(tx - p.x, tz - p.z) + MOST * 2) { this.rest.set(a, now + 2); return false; }
    const way: Way = { pts: best, i: 0, out: true, tries: 1 };
    this.ways.set(way, { v: hit.v, x: hit.x, z: hit.z, back: here, held: 0 });
    this.sim.crowd.host.setEdge(a, to.e, to.dir, to.s);
    a.goal = { x: tx, z: tz, then: 'route', way };
    a.stuck = 0; a.checkT = 0; a.checkX = p.x; a.checkZ = p.z;
    return true;
  }

  private options(c: Standing, x: number, z: number, tx: number, tz: number) {
    const L = c.hl + ROOM, W = c.hw + ROOM;
    const loc = (u: number, v: number) => [(u - c.x) * c.fx + (v - c.z) * c.fz, (v - c.z) * c.fx - (u - c.x) * c.fz];
    const out = (f: number, r: number) => [c.x + c.fx * f - c.fz * r, c.z + c.fz * f + c.fx * r];
    const [f0, r0] = loc(x, z), [f1, r1] = loc(tx, tz), res: number[][] = [];
    const side = r0 < 0 ? -1 : 1;
    if (Math.abs(r0) >= c.hw - 0.2 && r1 * side < 0) {
      for (const end of [1, -1]) {
        const a = out(end * L, side * W), b = out(end * L, -side * W);
        res.push([...a, ...b, tx, tz]);
      }
    } else {
      const end = f0 < 0 ? -1 : 1;
      for (const s of [1, -1]) res.push([...out(end * L, s * W), ...out(-end * L, s * W), tx, tz]);
    }
    return res;
  }

  follow(a: Agent, way: Way, dt: number) {
    const w = this.ways.get(way);
    if (!w) return false;
    const v = w.v.position, p = a.position, host = this.sim.crowd.host;
    if (dist(v.x - w.x, v.z - w.z) > 1.5 || w.held > 2) {
      this.ways.delete(way);
      this.rest.set(a, this.sim.time + (w.held > 2 ? 4 : 0.5));
      const b = w.back, raw = b.e.line.project(p.x, p.z);
      host.setEdge(a, b.e, b.dir, b.dir > 0 ? raw : b.e.len - raw);
      a.state = 'cross';
      return true;
    }
    while (way.i < way.pts.length - 2 && dist(way.pts[way.i] - p.x, way.pts[way.i + 1] - p.z) < 0.45) way.i += 2;
    const dx = way.pts[way.i] - p.x, dz = way.pts[way.i + 1] - p.z, d = dist(dx, dz) || 1;
    const sp = Math.max(this.sim.crowd.pace(a) * 1.2, 1.8), k = Math.min(1, dt * 8);
    a.state = 'cross';
    a.velocity.x += ((dx / d) * sp - a.velocity.x) * k; a.velocity.z += ((dz / d) * sp - a.velocity.z) * k;
    host.move(a, dt);
    w.held = a.speed < 0.5 ? w.held + dt : Math.max(0, w.held - dt);
    if (a.speed > 0.2) a.face = yawFromDir(a.velocity.x, a.velocity.z);
    a.anim = a.speed < 0.25 ? 'idle' : a.speed < 2.3 ? 'walk' : 'run';
    return true;
  }
}
