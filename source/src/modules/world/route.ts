import type { XZ } from '../../core/data.ts';
import { Graph, type Edge, type GNode, type Hit } from './graph.ts';
import { dist, offsetLine } from './util.ts';

export type Mode = 'drive' | 'walk';

export class Heap {
  k: number[] = []; v: number[] = [];
  get size() { return this.k.length; }
  push(key: number, val: number) {
    let i = this.k.length; this.k.push(key); this.v.push(val);
    while (i > 0) { const p = (i - 1) >> 1; if (this.k[p] <= key) break; this.k[i] = this.k[p]; this.v[i] = this.v[p]; i = p; }
    this.k[i] = key; this.v[i] = val;
  }
  pop() {
    const top = this.v[0], key = this.k.pop()!, val = this.v.pop()!, n = this.k.length;
    if (n) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1; if (c >= n) break;
        if (c + 1 < n && this.k[c + 1] < this.k[c]) c++;
        if (this.k[c] >= key) break;
        this.k[i] = this.k[c]; this.v[i] = this.v[c]; i = c;
      }
      this.k[i] = key; this.v[i] = val;
    }
    return top;
  }
}

function driveCost(e: Edge) {
  if (e.cls !== 'drive' || e.kind === 'busway') return Infinity;
  const acc = e.tags.access ?? e.tags.motor_vehicle;
  let f = 1 / e.speed;
  if (e.kind === 'service') f *= e.tags.service === 'parking_aisle' || e.tags.service === 'driveway' ? 4 : 2.5;
  if (acc === 'private' || acc === 'no') f *= 5;
  return f;
}
function walkCost(e: Edge) {
  if (e.cls === 'rail') return Infinity;
  if (e.tags.foot === 'no') return 20;
  switch (e.kind) {
    case 'footway': return 1;
    case 'path': return 1.1;
    case 'steps': return 1.3;
    case 'cycleway': return 1.15;
    case 'service': return 1.6;
    case 'busway': return 6;
    default: {
      const sw = e.road.sidewalk;
      const has = sw === 'both' || sw === 'left' || sw === 'right';
      if (has) return 1.15;
      if (sw === 'none') return e.rank >= 5 ? 4 : e.rank >= 4 ? 2.5 : 1.6;
      return e.rank >= 5 ? 1.8 : 1.3;
    }
  }
}

export class Router {
  g: Graph; mode: Mode;
  cost: Float64Array;
  comp: Int32Array;
  compSize: number[] = [];
  minCost = Infinity;
  private gs: Float64Array; private prev: Int32Array; private stamp: Uint32Array; private gen = 0;
  private penalty: (n: GNode) => number;
  walkOff: (e: Edge, side: number) => number;

  constructor(g: Graph, mode: Mode, penalty: (n: GNode) => number = () => 0) {
    this.g = g; this.mode = mode; this.penalty = penalty;
    this.walkOff = (e) => e.hw + 1.2;
    this.cost = Float64Array.from(g.edges, mode === 'drive' ? driveCost : walkCost);
    for (const c of this.cost) if (c < this.minCost) this.minCost = c;
    const n = g.nodes.length;
    this.gs = new Float64Array(n); this.prev = new Int32Array(n); this.stamp = new Uint32Array(n);
    this.comp = new Int32Array(n).fill(-1);
    for (const s of g.nodes) {
      if (this.comp[s.i] >= 0 || !s.edges.some((e) => this.cost[e.i] < Infinity)) continue;
      const id = this.compSize.length, q = [s]; let size = 0;
      this.comp[s.i] = id;
      while (q.length) {
        const u = q.pop()!;
        for (const e of u.edges) {
          if (this.cost[e.i] === Infinity) continue;
          size += e.line.len;
          const v = e.a === u ? e.b : e.a;
          if (this.comp[v.i] < 0) { this.comp[v.i] = id; q.push(v); }
        }
      }
      this.compSize.push(size);
    }
  }

  private ok = (e: Edge) => this.cost[e.i] < Infinity;

  snaps(p: XZ, comp = -1): Hit[] {
    const f = comp < 0 ? this.ok : (e: Edge) => this.ok(e) && this.comp[e.a.i] === comp;
    for (const r of [60, 200, 600, 2000]) {
      const hs = this.g.near(p[0], p[1], r, f);
      if (!hs.length) continue;
      const score = (h: Hit) => h.d + (this.mode === 'drive' ? (h.e.kind === 'service' ? 15 : 0) : (this.cost[h.e.i] - 1) * 8) + (this.compSize[this.comp[h.e.a.i]] < 400 ? 150 : 0);
      hs.sort((a, b) => score(a) - score(b));
      if (score(hs[0]) > r && r < 2000) continue;
      return hs.filter((h) => score(h) < score(hs[0]) + 25).slice(0, 4);
    }
    return [];
  }

