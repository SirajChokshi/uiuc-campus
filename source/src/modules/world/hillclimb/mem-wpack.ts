
import type { XZ } from '../../../core/data.ts';
import type { Edge, GNode, Graph } from '../graph.ts';
import type { Arm, BikeLane, Corner, End, Junction, Side, Street } from '../layout.ts';
import type { Model } from '../model.ts';
import type { Router } from '../route.ts';
import type { Grid } from '../util.ts';
import { packGrid } from './mem-wheap-grid.ts';

const NONE: never[] = [];

const fit = <T>(l: T[]): T[] => (l.length ? l.slice() : NONE);

function same(a: object, b: object) {
  const x = a as Record<string, unknown>, y = b as Record<string, unknown>;
  let n = 0;
  for (const f in x) { if (!Object.is(x[f], y[f])) return false; n++; }
  const g = Object.keys(y);
  if (g.length !== n) return false;
  let i = 0;
  for (const f in x) if (g[i++] !== f) return false;
  return true;
}

function records<T extends object>(hash: (v: T) => number) {
  const seen = new Map<number, T[]>();
  return (v: T): T => {
    const h = hash(v), l = seen.get(h);
    if (!l) { seen.set(h, [v]); return v; }
    for (let i = 0; i < l.length; i++) if (l[i] === v || same(l[i], v)) return l[i];
    l.push(v);
    return v;
  };
}

function pairs<T extends readonly [unknown, unknown]>() {
  const seen = new Map<unknown, T[]>();
  let last: T | undefined;
  return (a: T[0], b: T[1]): T => {
    if (last && Object.is(last[0], a) && Object.is(last[1], b)) return last;
    let l = seen.get(a);
    if (!l) seen.set(a, (l = []));
    for (let i = 0; i < l.length; i++) if (Object.is(l[i][1], b)) return (last = l[i]);
    const o = [a, b] as unknown as T;
    l.push(o);
    return (last = o);
  };
}

const bits = new Float64Array(2), words = new Int32Array(bits.buffer);
const hash2 = (a: number, b: number) => {
  bits[0] = a; bits[1] = b;
  const h = Math.imul(words[0] ^ Math.imul(words[1], 0x9e3779b1), 0x85ebca6b) ^ Math.imul(words[2] ^ Math.imul(words[3], 0xc2b2ae35), 0x27d4eb2f);
  return h ^ (h >>> 15);
};

class Points {
  private head: Int32Array; private next: Int32Array; private list: XZ[] = [];
  constructor(size = 1 << 16) { this.head = new Int32Array(size).fill(-1); this.next = new Int32Array(size); }
  one(p: XZ): XZ {
    if (!p || p.length !== 2 || typeof p[0] !== 'number' || typeof p[1] !== 'number') return p;
    const h = hash2(p[0], p[1]) & (this.head.length - 1);
    for (let i = this.head[h]; i >= 0; i = this.next[i]) {
      const q = this.list[i];
      if (Object.is(q[0], p[0]) && Object.is(q[1], p[1])) return q;
    }
    const i = this.list.length;
    if (i === this.next.length) { const n = new Int32Array(i * 2); n.set(this.next); this.next = n; }
    this.list.push(p); this.next[i] = this.head[h]; this.head[h] = i;
    return p;
  }
  all(l: XZ[] | undefined) { if (l) for (let i = 0; i < l.length; i++) l[i] = this.one(l[i]); }
}

const plain = (e: End) => !e.junction && !e.next && !e.miter;

function packStreets(streets: Street[]) {
  const side = records<Side>((v) => hash2(v.verge, v.walk)), bike = records<BikeLane>((v) => hash2(v.inner, v.w)), end = records<End>((v) => hash2(v.trim, v.stop));
  const sides = pairs<Street['side']>(), bikes = pairs<Street['bikes']>(), park = pairs<Street['park']>(), sharrows = pairs<NonNullable<Street['sharrows']>>(), ends = pairs<Street['end']>();
  for (const st of streets) {
    st.cross = fit(st.cross); st.cuts = fit(st.cuts); st.arrows = fit(st.arrows);
    if (st.vis) st.vis = fit(st.vis);
    st.side = sides(side(st.side[0]), side(st.side[1]));
    const [l, r] = st.bikes;
    st.bikes = bikes(l && bike(l), r && bike(r));
    st.park = park(st.park[0], st.park[1]);
    if (st.sharrows) st.sharrows = sharrows(st.sharrows[0], st.sharrows[1]);
    const a = plain(st.end[0]) ? end(st.end[0]) : st.end[0], b = plain(st.end[1]) ? end(st.end[1]) : st.end[1];
    if (plain(a) && plain(b)) st.end = ends(a, b);
    else { st.end[0] = a; st.end[1] = b; }
  }
}

