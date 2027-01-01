import type { Road, XZ } from '../../../core/data.ts';
import type { Edge, Snap } from '../nav.ts';
import { Grid } from './grid.ts';

const dist = (ax: number, az: number, bx: number, bz: number) => Math.hypot(ax - bx, az - bz);
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const EPS = 1e-6;

export interface GNode { x: number; z: number; edges: Edge[]; comp: number }

function beyond(ax: number, az: number, bx: number, bz: number, r: number) {
  const dx = ax - bx, dz = az - bz, q = dx * dx + dz * dz, hi = r + EPS, lo = r - EPS;
  if (q > hi * hi) return true;
  if (lo > 0 && q < lo * lo) return false;
  return Math.hypot(dx, dz) > r;
}

const LIM = 2 ** 30;
class Cells {
  uses: Int32Array; last: Int32Array; node: Int32Array;
  private kx: Int32Array; private kz: Int32Array; private slot: Int32Array;
  private mask: number;
  private n = 0;
  private odd: Map<string, number> | null = null;
  constructor(cap: number) {
    let size = 64;
    while (size < cap * 2) size *= 2;
    this.mask = size - 1;
    this.slot = new Int32Array(size).fill(-1);
    this.kx = new Int32Array(cap); this.kz = new Int32Array(cap);
    this.uses = new Int32Array(cap); this.last = new Int32Array(cap).fill(-1); this.node = new Int32Array(cap).fill(-1);
  }
  id(p: XZ) {
    const a = Math.round(p[0] * 2), b = Math.round(p[1] * 2);
    if (!(a > -LIM && a < LIM && b > -LIM && b < LIM)) {
      const k = `${a},${b}`, m = (this.odd ??= new Map());
      let i = m.get(k);
      if (i === undefined) m.set(k, (i = this.n++));
      return i;
    }
    const x = a | 0, z = b | 0;
    let s = (Math.imul(x, 0x9e3779b1) ^ Math.imul(z, 0x85ebca6b)) & this.mask;
    for (;;) {
      const i = this.slot[s];
      if (i < 0) { const j = (this.slot[s] = this.n++); this.kx[j] = x; this.kz[j] = z; return j; }
      if (this.kx[i] === x && this.kz[i] === z) return i;
      s = (s + 1) & this.mask;
    }
  }
}

