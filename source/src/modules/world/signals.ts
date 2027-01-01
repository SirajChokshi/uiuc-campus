import type { Prop, Road } from '../../core/data.ts';
import { Graph, other, outDir, type Edge, type GNode } from './graph.ts';
import { hashStr } from './util.ts';

export type Light = 'green' | 'yellow' | 'red' | 'none';
export type WalkLight = 'walk' | 'flash' | 'stop' | 'none';

export const YELLOW = 3.5, ALL_RED = 1.5;

export interface Controller {
  i: number;
  x: number; z: number;
  nodes: Set<GNode>;
  green: number[];
  cycle: number;
  offset: number;
  phase: Map<Edge, number>;
  inner: Set<Edge>;
  inferred: boolean;
}

export const isSignalProp = (p: Prop) => !!p.at && /signal|traffic_light/.test(p.kind) && !/pedestrian|crossing_only|rail|signal_pole|signal_cabinet/.test(p.kind) && p.tags?.highway !== 'crossing';
const driveDeg = (n: GNode) => n.edges.filter((e) => e.cls === 'drive' && e.rank > 1).length;

export class Signals {
  list: Controller[] = [];
  byNode = new Map<GNode, Controller>();
  private g: Graph;

  constructor(g: Graph, props: Prop[]) {
    this.g = g;
    const marked = new Map<GNode, boolean>();
    const junctions = g.nodes.filter((n) => n.edges.filter((e) => e.cls === 'drive').length >= 3);
    const given = props.filter(isSignalProp);
    for (const p of given) {
      const [x, z] = p.at;
      let best: GNode | undefined, bd = 25, minor: GNode | undefined, md = 22;
      for (const h of g.near(x, z, 25, (e) => e.cls === 'drive')) for (const n of [h.e.a, h.e.b]) {
        const d = Math.hypot(n.x - x, n.z - z);
        if (n.edges.length < 3) continue;
        if (driveDeg(n) >= 3) { if (d < bd) { bd = d; best = n; } } else if (d < md) { md = d; minor = n; }
      }
      best ??= minor;
      if (best) marked.set(best, false);
    }
    if (!given.length) for (const n of junctions) {
      const r = n.edges.filter((e) => e.cls === 'drive').map((e) => e.rank).sort((a, b) => b - a);
      if (r[0] >= 5 && r[2] >= 4 || r[0] >= 6 && r[2] >= 3) marked.set(n, true);
    }
    const todo = new Set(marked.keys());
    for (const seed of marked.keys()) {
      if (!todo.delete(seed)) continue;
      const nodes = new Set([seed]), q = [seed];
      while (q.length) {
        const n = q.pop()!;
        for (const e of n.edges) {
          if (e.cls !== 'drive' || e.line.len > 32) continue;
          let m = other(e, n), len = e.line.len, via = e;
          const chain = [e];
          while (m.edges.length === 2 && len < 32 && m !== n) { via = m.edges[0] === via ? m.edges[1] : m.edges[0]; chain.push(via); len += via.line.len; m = other(via, m); }
          if (nodes.has(m) || this.byNode.has(m) || m.edges.length < 3 || Math.hypot(m.x - seed.x, m.z - seed.z) > 36) continue;
          const lim = e.rank >= 3 && (e.oneway || n.edges.some((o) => o.oneway)) ? 24 : 20;
          if ((marked.has(m) && len <= 32) || (e.rank > 1 && driveDeg(n) >= 3 && driveDeg(m) >= 3 && len <= lim && nodes.size < 6)) {
            for (const c of chain) if (c.a !== n && c.b !== n) { nodes.add(c.a); }
            nodes.add(other(e, n)); nodes.add(m); todo.delete(m); q.push(m);
          }
        }
      }
      this.make(nodes, marked.get(seed)!);
    }
  }

