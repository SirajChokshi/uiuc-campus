import type { Road, XZ } from '../../../../../core/data.ts';
import { RoadGraph } from '../../../graph.ts';
import { Grid } from '../../../pursuit-drive/grid.ts';
import { isCarRoad, type Sites } from '../../../sites.ts';

export type Rank = 0 | 1 | 2;
const RANK: Partial<Record<Road['kind'], Rank>> = { primary: 0, secondary: 0, tertiary: 1, residential: 2 };
const rankOf = (r: Road): Rank => (r.kind === 'tertiary' && (Number(r.tags?.aadt) >= 4500 || r.lanes >= 3) ? 0 : RANK[r.kind] ?? 2);

export interface Leg {
  id: number; from: number; to: number;
    back: number;
    pair: number;
  pts: XZ[]; cum: number[]; len: number;
    ax: number; az: number; bx: number; bz: number;
  road: Road; rank: Rank; width: number;
    gate: { node: string; road: Road } | null;
    run: number;
    bend: number;
    toBig: number; toSmall: number;
    core: boolean;
    wrong: boolean;
  mx: number; mz: number;
}

export interface Snap { leg: number; s: number; d: number; x: number; z: number; dx: number; dz: number }

const CELL = 48;

export class Net {
  nodes: XZ[] = [];
  out: number[][] = [];
    degree: number[] = [];
  legs: Leg[] = [];
    mixed = false;
    extent = 0;
  private inner: (p: XZ) => boolean;
  private cells = new Grid(CELL, []);
  private segLeg = new Int32Array(0); private segI = new Int32Array(0);

  constructor(sites: Sites) {
    const b = sites.data.manifest.bounds, edge = Math.min(150, (b.maxX - b.minX) / 10);
    const all = (sites.data.roads ?? []).filter((r) => r.points?.length > 1 && !r.tunnel);
    this.inner = (p) => sites.inBounds(p, edge);
    const inside = (r: Road) => sites.inBounds(r.points[0], 20) && sites.inBounds(r.points[r.points.length - 1], 20);
    const open = (r: Road) => !/private|no/.test(r.tags?.access ?? '') && !/private|^no$/.test(r.tags?.motor_vehicle ?? '');
    let roads = all.filter((r) => RANK[r.kind] !== undefined && open(r) && inside(r));
    let g = this.graph(roads, true);
    if (g.empty) { roads = all.filter((r) => isCarRoad(r)); g = this.graph(roads, false); this.inner = () => true; }
    if (!g.empty) this.build(g, roads);
  }

  get empty() { return this.legs.length === 0; }

  private graph(roads: Road[], oneway: boolean) {
    const idx = new Map<Road, number>();
    roads.forEach((r, i) => idx.set(r, i + 2));
    return new RoadGraph(roads, (r) => idx.get(r)!, oneway);
  }