export function buildGraph(roads: Road[], filter: (r: Road) => boolean, join: number, nodes: GNode[], edges: Edge[], costs: Partial<Record<Road['kind'], number>>) {
  const list: Road[] = [];
  let verts = 0;
  for (let r = 0; r < roads.length; r++) { const o = roads[r]; if (o.points.length > 1 && filter(o)) { list.push(o); verts += o.points.length; } }
  const R = list.length, segs = verts - R;
  const C = new Cells(verts + 2 * R + 1), ids = new Int32Array(verts), first = new Int32Array(R + 1);
  let v = 0;
  for (let r = 0; r < R; r++) {
    const pts = list[r].points;
    first[r] = v;
    for (let i = 0; i < pts.length; i++) {
      const k = (ids[v++] = C.id(pts[i]));
      if (C.last[k] !== r) { C.last[k] = r; C.uses[k]++; }
    }
  }
  first[R] = v;

  const box = new Float64Array(segs * 4), segRoad = new Int32Array(segs);
  for (let r = 0, s = 0; r < R; r++) {
    const pts = list[r].points;
    let ax = pts[0][0], az = pts[0][1];
    for (let i = 1; i < pts.length; i++, s++) {
      const b = pts[i], bx = b[0], bz = b[1], o = s * 4;
      segRoad[s] = r;
      if (ax < bx) { box[o] = ax; box[o + 2] = bx; } else { box[o] = bx; box[o + 2] = ax; }
      if (az < bz) { box[o + 1] = az; box[o + 3] = bz; } else { box[o + 1] = bz; box[o + 3] = az; }
      ax = bx; az = bz;
    }
  }
  const near = new Grid(32, box, segs), reach = join + EPS;
  const inserts = new Map<number, { i: number; t: number; p: XZ }[]>();
  const ends: (XZ | undefined)[] = new Array(2 * R);
  for (let r = 0; r < R; r++) {
    const road = list[r], pts = road.points;
    for (let side = 0; side < 2; side++) {
      const end = side ? pts.length - 1 : 0;
      if (C.uses[ids[first[r] + end]] > 1) continue;
      const p = pts[end], px = p[0], pz = p[1], layer = road.layer ?? 0, S = near.size;
      const qi = Math.floor((px - join) / S), qj = Math.floor((pz - join) / S);
      const a0 = Math.max(qi, near.i0), a1 = Math.min(Math.floor((px + join) / S), near.i0 + near.w - 1);
      const b0 = Math.max(qj, near.j0), b1 = Math.min(Math.floor((pz + join) / S), near.j0 + near.h - 1);
      let best = -1, bt = 0, bd = 0;
      if (b0 <= b1) for (let i = a0; i <= a1; i++) {
        const base = (i - near.i0) * near.h - near.j0;
        for (let q = near.start[base + b0], stop = near.start[base + b1 + 1]; q < stop; q++) {
          const c = near.items[q], o = c * 4;
          if (px < box[o] - reach || px > box[o + 2] + reach || pz < box[o + 1] - reach || pz > box[o + 3] + reach) continue;
          const other = segRoad[c];
          if (other === r || (list[other].layer ?? 0) !== layer) continue;
          const op = list[other].points, si = c - (first[other] - other), A = op[si], B = op[si + 1], ax = A[0], az = A[1], bx = B[0], bz = B[1];
          const l2 = (bx - ax) ** 2 + (bz - az) ** 2 || 1e-6, t = clamp(((px - ax) * (bx - ax) + (pz - az) * (bz - az)) / l2, 0, 1);
          const d = dist(px, pz, ax + (bx - ax) * t, az + (bz - az) * t);
          if (d <= join && (best < 0 || d < bd)) { best = c; bt = t; bd = d; }
        }
      }
      if (best < 0) continue;
      const br = segRoad[best], bi = best - (first[br] - br), o = list[br].points, A = o[bi] as XZ, B = o[bi + 1] as XZ, l = dist(A[0], A[1], B[0], B[1]);
      let q: XZ;
      if (bt * l < join) q = A;
      else if ((1 - bt) * l < join) q = B;
      else {
        let ins = inserts.get(br);
        if (!ins) inserts.set(br, (ins = []));
        const hit = ins.find((m) => m.i === bi && Math.abs(m.t - bt) * l < join);
        q = hit?.p ?? [A[0] + (B[0] - A[0]) * bt, A[1] + (B[1] - A[1]) * bt];
        if (!hit) ins.push({ i: bi, t: bt, p: q });
      }
      ends[r * 2 + side] = q;
      C.uses[(ids[first[r] + end] = C.id(q))] = 2;
    }
  }

  const node = (k: number, p: XZ) => {
    let n = C.node[k];
    if (n < 0) { C.node[k] = n = nodes.length; nodes.push({ x: p[0], z: p[1], edges: [], comp: -1 }); }
    return n;
  };
  const buf: XZ[] = [];
  for (let r = 0; r < R; r++) {
    const road = list[r], src = road.points as XZ[], tail = src.length - 1;
    const head = ends[r * 2], foot = ends[r * 2 + 1], ins = inserts.size ? inserts.get(r) : undefined;
    let pts = src, ks = ids, off = first[r];
    if (head || foot || ins) {
      pts = src.slice();
      if (head) pts[0] = head;
      if (foot) pts[tail] = foot;
      if (ins) {
        ins.sort((a, b) => a.i - b.i || a.t - b.t);
        const out: XZ[] = [], ok = new Int32Array(pts.length + ins.length);
        let j = 0;
        for (let i = 0; i < pts.length; i++) {
          ok[out.length] = ids[off + i]; out.push(pts[i]);
          while (j < ins.length && ins[j].i === i) { ok[out.length] = C.id(ins[j].p); out.push(ins[j++].p); }
        }
        pts = out; ks = ok; off = 0;
      }
    }
    const cost = costs[road.kind] ?? 1;
    let start = 0;
    for (let i = 1; i < pts.length; i++) {
      if (i < pts.length - 1 && C.uses[ks[off + i]] < 2) continue;
      let m = 0, end = start;
      buf[m++] = pts[start];
      for (let k = start + 1; k <= i; k++) {
        const p = pts[k], q = pts[k - 1];
        if (beyond(p[0], p[1], q[0], q[1], 0.05)) { buf[m++] = p; end = k; }
      }
      const from = start;
      start = i;
      if (m < 2) continue;
      const a = node(ks[off + from], buf[0]), b = node(ks[off + end], buf[m - 1]);
      if (a === b) continue;
      let seg: XZ[], cum: number[];
      if (m === 2) {
        const p = buf[0], q = buf[1];
        seg = [p, q]; cum = [0, dist(p[0], p[1], q[0], q[1])];
      } else {
        seg = buf.slice(0, m); cum = new Array<number>(m).fill(0);
        for (let k = 1; k < m; k++) cum[k] = cum[k - 1] + dist(seg[k - 1][0], seg[k - 1][1], seg[k][0], seg[k][1]);
      }
      edges.push({ id: edges.length, a, b, pts: seg, cum, len: cum[m - 1], road, cost });
    }
  }
  const deg = new Int32Array(nodes.length);
  for (let i = 0; i < edges.length; i++) { deg[edges[i].a]++; deg[edges[i].b]++; }
  for (let n = 0; n < nodes.length; n++) { nodes[n].edges = new Array<Edge>(deg[n]).fill(edges[0]); deg[n] = 0; }
  for (let i = 0; i < edges.length; i++) { const e = edges[i]; nodes[e.a].edges[deg[e.a]++] = e; nodes[e.b].edges[deg[e.b]++] = e; }
}