  private make(nodes: Set<GNode>, inferred: boolean) {
    const arms: { e: Edge; ang: number }[] = [], inner = new Set<Edge>();
    let x = 0, z = 0;
    for (const n of nodes) {
      x += n.x / nodes.size; z += n.z / nodes.size;
      for (const e of n.edges) {
        if (e.cls !== 'drive') continue;
        if (nodes.has(e.a) && nodes.has(e.b)) { inner.add(e); continue; }
        const [dx, dz] = outDir(e, n, 15);
        arms.push({ e, ang: ((Math.atan2(dz, dx) % Math.PI) + Math.PI) % Math.PI });
      }
    }
    if (arms.length < 2) return;
    arms.sort((a, b) => b.e.rank - a.e.rank || b.e.hw - a.e.hw);
    const axes: number[] = [arms[0].ang];
    const diff = (a: number, b: number) => { const d = Math.abs(a - b) % Math.PI; return Math.min(d, Math.PI - d); };
    const phase = new Map<Edge, number>();
    for (const a of arms) {
      let k = axes.findIndex((ax) => diff(ax, a.ang) < 0.6);
      if (k < 0) {
        if (axes.length < 3) { k = axes.length; axes.push(a.ang); }
        else k = axes.reduce((bi, ax, i) => (diff(ax, a.ang) < diff(axes[bi], a.ang) ? i : bi), 0);
      }
      phase.set(a.e, k);
    }
    const green: number[] = axes.map((_, k) => {
      const r = Math.max(...arms.filter((a) => phase.get(a.e) === k).map((a) => a.e.rank));
      return r >= 6 ? 24 : r >= 5 ? 20 : r >= 4 ? 16 : 12;
    });
    if (green.length === 1) green.push(8);
    const cycle = green.reduce((s, v) => s + v + YELLOW + ALL_RED, 0);
    const along = x * Math.cos(axes[0]) + z * Math.sin(axes[0]);
    const c: Controller = { i: this.list.length, x, z, nodes, green, cycle, offset: ((along / 12 + (hashStr(String(Math.round(x))) % 3)) % cycle + cycle) % cycle, phase, inner, inferred };
    this.list.push(c);
    for (const n of nodes) this.byNode.set(n, c);
  }

  static at(c: Controller, t: number): [number, number] {
    let u = (t + c.offset) % c.cycle;
    for (let k = 0; k < c.green.length; k++) {
      const l = c.green[k] + YELLOW + ALL_RED;
      if (u < l) return [k, u];
      u -= l;
    }
    return [0, 0];
  }
  static light(c: Controller, k: number, t: number): Light {
    const [a, u] = Signals.at(c, t);
    if (a !== k) return 'red';
    return u < c.green[k] ? 'green' : u < c.green[k] + YELLOW ? 'yellow' : 'red';
  }
  static walk(c: Controller, k: number, t: number): WalkLight {
    const [a, u] = Signals.at(c, t);
    if (a === k || u >= c.green[a]) return 'stop';
    return u < c.green[a] * 0.55 ? 'walk' : 'flash';
  }

  find(node: string, road: Road): [Controller, number] | null {
    const n = this.g.byId.get(node), c = n && this.byNode.get(n);
    if (!n) return null;
    if (!c) {
      const w = this.g.within.get(n);
      const [e, s] = w ? [w.e, w.s] : n.edges.filter((q) => q.cls === 'drive').length === 2 ? [n.edges[0], n.edges[0].a === n ? 0 : n.edges[0].line.len] : [undefined, 0];
      if (!e) return null;
      for (const [m, d] of [[e.a, s], [e.b, e.line.len - s]] as const) {
        const o = d < 25 ? this.byNode.get(m) : undefined, k = o?.phase.get(e);
        if (o && k !== undefined) return [o, k];
      }
      return null;
    }
    const es = this.g.byRoad.get(road?.id) ?? [];
    for (const e of es) if (e.a === n || e.b === n) { const k = c.phase.get(e); if (k !== undefined) return [c, k]; }
    for (const e of es) {
      const k = c.phase.get(e);
      if (k !== undefined) return [c, k];
      if (c.inner.has(e)) return [c, -1];
    }
    if (road?.points?.length >= 2) {
      const P = road.points, A = P[0], B = P[P.length - 1], atB = Math.hypot(B[0] - n.x, B[1] - n.z) < Math.hypot(A[0] - n.x, A[1] - n.z);
      const o = atB ? P[P.length - 2] : P[1], q = atB ? B : A, dx = o[0] - q[0], dz = o[1] - q[1], l = Math.hypot(dx, dz) || 1;
      let best = 0.8, k = -1;
      for (const [e, ph] of c.phase) { const [ex, ez] = outDir(e, c.nodes.has(e.a) ? e.a : e.b, 15), d = (ex * dx + ez * dz) / l; if (d > best) { best = d; k = ph; } }
      if (k >= 0) return [c, k];
    }
    return null;
  }
  light(node: string, road: Road, t: number): Light {
    const f = this.find(node, road);
    return !f ? 'none' : f[1] < 0 ? 'green' : Signals.light(f[0], f[1], t);
  }
}
