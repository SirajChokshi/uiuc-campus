import type { XZ } from '../../../core/data.ts';
import type { RoadGraph } from '../graph.ts';
import { chunks, finish, type Steps } from './slices.ts';

export interface Snap { seg: number; t: number; x: number; z: number; off: number }

const CELL = 64;

export class Reach {
  readonly net: Net;
  readonly C: Float64Array; readonly L: Float64Array; readonly P: Int32Array;
  readonly seen: Int32Array;
  readonly side: Int8Array;
  count = 0;
  from: Snap = { seg: 0, t: 0, x: 0, z: 0, off: 0 };
  back = false;
  limit = 0;
  constructor(net: Net) {
    this.net = net;
    this.C = new Float64Array(net.n).fill(Infinity); this.L = new Float64Array(net.n); this.P = new Int32Array(net.n).fill(-1); this.seen = new Int32Array(net.n); this.side = new Int8Array(net.n);
  }
  clear() { for (let k = 0; k < this.count; k++) this.C[this.seen[k]] = Infinity; this.count = 0; }

  via(s: Snap): number {
    const N = this.net, f = this.from, g = s.seg, a = N.sa[g], b = N.sb[g], len = N.slen[g], w = N.sw[g];
    let best = -2, low = Infinity;
    if (g === f.seg) {
      const d = this.back ? f.t - s.t : s.t - f.t;
      if (d >= 0 || N.stwo[g]) { low = Math.abs(d) * w; best = -1; }
    }
    const ca = this.C[a], cb = this.C[b];
    if (ca < Infinity && (!this.back || N.stwo[g])) { const c = ca + s.t * w; if (c < low) { low = c; best = a; } }
    if (cb < Infinity && (this.back || N.stwo[g])) { const c = cb + (len - s.t) * w; if (c < low) { low = c; best = b; } }
    return best;
  }

  len(s: Snap): number {
    const v = this.via(s);
    if (v === -2) return Infinity;
    if (v === -1) return Math.abs(s.t - this.from.t);
    return this.L[v] + (v === this.net.sa[s.seg] ? s.t : this.net.slen[s.seg] - s.t);
  }

  heading(s: Snap): number {
    const v = this.via(s);
    if (v === -1) { const d = this.back ? this.from.t - s.t : s.t - this.from.t; return d >= 0 ? 1 : -1; }
    if (v < 0) return 1;
    const atA = v === this.net.sa[s.seg];
    return atA !== this.back ? 1 : -1;
  }

  leaving(s: Snap): number {
    const v = this.via(s);
    if (v === -1) return s.t >= this.from.t ? 1 : -1;
    return v < 0 ? 1 : this.side[v];
  }

  points(s: Snap): XZ[] {
    const N = this.net, f = this.from, v = this.via(s);
    if (v === -2) return [];
    const out: XZ[] = [[s.x, s.z]];
    for (let i = v; i >= 0; i = this.P[i]) out.push([N.x[i], N.z[i]]);
    out.push([f.x, f.z]);
    return this.back ? out : out.reverse();
  }
}

export class Net {
  n = 0;
  x!: Float64Array; z!: Float64Array;
  first!: Int32Array; to!: Int32Array; eseg!: Int32Array;
  rfirst!: Int32Array; rfrom!: Int32Array; rseg!: Int32Array;
  m = 0;
  sa!: Int32Array; sb!: Int32Array; slen!: Float64Array; sw!: Float64Array;
  stwo!: Uint8Array;
    sminor!: Uint8Array;
  schain!: Int32Array; soff!: Float64Array; sflip!: Uint8Array;
  readonly chainLen: number[] = [];
  readonly chainSegs: number[][] = [];
  readonly chainEnds: number[] = [];
  total = 0;
  private gi = 0; private gj = 0; private gw = 0; private gh = 0; private gstart!: Int32Array; private gitems!: Int32Array;
  private hc = new Float64Array(1024); private hn = new Int32Array(1024); private hs = 0;
  private stamp!: Int32Array; private gen = 0;
  private cbest?: Float64Array; private cseg: Int32Array = new Int32Array(0);

  constructor(g: RoadGraph, later = false) { if (!later) finish(this.build(g)); }