export class Segments {
  private grid: Grid;
  private f: Float64Array;
  private edge: Int32Array;
  private edges: Edge[];

  constructor(edges: Edge[]) {
    this.edges = edges;
    let n = 0;
    for (const e of edges) n += e.pts.length - 1;
    const f = (this.f = new Float64Array(n * 6)), box = new Float64Array(n * 4), edge = (this.edge = new Int32Array(n));
    let s = 0;
    for (const e of edges) for (let i = 0; i < e.pts.length - 1; i++, s++) {
      const a = e.pts[i], b = e.pts[i + 1], o = s * 6, c = s * 4;
      f[o] = a[0]; f[o + 1] = a[1]; f[o + 2] = b[0]; f[o + 3] = b[1]; f[o + 4] = e.cum[i + 1] - e.cum[i]; f[o + 5] = e.cum[i];
      edge[s] = e.id;
      box[c] = Math.min(a[0], b[0]); box[c + 1] = Math.min(a[1], b[1]); box[c + 2] = Math.max(a[0], b[0]); box[c + 3] = Math.max(a[1], b[1]);
    }
    this.grid = new Grid(48, box, n);
  }

  snap(x: number, z: number, r: number, accept?: (e: Edge) => boolean): Snap | null {
    for (let rr = Math.min(r, 40); ; rr = Math.min(r, rr * 3)) {
      const best = this.within(x, z, rr, accept);
      if (best || rr >= r) return best;
    }
  }

  private within(x: number, z: number, rr: number, accept?: (e: Edge) => boolean): Snap | null {
    const g = this.grid, S = g.size, { f, edge, edges } = this, { start, items, i0, j0, w, h } = g;
    const qi = Math.floor((x - rr) / S), qj = Math.floor((z - rr) / S), ei = Math.floor((x + rr) / S), ej = Math.floor((z + rr) / S);
    if (!(qi <= ei && qj <= ej) || !w) return null;
    const a0 = Math.max(qi, i0), a1 = Math.min(ei, i0 + w - 1), b0 = Math.max(qj, j0), b1 = Math.min(ej, j0 + h - 1);
    if (a0 > a1 || b0 > b1) return null;
    const ci = clamp(Math.floor(x / S), a0, a1), cj = clamp(Math.floor(z / S), b0, b1);
    const rings = Math.max(ci - a0, a1 - ci, cj - b0, b1 - cj);
    let best = -1, bd = rr, bt = 0, bx = 0, bz = 0, bdx = 0, bdz = 0;
    for (let ring = 0; ring <= rings; ring++) {
      if (best >= 0 && ring > 0) {
        const gap = Math.min(x - (ci - ring + 1) * S, (ci + ring) * S - x, z - (cj - ring + 1) * S, (cj + ring) * S - z);
        if (gap > bd + EPS) break;
      }
      const lo = Math.max(a0, ci - ring), hi = Math.min(a1, ci + ring), top = Math.max(b0, cj - ring), bot = Math.min(b1, cj + ring);
      for (let i = lo; i <= hi; i++) {
        const base = (i - i0) * h - j0, side = i === ci - ring || i === ci + ring;
        for (let j = top; j <= bot; j++) {
          if (!side && j !== cj - ring && j !== cj + ring) { j = cj + ring - 1; continue; }
          const end = start[base + j + 1];
          for (let p = start[base + j]; p < end; p++) {
            const k = items[p], o = k * 6, ax = f[o], az = f[o + 1], ex = f[o + 2], ez = f[o + 3], lim = bd + EPS;
            if ((x < ax - lim && x < ex - lim) || (x > ax + lim && x > ex + lim) || (z < az - lim && z < ez - lim) || (z > az + lim && z > ez + lim)) continue;
            const l = f[o + 4], dx = (ex - ax) / l, dz = (ez - az) / l, t = clamp((x - ax) * dx + (z - az) * dz, 0, l);
            const px = ax + dx * t, pz = az + dz * t, ux = x - px, uz = z - pz;
            if (ux * ux + uz * uz > lim * lim) continue;
            const d = Math.hypot(ux, uz);
            if (!(d <= bd)) continue;
            if (best >= 0 && d === bd && (k === best || !g.before(k, best, qi, qj))) continue;
            if (accept && !accept(edges[edge[k]])) continue;
            best = k; bd = d; bt = t; bx = px; bz = pz; bdx = dx; bdz = dz;
          }
        }
      }
    }
    return best < 0 ? null : { edge: edges[edge[best]], s: f[best * 6 + 5] + bt, x: bx, z: bz, dist: bd, dx: bdx, dz: bdz };
  }
}