  private build(g: RoadGraph, roads: Road[]) {
    const N = g.nodes.length, comp = g.nodes[g.nearest(g.nodes[0].at)].comp;
    const nb: number[][] = Array.from({ length: N }, () => []);
    const dir = new Map<number, number>();
    const K = (a: number, b: number) => a * N + b;
    for (let a = 0; a < N; a++) {
      const n = g.nodes[a];
      if (n.comp !== comp) continue;
      for (const e of n.edges) {
        if (dir.has(K(a, e.to)) || e.len <= 0) continue;
        dir.set(K(a, e.to), Math.round(e.cost / e.len) - 2);
        if (!nb[a].includes(e.to)) { nb[a].push(e.to); nb[e.to].push(a); }
      }
    }
    const gates = new Map<string, { node: string; road: Road }>();
    const spot = (p: XZ) => `${Math.round(p[0])},${Math.round(p[1])}`;
    for (const r of roads) {
      if (r.to) gates.set(`${r.id}@${spot(r.points[r.points.length - 1])}`, { node: r.to, road: r });
      if (r.from) gates.set(`${r.id}@${spot(r.points[0])}`, { node: r.from, road: r });
    }
    const gateAt = (r: Road, p: XZ) => gates.get(`${r.id}@${spot(p)}`) ?? null;

    const id = new Int32Array(N).fill(-1);
    const hub = (a: number) => {
      if (id[a] < 0) { id[a] = this.nodes.push(g.nodes[a].at) - 1; this.out.push([]); this.degree.push(0); }
      return id[a];
    };
    const through = (a: number) => {
      if (nb[a].length !== 2) return false;
      const [p, q] = nb[a];
      return dir.has(K(p, a)) === dir.has(K(a, q)) && dir.has(K(q, a)) === dir.has(K(a, p));
    };
    const done = new Set<number>();
    let pairs = 0;
    const walk = (a: number, b: number) => {
      if (done.has(K(a, b))) return;
      const chain = [a, b];
      done.add(K(a, b)); done.add(K(b, a));
      let prev = a, cur = b;
      while (through(cur) && cur !== a) {
        const nx = nb[cur][0] === prev ? nb[cur][1] : nb[cur][0];
        if (done.has(K(cur, nx))) break;
        done.add(K(cur, nx)); done.add(K(nx, cur));
        chain.push(nx); prev = cur; cur = nx;
      }
      const share = new Map<number, number>();
      for (let i = 1; i < chain.length; i++) {
        const r = dir.get(K(chain[i - 1], chain[i])) ?? dir.get(K(chain[i], chain[i - 1]))!;
        const p = g.nodes[chain[i - 1]].at, q = g.nodes[chain[i]].at;
        if (r >= 0) share.set(r, (share.get(r) ?? 0) + Math.hypot(q[0] - p[0], q[1] - p[1]));
      }
      let top = -1, most = -1;
      for (const [r, l] of share) if (l > most) { most = l; top = r; }
      const road = roads[top] ?? roads[0];
      const roadOf = (i: number, j: number) => roads[dir.get(K(i, j)) ?? dir.get(K(j, i)) ?? -1] ?? road;
      const A = hub(a), B = hub(cur), pts = chain.map((i) => g.nodes[i].at), pair = pairs++;
      const m = chain.length;
      const f = this.add(A, B, pair, pts, road, gateAt(roadOf(chain[m - 2], cur), g.nodes[cur].at));
      const r = this.add(B, A, pair, pts.slice().reverse(), road, gateAt(roadOf(b, a), g.nodes[a].at));
      this.legs[f].wrong = !dir.has(K(a, b)); this.legs[r].wrong = !dir.has(K(b, a));
      this.legs[f].back = r; this.legs[r].back = f;
      this.degree[A]++; this.degree[B]++;
    };
    for (let a = 0; a < N; a++) if (nb[a].length && !through(a)) for (const b of nb[a]) walk(a, b);
    for (let a = 0; a < N; a++) if (nb[a].length) for (const b of nb[a]) walk(a, b);
    this.index();
    this.mixed = new Set(this.legs.map((l) => l.rank)).size > 1;
    this.core();
    for (const l of this.legs) l.run = this.ahead(l);
    this.spread((l) => l.rank === 0, 'toBig');
    this.spread((l) => l.rank === 2, 'toSmall');
  }

  private add(from: number, to: number, pair: number, pts: XZ[], road: Road, gate: Leg['gate']) {
    const cum = new Array<number>(pts.length);
    cum[0] = 0;
    for (let i = 1; i < pts.length; i++) cum[i] = cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    const len = cum[cum.length - 1] || 1e-3;
    const l: Leg = { id: this.legs.length, from, to, back: -1, pair, pts, cum, len, ax: 0, az: 0, bx: 0, bz: 0, road, rank: rankOf(road), width: road.width || 8, gate, wrong: false, run: len, bend: 0, toBig: 0, toSmall: 0, core: false, mx: 0, mz: 0 };
    const reach = Math.min(18, len), p = this.at(l, reach), q = this.at(l, len - reach), e = pts[pts.length - 1], m = this.at(l, len / 2);
    let d = Math.hypot(p.x - pts[0][0], p.z - pts[0][1]) || 1; l.ax = (p.x - pts[0][0]) / d; l.az = (p.z - pts[0][1]) / d;
    d = Math.hypot(e[0] - q.x, e[1] - q.z) || 1; l.bx = (e[0] - q.x) / d; l.bz = (e[1] - q.z) / d;
    l.mx = m.x; l.mz = m.z;
    let hx = l.ax, hz = l.az;
    for (let s = 20; s < len - 10; s += 20) {
      const c = this.at(l, s), dot = hx * c.dx + hz * c.dz;
      if (dot < 0.85) l.bend += Math.acos(Math.max(-1, dot));
      hx = c.dx; hz = c.dz;
    }
    this.legs.push(l); this.out[from].push(l.id);
    return l.id;
  }

