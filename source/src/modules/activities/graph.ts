import type { Road, XZ } from '../../core/data.ts';
import { build, done, Grid, search, searchOwn, Topology, View, type Edge, type Flat, type GNode } from './play-firesweep/flat.ts';

export const dist = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export interface CoursePoint { at: XZ; width: number }
export { Topology };

export class Path {
  readonly points: CoursePoint[];
  readonly s: number[] = [0];
  readonly length: number;
  constructor(points: CoursePoint[]) {
    this.points = points;
    for (let i = 1; i < points.length; i++) this.s.push(this.s[i - 1] + dist(points[i - 1].at, points[i].at));
    this.length = this.s[this.s.length - 1];
  }
  sample(s: number) {
    s = Math.min(Math.max(s, 0), this.length);
    let lo = 0, hi = this.s.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.s[m] <= s) lo = m; else hi = m; }
    const a = this.points[lo], b = this.points[hi] ?? a, len = this.s[hi] - this.s[lo] || 1e-6, t = Math.min(1, (s - this.s[lo]) / len);
    const dx = (b.at[0] - a.at[0]) / len, dz = (b.at[1] - a.at[1]) / len;
    return { at: [a.at[0] + (b.at[0] - a.at[0]) * t, a.at[1] + (b.at[1] - a.at[1]) * t] as XZ, dx: dx || dz ? dx : 0, dz: dx || dz ? dz : -1, width: a.width };
  }
  project(p: XZ, from = 0, to = this.length) {
    let best = { s: from, d: Infinity };
    for (let i = 0; i < this.points.length - 1; i++) {
      if (this.s[i + 1] < from) continue;
      if (this.s[i] > to) break;
      const a = this.points[i].at, b = this.points[i + 1].at, len = this.s[i + 1] - this.s[i];
      if (!len) continue;
      const t = Math.min(Math.max(((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (len * len), 0), 1);
      const d = Math.hypot(a[0] + (b[0] - a[0]) * t - p[0], a[1] + (b[1] - a[1]) * t - p[1]);
      if (d < best.d) best = { s: this.s[i] + t * len, d };
    }
    return best;
  }
}

export class RoadGraph {
  private flat: Flat;
  private grid: Grid;
  private view: View;
  private own: GNode[] | null = null;

  constructor(roads: Road[], weigh: (r: Road) => number, oneway: boolean, shared?: Topology) {
    const { f, best } = build(roads, weigh, oneway);
    this.flat = f; this.grid = new Grid(f, best); this.view = new View(f);
    if (shared) shared.adopt(f);
    else this.own = f.at.map((at, i) => ({ at, width: f.width[i], edges: this.view.plain(i), comp: f.comp[i] }));
  }

  get nodes(): GNode[] { return this.own ?? this.view.nodes; }

  private search(start: number, limit: number, P: Int32Array, seen?: Set<number>, turnCost = 0) {
    return this.own ? searchOwn(this.flat, this.own, start, limit, P, seen, turnCost) : search(this.flat, start, limit, P, seen, turnCost);
  }

  clip(keep: (p: XZ) => boolean) {
    const f = this.flat, main = Array.from(this.grid.main);
    const nodes = (this.own ??= f.at.map((at, i) => ({ at, width: f.width[i], edges: this.view.plain(i), comp: f.comp[i] })));
    const ok = nodes.map((n) => keep(n.at));
    if (main.filter((i) => ok[i]).length < 2) return;
    nodes.forEach((n, i) => { n.edges = ok[i] ? n.edges.filter((e) => ok[e.to]) : []; });
    const near = nodes.map(() => [] as number[]);
    nodes.forEach((n, i) => { for (const e of n.edges) { near[i].push(e.to); near[e.to].push(i); } });
    const part = new Int32Array(nodes.length).fill(-1);
    let best: number[] = [], most = 0;
    for (const i of main) {
      if (part[i] >= 0 || !near[i].length) continue;
      const l = [i]; part[i] = i;
      let len = 0;
      for (let k = 0; k < l.length; k++) {
        for (const e of nodes[l[k]].edges) len += e.len;
        for (const j of near[l[k]]) if (part[j] < 0) { part[j] = i; l.push(j); }
      }
      if (len > most) { most = len; best = l; }
    }
    const comp = nodes[main[0]].comp, held = new Set(best);
    nodes.forEach((n, i) => { if (held.has(i)) n.comp = comp; else { n.comp = -1; n.edges = []; } });
    const kept: Flat = Object.assign(Object.create(f), { comp: Int32Array.from(nodes, (n) => n.comp) });
    this.grid = new Grid(kept, comp);
  }

  get empty() { return this.grid.main.length < 2; }
  get extent() {
    const own = this.own;
    if (own) { let t = 0; for (const i of this.grid.main) t += own[i].edges.reduce((u, e) => u + e.len, 0); return t / 2; }
    const f = this.flat; let t = 0;
    for (const i of this.grid.main) { let u = 0; for (let e = f.first[i]; e < f.first[i + 1]; e++) u += f.len(e); t += u; }
    return t / 2;
  }

  nearest(p: XZ) { return this.grid.nearest(p); }

  tree(start: number, limit: number, seen?: Set<number>, turnCost = 0) {
    const f = this.flat, N = this.own ? this.own.length : f.n, P = new Int32Array(N).fill(-1);
    if (!(start >= 0 && start < N)) throw new TypeError(`No node ${start} in this graph`);
    const m = this.search(start, limit, P, seen, turnCost), { C, L, order } = f.scratch;
    const cost = new Map<number, number>(), len = new Map<number, number>();
    for (let k = 0; k < m; k++) { const i = order[k]; cost.set(i, C[i]); len.set(i, L[i]); }
    done(f, m);
    const pathTo = (n: number) => {
      if (!cost.has(n)) return [];
      const out = [n];
      while (P[out[out.length - 1]] >= 0) out.push(P[out[out.length - 1]]);
      return out.reverse();
    };
    return { cost, len, pathTo };
  }

  toPath(ids: number[]) { return new Path(ids.map((i) => ({ at: this.flat.at[i], width: this.own ? this.own[i].width : this.flat.width[i] }))); }

  reachFrom(a: XZ, limit: number) {
    if (this.empty) return (_b: XZ) => 0;
    const { len } = this.tree(this.nearest(a), limit);
    return (b: XZ) => { const n = this.nearest(b); return (len.get(n) ?? Infinity) + dist(b, this.flat.at[n]); };
  }

  route(a: XZ, b: XZ): Path | null {
    if (this.empty) return null;
    const f = this.flat, start = this.nearest(a), end = this.nearest(b), P = new Int32Array(this.own ? this.own.length : f.n).fill(-1);
    const m = this.search(start, dist(a, b) * 3 + 400, P);
    const reached = f.scratch.C[end] !== Infinity;
    done(f, m);
    if (!reached || end === start) return null;
    const ids = [end];
    while (P[ids[ids.length - 1]] >= 0) ids.push(P[ids[ids.length - 1]]);
    return this.toPath(ids.reverse());
  }

  course(origin: XZ, legs: number, legLen: number, rng: () => number): Path | null {
    if (this.empty) return null;
    const start = this.nearest(origin), home = this.flat.at[start];
    const ids = [start], seen = new Set([start]);
    const turn = rng() < 0.5 ? 1 : -1;
    for (let k = 0; k < legs; k++) {
      const cur = ids[ids.length - 1], here = this.flat.at[cur];
      const t = this.tree(cur, legLen * 2.2, seen, 60);
      let pick = -1, bestScore = -Infinity;
      const homeLen = t.len.get(start) ?? Infinity;
      if (k === legs - 1 && homeLen > legLen * 0.3 && homeLen < legLen * 1.6) pick = start;
      else {
        for (const [n, l] of t.len) {
          if (seen.has(n) || l < legLen * 0.35 || l > legLen * 1.35) continue;
          const p = this.flat.at[n], straight = dist(here, p) / l, away = dist(home, p);
          const side = turn * Math.sign((here[0] - home[0]) * (p[1] - here[1]) - (here[1] - home[1]) * (p[0] - here[0]));
          const want = k === 0 ? legLen : legLen * 0.9;
          const score = -Math.abs(l - legLen) / legLen - Math.abs(away - want) / legLen + straight * 1.5 - (t.cost.get(n)! / l) * 0.5 + side * 0.25 + (this.own ? this.own[n].width : this.flat.width[n]) * 0.02 + rng() * 0.4;
          if (score > bestScore) { bestScore = score; pick = n; }
        }
      }
      if (pick < 0) break;
      for (const n of t.pathTo(pick).slice(1)) { ids.push(n); seen.add(n); }
    }
    return ids.length > 1 ? this.toPath(ids) : null;
  }
}