export class Queue {
  private ids = new Int32Array(256);
  private keys = new Float64Array(256);
  size = 0;
  push(id: number, k: number) {
    if (this.size === this.ids.length) {
      const a = new Int32Array(this.size * 2), b = new Float64Array(this.size * 2);
      a.set(this.ids); b.set(this.keys); this.ids = a; this.keys = b;
    }
    const { ids, keys } = this;
    let i = this.size++;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (keys[p] <= k) break;
      ids[i] = ids[p]; keys[i] = keys[p]; i = p;
    }
    ids[i] = id; keys[i] = k;
  }
  pop() {
    const { ids, keys } = this, top = ids[0], n = --this.size, id = ids[n], k = keys[n];
    if (n) {
      let i = 0;
      for (;;) {
        let c = i * 2 + 1;
        if (c >= n) break;
        if (c + 1 < n && keys[c + 1] < keys[c]) c++;
        if (keys[c] >= k) break;
        ids[i] = ids[c]; keys[i] = keys[c]; i = c;
      }
      ids[i] = id; keys[i] = k;
    }
    return top;
  }
}

export class Search {
  readonly g: Float64Array;
  readonly prev: Int32Array;
  private guess: Float64Array;
  private stamp: Uint32Array;
  private shut: Uint32Array;
  private gen = 0;
  private at: Float64Array;
  private tx = 0; private tz = 0;
  readonly heap = new Queue();
  readonly came: { get(n: number): Edge | undefined };
  readonly done: { has(n: number): boolean; add(n: number): void };
  readonly h = (n: number) => {
    if (this.stamp[n] === this.gen) return this.guess[n];
    this.stamp[n] = this.gen;
    return (this.guess[n] = Math.hypot(this.at[n * 2] - this.tx, this.at[n * 2 + 1] - this.tz) * 0.8);
  };
  private touched: Int32Array;
  private count = 0;

  constructor(nodes: GNode[], edges: Edge[]) {
    const n = nodes.length;
    this.g = new Float64Array(n).fill(Infinity);
    this.prev = new Int32Array(n).fill(-1);
    this.guess = new Float64Array(n);
    this.stamp = new Uint32Array(n);
    this.shut = new Uint32Array(n);
    this.touched = new Int32Array(n);
    this.at = new Float64Array(n * 2);
    for (let i = 0; i < n; i++) { this.at[i * 2] = nodes[i].x; this.at[i * 2 + 1] = nodes[i].z; }
    this.came = { get: (i) => { const e = this.prev[i]; return e < 0 ? undefined : edges[e]; } };
    this.done = { has: (i) => this.shut[i] === this.gen, add: (i) => { this.shut[i] = this.gen; } };
  }

  begin(tx: number, tz: number) {
    const { g, prev, touched } = this;
    for (let i = 0; i < this.count; i++) { g[touched[i]] = Infinity; prev[touched[i]] = -1; }
    this.count = 0;
    if (++this.gen > 4e9) { this.stamp.fill(0); this.shut.fill(0); this.gen = 1; }
    this.heap.size = 0;
    this.tx = tx; this.tz = tz;
    return this;
  }

  reach(n: number, c: number, via: number) {
    if (this.g[n] === Infinity) this.touched[this.count++] = n;
    this.g[n] = c; this.prev[n] = via;
    this.heap.push(n, c + this.h(n));
  }
}