  private index() {
    const leg: number[] = [], at: number[] = [], span: number[] = [];
    for (let f = 0; f < this.legs.length; f += 2) {
      const l = this.legs[this.legs[f].wrong ? f + 1 : f];
      this.extent += l.len;
      for (let k = 0; k < l.pts.length - 1; k++) {
        const a = l.pts[k], b = l.pts[k + 1];
        leg.push(l.id); at.push(k);
        span.push(Math.floor(Math.min(a[0], b[0]) / CELL), Math.floor(Math.min(a[1], b[1]) / CELL), Math.floor(Math.max(a[0], b[0]) / CELL), Math.floor(Math.max(a[1], b[1]) / CELL));
      }
    }
    this.segLeg = Int32Array.from(leg); this.segI = Int32Array.from(at); this.cells = new Grid(CELL, span);
  }

  private core() {
    const L = this.legs, n = L.length;
    const alive = this.degree.slice(), gone = new Uint8Array(n), stack: number[] = [];
    alive.forEach((d, i) => { if (d === 1) stack.push(i); });
    const touch: number[][] = this.nodes.map(() => []);
    for (const l of L) if (!l.wrong) { touch[l.from].push(l.id); if (L[l.back].wrong) touch[l.to].push(l.id); }
    while (stack.length) {
      const v = stack.pop()!;
      for (const i of touch[v]) {
        if (gone[i]) continue;
        const l = L[i], o = l.from === v ? l.to : l.from;
        gone[i] = 1; if (l.back >= 0) gone[l.back] = 1;
        alive[v]--; if (--alive[o] === 1) stack.push(o);
      }
    }
    if (gone.every((x) => x)) gone.fill(0);
    const rim = L.filter((l) => !gone[l.id] && !(this.inner(this.nodes[l.from]) && this.inner(this.nodes[l.to])));
    if (rim.length < L.filter((l) => !gone[l.id]).length / 2) for (const l of rim) gone[l.id] = 1;
    const idx = new Int32Array(n).fill(-1), low = new Int32Array(n), on = new Uint8Array(n), comp = new Int32Array(n).fill(-1);
    const st: number[] = [], work: number[] = [], pos = new Int32Array(n);
    let t = 0, c = 0, best = -1, most = 0;
    for (let r = 0; r < n; r++) {
      if (gone[r] || L[r].wrong || idx[r] >= 0) continue;
      idx[r] = low[r] = t++; st.push(r); on[r] = 1; work.push(r);
      while (work.length) {
        const v = work[work.length - 1], outs = this.out[L[v].to];
        if (pos[v] < outs.length) {
          const w = outs[pos[v]++];
          if (gone[w] || L[w].wrong || w === L[v].back) continue;
          if (idx[w] < 0) { idx[w] = low[w] = t++; st.push(w); on[w] = 1; work.push(w); }
          else if (on[w]) low[v] = Math.min(low[v], idx[w]);
          continue;
        }
        work.pop();
        if (work.length) { const u = work[work.length - 1]; low[u] = Math.min(low[u], low[v]); }
        if (low[v] === idx[v]) {
          let size = 0, w: number;
          do { w = st.pop()!; on[w] = 0; comp[w] = c; size += L[w].len; } while (w !== v);
          if (size > most) { most = size; best = c; }
          c++;
        }
      }
    }
    for (const l of L) l.core = comp[l.id] === best;
    for (const l of L) if (l.wrong) l.core = L[l.back].core;
  }

