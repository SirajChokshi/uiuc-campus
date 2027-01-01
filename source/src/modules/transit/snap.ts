import type { Road, XZ } from '../../core/data.ts';
import { Graph } from './drive-net/reach.ts';
import { Segments, type Near } from './drive-net/segments.ts';
import { Line, busOnly, busRoad, pose } from './path.ts';

const STEP = 10;
const REACH = 22;
const HOP = 320;
const WRONG = 20;

export interface Edge { id: number; road: Road; dir: 1 | -1; from: string; to: string; line: Line; pen: number;   a: number; b: number }
interface Cand { e: Edge; t: number; d: number; cost: number; prev: number }

export interface Fit { chain: Edge[]; t0: number; t1: number }

const q = pose();

export class Snapper {
  private edges: Edge[] = [];
  private graph: Graph<Edge>;
  private links = new Map<number, { c: number; pen: number } | null>();
  private grid: Segments<Edge>;
  private candCache = new Map<number, Near<Edge>[]>();

  constructor(roads: Road[]) {
    for (const r of roads) {
      if (!busRoad(r) || !r.from || !r.to || r.points.length < 2) continue;
      const t = r.tags ?? {};
      const pen = busOnly(r) ? 0 : r.kind === 'service' ? (t.service === 'parking_aisle' || t.service === 'driveway' ? 9 : 5) : r.kind === 'residential' ? 1 : 0;
      const add = (dir: 1 | -1, pen: number) => {
        const line = new Line(dir > 0 ? r.points : [...r.points].reverse());
        if (line.length < 0.01) return;
        const e: Edge = { id: this.edges.length, road: r, dir, from: dir > 0 ? r.from! : r.to!, to: dir > 0 ? r.to! : r.from!, line, pen, a: 0, b: 0 };
        this.edges.push(e);
      };
      add(1, pen);
      add(-1, r.oneway ? pen + WRONG : pen);
    }
    this.grid = new Segments(this.edges, REACH);
    this.graph = new Graph(this.edges, (e) => e.from, (e) => e.to, (e) => e.line.length * (1 + e.pen * 0.05), HOP);
    for (const e of this.edges) { e.a = this.graph.id(e.from); e.b = this.graph.id(e.to); }
  }

  get usable() { return this.edges.length > 0; }

  private near(x: number, z: number, dx: number, dz: number) {
    const key = (Math.round(x + 4000) * 8192 + Math.round(z + 4000)) * 64 + ((Math.round((Math.atan2(dz, dx) / Math.PI) * 16) + 32) % 64);
    const hit = this.candCache.get(key);
    if (hit) return hit;
    const list = this.grid.near(x, z, dx, dz, 6);
    this.candCache.set(key, list);
    return list;
  }

  private hop(a: Cand, b: Cand, gap: number, most: number) {
    if (a.e === b.e) return b.t - a.t < -8 ? Infinity : Math.abs(b.t - a.t - gap) * 0.6;
    const key = a.e.id * 1048576 + b.e.id;
    let link = this.links.get(key);
    if (link === undefined) {
      let far = Infinity;
      if (most < Infinity) {
        if (most < 0.5) return Infinity;
        far = Math.max(0, gap + (most - 0.5) / 0.6 - (a.e.line.length - a.t) - b.t) + 1e-6;
      }
      const n = this.graph.from(a.e.b).to(b.e.a, far);
      if (!n) { if (far >= HOP) this.links.set(key, null); return Infinity; }
      let pen = a.e.road === b.e.road ? 60 : 0;
      if (!pen && n.via) {
        if (n.via.road === b.e.road) pen = 80;
        else {
          let cur = n;
          for (let k = 0; k < 4 && cur.via!.a !== a.e.b; k++) cur = cur.back!;
          if (cur.via!.road === a.e.road) pen = 80;
        }
      }
      this.links.set(key, (link = { c: n.c, pen }));
    } else if (link === null) return Infinity;
    const len = a.e.line.length - a.t + link.c + b.t;
    return Math.abs(len - gap) * 0.6 + Math.max(0, len - gap * 1.5 - 10) * 1.5 + link.pen + 0.5;
  }

