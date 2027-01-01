import type { XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import { clamp, dist, edgePoint, isStreet, Path, type RoadGraph, type Snap } from '../nav.ts';
import type { Meeting } from './meetings.ts';
import type { Unit } from './pacer.ts';

export function junctions(g: RoadGraph, from: Snap, fwd: boolean, lo: number, hi: number, max = 8): Meeting[] {
  const out: Meeting[] = [];
  let e = from.edge, s = from.s, len = 0, f = fwd;
  for (let i = 0; i < 60 && out.length < max; i++) {
    const end = f ? e.len : 0;
    len += Math.abs(end - s);
    if (len > hi) break;
    const n = f ? e.b : e.a, q = edgePoint(e, end), k = f ? 1 : -1, node = g.nodes[n];
    const here: Snap = { edge: e, s: end, dist: 0, ...q };
    const next = g.ahead(here, f, 0.5, true), onward = next && next.edge !== e ? next : null;
    if (len >= lo) for (const o of node.edges) {
      if (o === e || o === onward?.edge || !isStreet(o.road) || o.road.tunnel) continue;
      const os = o.a === n ? 0 : o.len;
      const side = g.ahead({ edge: o, s: os, dist: 0, ...edgePoint(o, os) }, o.a === n, 50, true);
      if (!side || side.edge.road.tunnel || dist(side.x, side.z, node.x, node.z) < 22) continue;
      const dx = q.dx * k, dz = q.dz * k;
      if (Math.abs(-(side.x - node.x) * dz + (side.z - node.z) * dx) < 14) continue;
      out.push({ x: node.x, z: node.z, dx, dz, len, edge: here, side, name: o.road.name });
    }
    if (!onward) break;
    e = onward.edge; f = onward.fwd; s = f ? 0 : e.len;
  }
  return out;
}

export const armOf = (m: Meeting) => (m.side && -(m.side.x - m.x) * m.dz + (m.side.z - m.z) * m.dx < 0 ? -1 : 1);

export function bestMeeting(list: Meeting[], speed: number, eta: (m: Meeting) => number): Meeting | null {
  let best: Meeting | null = null, top = Infinity;
  for (const m of list) {
    const slack = m.len / Math.max(10, speed) - eta(m);
    if (slack < -0.5) continue;
    const cost = Math.abs(slack - 1);
    if (cost < top) { top = cost; best = m; }
  }
  return best;
}

export const cutters = (level: number) => [0, 0, 1, 1, 2, 2][level] ?? 0;

interface Post { m: Meeting; t: number;   led?: boolean }

export interface Lead<U> {
  on(): boolean;
  arrive(active: number): U | null | undefined;
}

export class Cutoff<U extends Unit = Unit> {
  readonly posts = new Map<U, Post>();
  lead: Lead<U> | null = null;
  paceOnly = false;
  private g: RoadGraph;
  private think = 1;
  constructor(g: RoadGraph) { this.g = g; }
  reset() { this.posts.clear(); this.think = 2; }

  aim(u: U): XZ | null { const p = this.posts.get(u); return p ? [p.m.x, p.m.z] : null; }
  post(u: U, m: Meeting) { this.posts.set(u, { m, t: 0 }); u.repath = 0; }
  hold(u: U, m: Meeting) { this.posts.set(u, { m, t: 0, led: true }); }
  private free(u: U) { this.posts.delete(u); u.repath = 0; }

  update(dt: number, level: number, from: Snap | null, x: number, z: number, fx: number, fz: number, speed: number, units: U[], busy: (u: U) => boolean): { u: U; m: Meeting } | null {
    for (const [u, p] of this.posts) {
      p.t += dt;
      if (p.led) continue;
      const ox = x - p.m.x, oz = z - p.m.z, al = ox * p.m.dx + oz * p.m.dz, sd = Math.abs(-ox * p.m.dz + oz * p.m.dx);
      if (!units.includes(u) || u.mode !== 'chase' || busy(u) || p.t > 20 || u.d.stuck > 4 || al > -Math.max(32, speed * 1.8) || sd > 25 + Math.abs(al) * 0.5 || (speed > 5 && fx * p.m.dx + fz * p.m.dz < -0.2)) this.free(u);
    }
    if ((this.think -= dt) > 0 || this.lead?.on()) return null;
    this.think = 1.5;
    const most = cutters(level);
    if (!from || speed < 9 || this.posts.size >= most || !isStreet(from.edge.road)) return null;
    const chasers = units.filter((u) => u.mode === 'chase');
    if (chasers.length < 2) return null;
    let pick: U | null = null, top = -Infinity;
    for (const u of chasers) {
      if (this.posts.has(u) || busy(u) || u.pulling) continue;
      const ox = u.d.x - x, oz = u.d.z - z, d = Math.hypot(ox, oz), al = ox * fx + oz * fz, lat = Math.abs(-ox * fz + oz * fx);
      if (d < 70 || d > 420 || (al < 0 && lat < 45)) continue;
      if (al + lat > top) { top = al + lat; pick = u; }
    }
    if (!pick) return null;
    const u = pick, G = this.g;
    const list = junctions(G, from, from.dx * fx + from.dz * fz > 0, 60, clamp(speed * 13, 160, 340))
      .filter((m) => ![...this.posts.values()].some((p) => p.m.x === m.x && p.m.z === m.z) && m.side && (m.side.x - m.x) * (u.d.x - m.x) + (m.side.z - m.z) * (u.d.z - m.z) > 0)
      .filter((m) => (dist(u.d.x, u.d.z, m.x, m.z) / 28) < m.len / Math.max(10, speed) + 1.5).slice(0, 3);
    if (!list.length) return null;
    const a = G.snap(u.d.x, u.d.z, 40, (e) => G.comp(e) === G.comp(from.edge));
    if (!a) return null;
    const heading: XZ | undefined = u.d.speed > 3 ? yawForward(u.d.yaw) : undefined;
    const m = bestMeeting(list, speed, (o) => {
      const r = G.route(a, o.edge, { heading });
      return r.length > 1 ? new Path(r).len / 26 + 1 : Infinity;
    });
    if (!m) return null;
    this.post(u, m);
    this.think = 3;
    return { u, m };
  }
}