  private spread(is: (l: Leg) => boolean, f: 'toBig' | 'toSmall') {
    const into: number[][] = this.nodes.map(() => []);
    for (const l of this.legs) { l[f] = 2000; if (!l.wrong) into[l.to].push(l.id); }
    let front: number[] = [];
    for (const l of this.legs) if (l.core && !l.wrong && is(l)) for (const i of into[l.from]) if (i !== l.back && this.legs[i][f] > 0) { this.legs[i][f] = 0; front.push(i); }
    while (front.length) {
      const next: number[] = [];
      for (const i of front) {
        const l = this.legs[i], d = l[f] + l.len;
        for (const j of into[l.from]) if (j !== l.back && d < this.legs[j][f] - 1) { this.legs[j][f] = d; next.push(j); }
      }
      front = next;
    }
  }

  onward(l: Leg) {
    let best = -1, top = 0.8;
    for (const i of this.out[l.to]) {
      const o = this.legs[i];
      if (i === l.back || o.wrong || (l.core && !o.core)) continue;
      const d = l.bx * o.ax + l.bz * o.az;
      if (d > top) { top = d; best = i; }
    }
    return best;
  }

  private ahead(l: Leg) {
    let run = l.len, cur = l;
    for (let k = 0; k < 30 && run < 900; k++) {
      const i = this.onward(cur);
      if (i < 0 || i === l.id) break;
      cur = this.legs[i]; run += cur.len;
      if (cur.ax * l.ax + cur.az * l.az < 0.7) break;
    }
    return run;
  }

  at(l: Leg, s: number, o = { x: 0, z: 0, dx: 0, dz: -1 }) {
    const c = l.cum;
    s = s < 0 ? 0 : s > l.len ? l.len : s;
    let lo = 0, hi = c.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (c[m] <= s) lo = m; else hi = m; }
    const a = l.pts[lo], b = l.pts[hi], len = c[hi] - c[lo] || 1e-6, t = Math.min(1, (s - c[lo]) / len);
    o.dx = (b[0] - a[0]) / len; o.dz = (b[1] - a[1]) / len;
    o.x = a[0] + (b[0] - a[0]) * t; o.z = a[1] + (b[1] - a[1]) * t;
    return o;
  }

  flip(q: Snap, wrong = false): Snap | null {
    const l = this.legs[q.leg];
    return l.back < 0 || (!wrong && this.legs[l.back].wrong) ? null : { leg: l.back, s: Math.max(0, l.len - q.s), d: q.d, x: q.x, z: q.z, dx: -q.dx, dz: -q.dz };
  }

  near(x: number, z: number, r: number): Snap[] {
    const found = new Map<number, Snap>();
    const G = this.cells;
    const i1 = Math.min(G.i0 + G.w - 1, Math.floor((x + r) / CELL)), j1 = Math.min(G.j0 + G.h - 1, Math.floor((z + r) / CELL));
    for (let i = Math.max(G.i0, Math.floor((x - r) / CELL)); i <= i1; i++)
      for (let j = Math.max(G.j0, Math.floor((z - r) / CELL)); j <= j1; j++) {
        const c = G.cell(i, j);
        for (let q = G.start[c]; q < G.start[c + 1]; q++) {
          const s = G.items[q], l = this.legs[this.segLeg[s]], k = this.segI[s], a = l.pts[k], b = l.pts[k + 1];
          const len = l.cum[k + 1] - l.cum[k];
          if (len <= 0) continue;
          const dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len;
          const t = Math.max(0, Math.min(len, (x - a[0]) * dx + (z - a[1]) * dz));
          const px = a[0] + dx * t, pz = a[1] + dz * t, d = Math.hypot(px - x, pz - z);
          if (d > r) continue;
          const was = found.get(l.id);
          if (!was || d < was.d) found.set(l.id, { leg: l.id, s: l.cum[k] + t, d, x: px, z: pz, dx, dz });
        }
      }
    return [...found.values()].sort((p, q) => p.d - q.d);
  }

  nearest(p: XZ): Snap | null {
    for (const r of [30, 120, 500]) { const q = this.near(p[0], p[1], r)[0]; if (q) return q; }
    return null;
  }
}