  fit(shape: XZ[], stops: XZ[]): Fit[] | null {
    const src = new Line(shape), n = Math.max(1, Math.round(src.length / STEP)), step = src.length / n;
    const served: { i: number; x: number; z: number }[] = [];
    let from = 0;
    const sx: number[] = [], sz: number[] = [], hx: number[] = [], hz: number[] = [];
    for (let i = 0; i <= n; i++) {
      src.at(i * step, q); sx.push(q.x); sz.push(q.z);
      src.at(Math.max(0, i * step - 6), q); const ax = q.x, az = q.z;
      src.at(Math.min(src.length, i * step + 6), q);
      const l = Math.hypot(q.x - ax, q.z - az) || 1; hx.push((q.x - ax) / l); hz.push((q.z - az) / l);
    }
    for (const [x, z] of stops) {
      let bi = -1, bd = 60;
      for (let i = from; i <= n; i++) {
        const ex = sx[i] - x, ez = sz[i] - z;
        if (ex * ex + ez * ez > bd * bd + 1e-6) { if (bi >= 0 && i - bi > 10 && bd < 30) break; continue; }
        const d = Math.hypot(ex, ez);
        if (d < bd) { bd = d; bi = i; } else if (bi >= 0 && i - bi > 10 && bd < 30) break;
      }
      if (bi >= 0) { served.push({ i: bi, x, z }); from = bi; }
    }
    const stopAt = new Map(served.map((s) => [s.i, s]));

    const fits: Fit[] = [];
    let layers: Cand[][] = [], at: number[] = [], missed = 0, run = 0;
    const flush = () => { if (layers.length >= 3 || (layers.length >= 1 && n < 6)) fits.push(this.trace(layers)); layers = []; at = []; run = 0; };
    for (let i = 0; i <= n; i++) {
      const near = this.near(sx[i], sz[i], hx[i], hz[i]), st = stopAt.get(i);
      const prev = layers[layers.length - 1], gap = prev ? (i - at[at.length - 1]) * step : 0;
      const curb = st ? near.map((m) => { const h = project(m.e, st.x, st.z); return h.d + (h.side < -1 ? 8 : 0) + m.e.pen; }) : null;
      const least = curb ? Math.min(...curb) : 0;
      const cur: Cand[] = [];
      for (let k = 0; k < near.length; k++) {
        const m = near[k];
        const c: Cand = { e: m.e, t: m.t, d: m.d, cost: m.d * 0.5 + m.e.pen + (1 - m.dot) * 8, prev: -1 };
        if (curb) c.cost += Math.min(80, (curb[k] - least) * 12);
        if (prev) {
          let bc = Infinity, cap = Infinity;
          for (let j = 0; j < prev.length; j++) if (prev[j].e === c.e) cap = Math.min(cap, prev[j].cost + this.hop(prev[j], c, gap, Infinity));
          for (let j = 0; j < prev.length; j++) {
            if (prev[j].cost >= bc) continue;
            const v = prev[j].cost + this.hop(prev[j], c, gap, Math.min(bc, cap) - prev[j].cost + 1e-6);
            if (v < bc) { bc = v; c.prev = j; }
          }
          if (c.prev < 0) continue;
          c.cost += bc;
        }
        cur.push(c);
      }
      if (!cur.length) {
        missed++;
        if (prev && ++run > 8 && near.length) { flush(); run = 0; }
        continue;
      }
      run = 0;
      layers.push(cur); at.push(i);
    }
    flush();
    return fits.length && missed < n * 0.3 + 4 ? fits : null;
  }