function fitter<T>(each?: (l: T[]) => void) {
  const done = new Map<T[], T[]>();
  return (l: T[]): T[] => {
    let o = done.get(l);
    if (!o) { o = fit(l); each?.(o); done.set(l, o); }
    return o;
  };
}

function packGraph(g: Graph, line: (l: XZ[]) => XZ[]) {
  for (const n of g.nodes) n.edges = fit(n.edges);
  for (const e of g.edges) {
    e.line.p = line(e.line.p);
    if (e.parts) e.parts = fit(e.parts);
  }
  if (g.byRoad) {
    const one = new Map<Edge, Edge[]>();
    for (const [id, l] of g.byRoad) {
      if (l.length !== 1) { g.byRoad.set(id, fit(l)); continue; }
      let o = one.get(l[0]);
      if (!o) one.set(l[0], (o = [l[0]]));
      g.byRoad.set(id, o);
    }
  }
}

function fitCells<T>(g: Grid<T>) {
  const seen = new Map<T, T[][]>();
  for (const [k, l] of g.cells) {
    if (!l.length) continue;
    let like = seen.get(l[0]);
    if (!like) seen.set(l[0], (like = []));
    let o = like.find((q) => q.length === l.length && q.every((v, i) => v === l[i]));
    if (!o) like.push((o = l.slice()));
    g.cells.set(k, o);
  }
}

export function packModel(M: Model) {
  const pts = new Points();
  for (const r of M.input.roads) if (r?.points) for (const p of r.points) pts.one(p);
  const line = fitter<XZ>((l) => pts.all(l)), arms = fitter<Arm>(), corners = fitter<Corner>();
  packGraph(M.g, (l) => { const o = fit(l); pts.all(o); return o; });
  packStreets(M.L.streets);
  const pack = (j: Junction) => {
    j.arms = arms(j.arms); j.corners = corners(j.corners); j.ring = line(j.ring);
    for (const c of j.corners) { c.pts = line(c.pts); c.line.p = line(c.line.p); }
  };
  for (const j of M.L.junctions) { pack(j); for (const f of j.fills ?? []) pack(f); }
  fitCells(M.L.jGrid);
}

function tagPool() {
  const seen = new Map<string, Record<string, string>>();
  return (t: Record<string, string>) => {
    let k = '';
    for (const f in t) k += `${f.length}:${f}${String(t[f]).length}:${t[f]}`;
    const o = seen.get(k);
    if (!o) { seen.set(k, t); return t; }
    return same(o, t) ? o : t;
  };
}

export function shareInput(M: Model) {
  const tags = tagPool(), pts = new Points();
  for (const e of M.g.edges) {
    for (const p of e.line.p) pts.one(p);
    e.tags = tags(e.tags);
    if (e.road.tags) e.road.tags = tags(e.road.tags);
  }
  for (const r of M.input.roads ?? []) if (r) { if (r.tags) r.tags = tags(r.tags); pts.all(r.points); }
  for (const p of M.input.props ?? []) if (p?.tags) p.tags = tags(p.tags);
  for (const it of M.F.items) if (it.src?.tags) it.src.tags = tags(it.src.tags);
}

export function packRouter(R: Router, source: Graph): Router {
  const g = R.g;
  if (g === source) return R;
  const idle: GNode = { i: -1, id: '', x: 0, z: 0, edges: NONE };
  g.nodes = g.nodes.map((n) => (n.edges.length ? ((n.edges = n.edges.slice()), n) : idle));
  g.edges = g.edges.slice();
  g.segs = packGrid(g.segs);
  return R;
}