  route(from: XZ, to: XZ): XZ[] {
    if (!this.g.edges.length || this.minCost === Infinity) return [];
    let A = this.snaps(from), B = this.snaps(to);
    if (!A.length || !B.length) return [];
    const ca = this.comp[A[0].e.a.i], cb = this.comp[B[0].e.a.i];
    let comp = ca;
    if (ca !== cb) {
      comp = this.compSize[ca] >= this.compSize[cb] ? ca : cb;
      const A2 = this.snaps(from, comp), B2 = this.snaps(to, comp);
      if (A2.length && B2.length && Math.max(A2[0].d, B2[0].d) < 400) { A = A2; B = B2; }
      else return [];
    }
    A = A.filter((h) => this.comp[h.e.a.i] === comp); B = B.filter((h) => this.comp[h.e.a.i] === comp);
    const drive = this.mode === 'drive', snapW = drive ? 0.15 : 1.5;
    const gen = ++this.gen, { gs, prev, stamp } = this, heap = new Heap();
    const H = (n: GNode) => Math.hypot(n.x - to[0], n.z - to[1]) * this.minCost;
    let best = Infinity, goal: { a?: Hit; b: Hit; node: number } | null = null;
    const relax = (n: GNode, c: number, via: number) => {
      if (stamp[n.i] === gen && gs[n.i] <= c) return;
      stamp[n.i] = gen; gs[n.i] = c; prev[n.i] = via; heap.push(c + H(n), n.i);
    };
    A.forEach((h, i) => {
      const e = h.e, w = this.cost[e.i], c0 = h.d * snapW;
      for (const b of B) if (b.e === e && (!drive || !e.oneway || b.s >= h.s)) {
        const c = c0 + Math.abs(b.s - h.s) * w + b.d * snapW;
        if (c < best) { best = c; goal = { a: h, b, node: -1 }; }
      }
      relax(e.b, c0 + (e.line.len - h.s) * w, -1 - i * 2);
      if (!drive || !e.oneway) relax(e.a, c0 + h.s * w, -2 - i * 2);
    });
    const ends = new Map<number, { b: Hit; c: number }[]>();
    const addEnd = (n: number, b: Hit, c: number) => { const l = ends.get(n); if (l) l.push({ b, c }); else ends.set(n, [{ b, c }]); };
    for (const b of B) {
      const w = this.cost[b.e.i];
      addEnd(b.e.a.i, b, b.s * w + b.d * snapW);
      if (!drive || !b.e.oneway) addEnd(b.e.b.i, b, (b.e.line.len - b.s) * w + b.d * snapW);
    }
    while (heap.size) {
      if (heap.k[0] >= best) break;
      const f = heap.k[0], u = heap.pop(), n = this.g.nodes[u], c = gs[u];
      if (f > c + H(n) + 1e-6) continue;
      for (const t of ends.get(u) ?? []) if (c + t.c < best) { best = c + t.c; goal = { b: t.b, node: u }; }
      const pen = this.penalty(n);
      for (const e of n.edges) {
        const w = this.cost[e.i];
        if (w === Infinity) continue;
        const fwd = e.a.i === u;
        if (!fwd && drive && e.oneway) continue;
        relax(fwd ? e.b : e.a, c + pen + w * e.line.len, e.i * 2 + (fwd ? 0 : 1));
      }
    }
    const G = goal as { a?: Hit; b: Hit; node: number } | null;
    if (!G) return [];
    const legs: { e: Edge; s0: number; s1: number }[] = [];
    if (G.a) legs.push({ e: G.a.e, s0: G.a.s, s1: G.b.s });
    else {
      const chain: number[] = [];
      let u = G.node;
      while (prev[u] >= 0) { const v = prev[u], e = this.g.edges[v >> 1]; chain.push(v); u = v & 1 ? e.b.i : e.a.i; }
      const code = -1 - prev[u], a = A[code >> 1];
      legs.push({ e: a.e, s0: a.s, s1: code & 1 ? 0 : a.e.line.len });
      for (const v of chain.reverse()) { const e = this.g.edges[v >> 1]; legs.push({ e, s0: v & 1 ? e.line.len : 0, s1: v & 1 ? 0 : e.line.len }); }
      legs.push({ e: G.b.e, s0: G.node === G.b.e.a.i ? 0 : G.b.e.line.len, s1: G.b.s });
    }
    const out: XZ[] = [];
    const put = (p: XZ) => { if (!out.length || dist(out[out.length - 1], p) > 0.3) out.push([p[0], p[1]]); };
    if (!drive) put(from);
    let anchor: XZ = from;
    for (const l of legs) {
      if (Math.abs(l.s1 - l.s0) < 0.05) continue;
      let pts = l.e.line.slice(Math.min(l.s0, l.s1), Math.max(l.s0, l.s1));
      if (!drive && l.e.cls === 'drive') {
        const sw = l.e.road.sidewalk;
        const side = sw === 'left' ? -1 : sw === 'right' ? 1 : l.e.line.project(anchor[0], anchor[1])[2] < 0 ? -1 : 1;
        pts = offsetLine(pts, side * this.walkOff(l.e, side));
      }
      if (l.s1 < l.s0) pts.reverse();
      pts.forEach(put);
      anchor = pts[pts.length - 1];
    }
    if (!out.length) put([G.b.x, G.b.z]);
    if (!drive) put(to);
    if (out.length === 1) out.push([out[0][0], out[0][1]]);
    return out;
  }
}