  private trace(layers: Cand[][]): Fit {
    const seq: Cand[] = [], last = layers[layers.length - 1];
    let j = last.reduce((b, c, k) => (c.cost < last[b].cost ? k : b), 0);
    for (let k = layers.length - 1; k >= 0; k--) { const c = layers[k][j]; seq.push(c); j = c.prev; }
    seq.reverse();
    const chain = [seq[0].e];
    for (let k = 1; k < seq.length; k++) {
      const a = seq[k - 1].e, b = seq[k].e;
      if (a === b) continue;
      const mid: Edge[] = [];
      for (let w = this.graph.from(a.b).to(b.a)!; w.via; w = w.back!) mid.push(w.via);
      chain.push(...mid.reverse(), b);
    }
    let t0 = seq[0].t, t1 = seq[seq.length - 1].t;
    for (let i = 0; i < chain.length - 1; i++) {
      let k = 0, len = 0;
      while (i - k >= 0 && i + 1 + k < chain.length && chain[i - k].road === chain[i + 1 + k].road && chain[i - k].dir !== chain[i + 1 + k].dir) { len += chain[i - k].line.length - (i - k === 0 ? t0 : 0); k++; }
      if (!k || len > 40) continue;
      const a = i - k + 1, b = i + k;
      if (a === 0 && b === chain.length - 1) continue;
      if (a === 0) { chain.splice(0, b + 1); t0 = 0; i = -1; }
      else if (b === chain.length - 1) { t1 = chain[a - 1].line.length; chain.length = a; }
      else { chain.splice(a, b - a + 1); i = a - 2; }
    }
    return { chain, t0, t1 };
  }
}

function project(e: Edge, x: number, z: number) {
  const L = e.line, w = (e.road.width || 8) / 2;
  let best = { d: Infinity, side: 0, c: Infinity };
  for (let k = 0; k < L.xs.length - 1; k++) {
    const len = L.ss[k + 1] - L.ss[k];
    if (len < 1e-6) continue;
    const ux = (L.xs[k + 1] - L.xs[k]) / len, uz = (L.zs[k + 1] - L.zs[k]) / len, rx = x - L.xs[k], rz = z - L.zs[k];
    const along = rx * ux + rz * uz, t = Math.min(Math.max(along, -10), len + 10), side = rx * -uz + rz * ux, c = Math.hypot(along - t, side);
    if (c < best.c) best = { d: Math.hypot(along - t, side - w), side, c };
  }
  return best;
}

export interface Centerline {
  line: Line;
  spans: { s: number; road: Road | null; dir: number }[];
  nodes: { s: number; node: string; road: Road; x: number; z: number; dx: number; dz: number }[];
}

export function centerline(fits: Fit[], loop: boolean): Centerline | null {
  const pts: XZ[] = [], spans: Centerline['spans'] = [], nodes: Centerline['nodes'] = [];
  let s = 0;
  const push = (x: number, z: number) => {
    const l = pts[pts.length - 1];
    if (l) { const d = Math.hypot(x - l[0], z - l[1]); if (d < 0.05) return; s += d; }
    pts.push([x, z]);
  };
  for (const f of fits) {
    f.chain[0].line.at(f.t0, q);
    if (pts.length) { spans.push({ s, road: null, dir: 1 }); push(q.x, q.z); }
    f.chain.forEach((e, k) => {
      const L = e.line, a = k === 0 ? f.t0 : 0, b = k === f.chain.length - 1 ? f.t1 : L.length;
      L.at(a, q); push(q.x, q.z);
      spans.push({ s, road: e.road, dir: e.dir });
      for (let i = L.seg(a) + 1; i < L.xs.length && L.ss[i] < b; i++) push(L.xs[i], L.zs[i]);
      L.at(b, q); push(q.x, q.z);
      if (k < f.chain.length - 1) { L.at(Math.max(0, L.length - 0.01), q); nodes.push({ s, node: e.to, road: e.road, x: pts[pts.length - 1][0], z: pts[pts.length - 1][1], dx: q.dx, dz: q.dz }); }
    });
  }
  if (pts.length < 2 || s < 30) return null;
  if (loop) { spans.push({ s, road: spans[0].road, dir: spans[0].dir }); push(pts[0][0], pts[0][1]); }
  return { line: new Line(pts), spans, nodes };
}