  *build(g: RoadGraph): Steps<Net> {
    const nodes = g.empty ? [] : g.nodes, root = g.empty ? -1 : g.nearest([0, 0]), comp = root >= 0 ? nodes[root].comp : -1;
    const M = nodes.length;
    yield;
    const raw = { t: new Int32Array(M * 3 + 8), w: new Float64Array(M * 3 + 8), n: 0, start: new Int32Array(M + 1) };
    yield* chunks(M, 200, (i0, i1) => {
      for (let i = i0; i < i1; i++) {
        raw.start[i] = raw.n;
        const nd = nodes[i];
        if (nd.comp !== comp) continue;
        const edges = nd.edges;
        for (let k = 0; k < edges.length; k++) {
          const e = edges[k];
          if (!(e.len > 0) || e.to === i) continue;
          if (raw.n === raw.t.length) { const t2 = new Int32Array(raw.n * 2), w2 = new Float64Array(raw.n * 2); t2.set(raw.t); w2.set(raw.w); raw.t = t2; raw.w = w2; }
          raw.t[raw.n] = e.to; raw.w[raw.n++] = e.cost / e.len;
        }
      }
    });
    const rstart = raw.start, rt = raw.t, rw = raw.w, R = (rstart[M] = raw.n);
    const core = yield* largestCore(M, rstart, rt);
    yield;
    const id = new Int32Array(M).fill(-1);
    let n = 0;
    const number = () => { for (let i = 0; i < M; i++) if (core[i]) id[i] = n++; };
    number();
    this.n = n;
    const X = (this.x = new Float64Array(n)), Z = (this.z = new Float64Array(n));
    const SA = new Int32Array(R), SB = new Int32Array(R), SW = new Float64Array(R), TW = new Uint8Array(R);
    let m = 0;
    const has = (i: number, j: number, upto: number) => { for (let e = rstart[i]; e < upto; e++) if (rt[e] === j) return true; return false; };
    yield* chunks(M, 1000, (i0, i1) => {
      for (let i = i0; i < i1; i++) {
        const a = id[i];
        if (a < 0) continue;
        const at = nodes[i].at; X[a] = at[0]; Z[a] = at[1];
        for (let e = rstart[i]; e < rstart[i + 1]; e++) {
          const j = rt[e], b = id[j];
          if (b < 0 || has(i, j, e)) continue;
          const both = has(j, i, rstart[j + 1]);
          if (both && j < i) continue;
          SA[m] = a; SB[m] = b; SW[m] = rw[e]; TW[m++] = both ? 1 : 0;
        }
      }
    });
    this.m = m;
    const sa = (this.sa = SA.slice(0, m)), sb = (this.sb = SB.slice(0, m)), sw = (this.sw = SW.slice(0, m)), two = (this.stwo = TW.slice(0, m));
    const slen = (this.slen = new Float64Array(m)), sminor = (this.sminor = new Uint8Array(m));
    this.stamp = new Int32Array(m);
    let total = 0, E = 0;
    const first = (this.first = new Int32Array(n + 1)), rfirst = (this.rfirst = new Int32Array(n + 1));
    const deg = new Int32Array(n + 1), major = new Int32Array(n);
    yield* chunks(m, 1500, (s0, s1) => {
      for (let s = s0; s < s1; s++) {
        const a = sa[s], b = sb[s];
        slen[s] = Math.hypot(X[a] - X[b], Z[a] - Z[b]); total += slen[s];
        sminor[s] = sw[s] > 1.9 ? 1 : 0;
        first[a + 1]++; rfirst[b + 1]++; E++;
        if (two[s]) { first[b + 1]++; rfirst[a + 1]++; E++; }
        deg[a + 1]++; deg[b + 1]++;
        if (!sminor[s]) { major[a]++; major[b]++; }
      }
    });
    this.total = total;
    const to = (this.to = new Int32Array(E)), eseg = (this.eseg = new Int32Array(E)), rfrom = (this.rfrom = new Int32Array(E)), rseg = (this.rseg = new Int32Array(E));
    const adj = new Int32Array(m * 2);
    const prefix = () => { for (let i = 0; i < n; i++) { first[i + 1] += first[i]; rfirst[i + 1] += rfirst[i]; deg[i + 1] += deg[i]; } };
    prefix();
    const f1 = first.slice(0, n), f2 = rfirst.slice(0, n), f3 = deg.slice(0, n);
    yield* chunks(m, 3000, (s0, s1) => {
      for (let s = s0; s < s1; s++) {
        const a = sa[s], b = sb[s];
        let k = f1[a]++; to[k] = b; eseg[k] = s; k = f2[b]++; rfrom[k] = a; rseg[k] = s;
        if (two[s]) { k = f1[b]++; to[k] = a; eseg[k] = s; k = f2[a]++; rfrom[k] = b; rseg[k] = s; }
        adj[f3[a]++] = s; adj[f3[b]++] = s;
      }
    });
    const schain = (this.schain = new Int32Array(m).fill(-1)), soff = (this.soff = new Float64Array(m)), sflip = (this.sflip = new Uint8Array(m));
    yield;
    const ways = (i: number, minor: number) => (minor ? deg[i + 1] - deg[i] : major[i]);
    const walk = (start: number, s0: number) => {
      const c = this.chainLen.length, segs: number[] = [], minor = sminor[s0];
      let i = start, s = s0, off = 0;
      for (;;) {
        const flip = sa[s] !== i;
        schain[s] = c; soff[s] = off; sflip[s] = flip ? 1 : 0; segs.push(s);
        off += slen[s];
        i = flip ? sa[s] : sb[s];
        if (ways(i, minor) !== 2) break;
        let next = -1;
        for (let k = deg[i]; k < deg[i + 1]; k++) if (adj[k] !== s && (minor || !sminor[adj[k]])) next = adj[k];
        if (next < 0 || schain[next] >= 0) break;
        s = next;
      }
      this.chainLen.push(off); this.chainSegs.push(segs);
      this.chainEnds.push(ways(start, minor) >= 3 ? 1 : 0, ways(i, minor) >= 3 ? 1 : 0);
    };
    yield* chunks(n, 600, (i0, i1) => {
      for (let i = i0; i < i1; i++) for (let k = deg[i]; k < deg[i + 1]; k++) { const s = adj[k]; if (schain[s] < 0 && ways(i, sminor[s]) !== 2) walk(i, s); }
    });
    const loops = () => { for (let s = 0; s < m; s++) if (schain[s] < 0) walk(sa[s], s); };
    loops();

    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    const extent = () => { for (let i = 0; i < n; i++) { const x = X[i], z = Z[i]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; } };
    extent();
    if (!n) x0 = z0 = x1 = z1 = 0;
    const gi = (this.gi = Math.floor(x0 / CELL)), gj = (this.gj = Math.floor(z0 / CELL));
    const gw = (this.gw = Math.floor(x1 / CELL) - gi + 1), gh = (this.gh = Math.floor(z1 / CELL) - gj + 1);
    const box = new Int32Array(m * 4), start = (this.gstart = new Int32Array(gw * gh + 1));
    yield* chunks(m, 2000, (s0, s1) => {
      for (let s = s0; s < s1; s++) {
        const ax = X[sa[s]], az = Z[sa[s]], bx = X[sb[s]], bz = Z[sb[s]];
        const i0 = (box[s * 4] = Math.floor(Math.min(ax, bx) / CELL) - gi), i1 = (box[s * 4 + 1] = Math.floor(Math.max(ax, bx) / CELL) - gi);
        const j0 = (box[s * 4 + 2] = Math.floor(Math.min(az, bz) / CELL) - gj), j1 = (box[s * 4 + 3] = Math.floor(Math.max(az, bz) / CELL) - gj);
        for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) start[i * gh + j + 1]++;
      }
    });
    const sum = () => { for (let c = 0; c < gw * gh; c++) start[c + 1] += start[c]; };
    sum();
    const items = (this.gitems = new Int32Array(start[gw * gh])), gf = start.slice(0, gw * gh);
    yield* chunks(m, 3000, (s0, s1) => {
      for (let s = s0; s < s1; s++) for (let i = box[s * 4]; i <= box[s * 4 + 1]; i++) for (let j = box[s * 4 + 2]; j <= box[s * 4 + 3]; j++) items[gf[i * gh + j]++] = s;
    });
    return this;
  }

  get empty() { return this.m === 0; }

  dir(s: number): XZ { const a = this.sa[s], b = this.sb[s], l = this.slen[s] || 1; return [(this.x[b] - this.x[a]) / l, (this.z[b] - this.z[a]) / l]; }
  at(s: number, t: number, off = 0): Snap {
    const a = this.sa[s], b = this.sb[s], k = this.slen[s] ? t / this.slen[s] : 0;
    return { seg: s, t, x: this.x[a] + (this.x[b] - this.x[a]) * k, z: this.z[a] + (this.z[b] - this.z[a]) * k, off };
  }
  project(s: number, x: number, z: number): Snap {
    const a = this.sa[s], b = this.sb[s], ax = this.x[a], az = this.z[a], dx = this.x[b] - ax, dz = this.z[b] - az, l = this.slen[s] || 1e-9;
    const t = Math.min(l, Math.max(0, ((x - ax) * dx + (z - az) * dz) / l)), px = ax + (dx * t) / l, pz = az + (dz * t) / l;
    return { seg: s, t, x: px, z: pz, off: Math.hypot(px - x, pz - z) };
  }
  along(p: Snap) { return this.soff[p.seg] + (this.sflip[p.seg] ? this.slen[p.seg] - p.t : p.t); }
  onChain(c: number, d: number): Snap {
    const segs = this.chainSegs[c];
    d = Math.min(this.chainLen[c], Math.max(0, d));
    let lo = 0, hi = segs.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (this.soff[segs[mid]] <= d) lo = mid; else hi = mid - 1; }
    const s = segs[lo], o = Math.min(this.slen[s], Math.max(0, d - this.soff[s]));
    return this.at(s, this.sflip[s] ? this.slen[s] - o : o);
  }

  private each(x: number, z: number, r: number, fn: (s: number) => void) {
    const gen = ++this.gen;
    const i0 = Math.max(0, Math.floor((x - r) / CELL) - this.gi), i1 = Math.min(this.gw - 1, Math.floor((x + r) / CELL) - this.gi);
    const j0 = Math.max(0, Math.floor((z - r) / CELL) - this.gj), j1 = Math.min(this.gh - 1, Math.floor((z + r) / CELL) - this.gj);
    for (let i = i0; i <= i1; i++) for (let k = this.gstart[i * this.gh + j0], end = j0 <= j1 ? this.gstart[i * this.gh + j1 + 1] : k; k < end; k++) {
      const s = this.gitems[k];
      if (this.stamp[s] !== gen) { this.stamp[s] = gen; fn(s); }
    }
  }
  private gap(s: number, x: number, z: number) {
    const a = this.sa[s], b = this.sb[s], ax = this.x[a], az = this.z[a], dx = this.x[b] - ax, dz = this.z[b] - az, l2 = this.slen[s] * this.slen[s] || 1e-9;
    let t = ((x - ax) * dx + (z - az) * dz) / l2; t = t < 0 ? 0 : t > 1 ? 1 : t;
    const ex = ax + dx * t - x, ez = az + dz * t - z;
    return Math.sqrt(ex * ex + ez * ez);
  }

  snap(p: XZ, r = Infinity, streets = false): Snap | null {
    if (!this.m) return null;
    const x = p[0], z = p[1];
    let best = -1, low = Infinity;
    const look = (s: number) => { if (streets && this.sminor[s]) return; const d = this.gap(s, x, z); if (d < low) { low = d; best = s; } };
    for (const q of [24, 80, 240, 700]) {
      const rr = Math.min(q, r);
      this.each(x, z, rr, look);
      if (low <= rr) return this.project(best, x, z);
      if (rr >= r) return null;
    }
    for (let s = 0; s < this.m; s++) look(s);
    return best >= 0 && low <= r ? this.project(best, x, z) : null;
  }

  near(p: XZ, r: number, streets = true): Snap[] {
    const C = this.chainLen.length;
    if (!this.cbest) { this.cbest = new Float64Array(C).fill(Infinity); this.cseg = new Int32Array(C); }
    const best = this.cbest, seg = this.cseg, hit: number[] = [];
    this.each(p[0], p[1], r, (s) => {
      if (streets && this.sminor[s]) return;
      const d = this.gap(s, p[0], p[1]);
      if (d > r) return;
      const c = this.schain[s];
      if (best[c] === Infinity) hit.push(c);
      if (d < best[c]) { best[c] = d; seg[c] = s; }
    });
    hit.sort((m, n) => best[m] - best[n]);
    return hit.map((c) => { best[c] = Infinity; return this.project(seg[c], p[0], p[1]); });
  }

  private push(c: number, v: number) {
    if (this.hs === this.hc.length) { const a = new Float64Array(this.hs * 2), b = new Int32Array(this.hs * 2); a.set(this.hc); b.set(this.hn); this.hc = a; this.hn = b; }
    const hc = this.hc, hn = this.hn;
    let i = this.hs++;
    while (i > 0) { const p = (i - 1) >> 1; if (hc[p] <= c) break; hc[i] = hc[p]; hn[i] = hn[p]; i = p; }
    hc[i] = c; hn[i] = v;
  }
  private pop() {
    const hc = this.hc, hn = this.hn, top = hn[0], n = --this.hs;
    if (n) {
      const c = hc[n], v = hn[n];
      let i = 0;
      for (;;) {
        let k = i * 2 + 1;
        if (k >= n) break;
        if (k + 1 < n && hc[k + 1] < hc[k]) k++;
        if (hc[k] >= c) break;
        hc[i] = hc[k]; hn[i] = hn[k]; i = k;
      }
      hc[i] = c; hn[i] = v;
    }
    return top;
  }

  reach(R: Reach, s: Snap, limit: number, back = false, goal?: Snap) {
    R.clear(); R.from = s; R.back = back; R.limit = limit; this.hs = 0;
    const g = s.seg, w = this.sw[g], len = this.slen[g];
    const seed = (i: number, l: number) => { if (R.C[i] === Infinity) R.seen[R.count++] = i; if (l * w < R.C[i]) { R.C[i] = l * w; R.L[i] = l; R.P[i] = -1; R.side[i] = i === this.sb[g] ? 1 : -1; this.push(l * w, i); } };
    if (back) { seed(this.sa[g], s.t); if (this.stwo[g]) seed(this.sb[g], len - s.t); }
    else { seed(this.sb[g], len - s.t); if (this.stwo[g]) seed(this.sa[g], s.t); }
    const first = back ? this.rfirst : this.first, to = back ? this.rfrom : this.to, es = back ? this.rseg : this.eseg;
    const C = R.C, L = R.L, P = R.P, side = R.side;
    let ga = -1, gb = -1, stop = Infinity;
    if (goal) {
      ga = this.sa[goal.seg]; gb = this.sb[goal.seg];
      if (goal.seg === g && (goal.t >= s.t || this.stwo[g])) stop = Math.abs(goal.t - s.t) * w;
    }
    while (this.hs) {
      const c = this.hc[0];
      if (c > stop) break;
      const i = this.pop();
      if (c > C[i]) continue;
      if (goal) {
        if (i === ga) stop = Math.min(stop, c + goal.t * this.sw[goal.seg]);
        else if (i === gb && this.stwo[goal.seg]) stop = Math.min(stop, c + (this.slen[goal.seg] - goal.t) * this.sw[goal.seg]);
      }
      const l0 = L[i];
      for (let e = first[i], end = first[i + 1]; e < end; e++) {
        const q = es[e], l = this.slen[q], nl = l0 + l;
        if (nl > limit) continue;
        const t = to[e], nc = c + l * this.sw[q];
        if (nc >= C[t]) continue;
        if (C[t] === Infinity) R.seen[R.count++] = t;
        C[t] = nc; L[t] = nl; P[t] = i; side[t] = side[i];
        this.push(nc, t);
      }
    }
    return R;
  }
}

function* largestCore(n: number, F: Int32Array, T: Int32Array): Steps<Uint8Array> {
  const out = new Uint8Array(n);
  if (!n) return out;
  const E = F[n], G = new Int32Array(n + 1), U = new Int32Array(E);
  const count = () => {
    for (let e = 0; e < E; e++) G[T[e] + 1]++;
    for (let i = 0; i < n; i++) G[i + 1] += G[i];
  };
  count();
  yield;
  const fill = G.slice(0, n);
  yield* chunks(n, 5000, (i0, i1) => { for (let i = i0; i < i1; i++) for (let e = F[i]; e < F[i + 1]; e++) U[fill[T[e]]++] = i; });
  const seen = new Uint8Array(n), order = new Int32Array(n), stack = new Int32Array(n), it = new Int32Array(n);
  let k = 0, r = 0, sp = 0;
  const dive = () => {
    for (let left = 1500; left > 0;) {
      if (!sp) {
        while (r < n && (seen[r] || F[r] === F[r + 1])) r++;
        if (r === n) return true;
        stack[sp++] = r; seen[r] = 1; it[r] = F[r];
      }
      const i = stack[sp - 1];
      if (it[i] < F[i + 1]) { const t = T[it[i]++]; if (!seen[t]) { seen[t] = 1; it[t] = F[t]; stack[sp++] = t; } }
      else { order[k++] = i; sp--; left--; }
    }
    return false;
  };
  while (!dive()) yield;
  yield;
  const comp = new Int32Array(n).fill(-1);
  let best = -1, size = 0, done = 0, q = k - 1, root = -1, c = 0;
  const flood = () => {
    for (let left = 1500; left > 0; left--) {
      if (!sp) {
        if (root >= 0) { if (c > size) { size = c; best = root; } root = -1; }
        if (size >= k - done) return true;
        while (q >= 0 && comp[order[q]] >= 0) q--;
        if (q < 0) return true;
        root = order[q]; c = 0; stack[sp++] = root; comp[root] = root;
      }
      const i = stack[--sp]; c++; done++;
      for (let e = G[i]; e < G[i + 1]; e++) { const u = U[e]; if (comp[u] < 0) { comp[u] = root; stack[sp++] = u; } }
    }
    return false;
  };
  while (!flood()) yield;
  const mark = () => { for (let i = 0; i < n; i++) if (comp[i] === best && best >= 0) out[i] = 1; };
  mark();
  return out;
}
