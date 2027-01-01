import type { Polygon, XZ } from '../../../core/data.ts';
import { clamp, maxRect, overlaps, rArea, rd, rectOf, rw, type Rect } from '../geom.ts';
import type { Program } from './apartments-program.ts';

export interface Way { at: XZ; n: XZ; w: number; depth: number }
export interface Face { at: XZ; n: XZ; w: number; glass: boolean }
export interface Outline { poly: Polygon; ways: Way[];   keep: [number, number, number][]; faces: Face[];   entry: XZ;   lit?: number }

export type Use = 'bedroom' | 'bathroom';
export interface Doorway { at: XZ; n: XZ; along: XZ; w: number }
export interface Cell { use: Use; rect: Rect; host: number; door: Doorway }
export interface Seam { a: XZ; b: XZ; left: number; right: number }
export interface Carving {
  rooms: Cell[];
  rects: Rect[];
  seams: Seam[];
  cutX: number[]; cutZ: number[];
  owner: (x: number, z: number) => number;
}

const STEP = 0.25, NONE = 127;
const WAY = 5;
const GAP = 6;
const DI = [0, 1, 0, -1], DJ = [-1, 0, 1, 0];

type Box = [number, number, number, number];
const sideOf = (n: XZ) => (Math.abs(n[1]) > 0.5 ? (n[1] > 0 ? 0 : 2) : n[0] < 0 ? 1 : 3);
function find(A: Float64Array, v: number) {
  let lo = 0, hi = A.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (A[m] <= v) lo = m; else hi = m; }
  return lo;
}
const lineAt = (A: Float64Array, v: number) => { const i = find(A, v + 1e-6); return v > A[i] + 1e-6 ? i + 1 : i; };
function lines(vals: number[]): Float64Array {
  const v = [...new Set(vals)].sort((a, b) => a - b), out = [v[0]];
  for (let k = 1; k < v.length; k++) {
    const a = v[k - 1], b = v[k], n = Math.max(1, Math.round((b - a) / STEP));
    for (let i = 1; i < n; i++) out.push(a + ((b - a) * i) / n);
    out.push(b);
  }
  return Float64Array.from(out);
}

interface Placed { use: Use; b: Box; host: number; door: Doorway; land: Box }
interface State { lab: Int8Array; lock: Uint8Array; rooms: Placed[]; roots: number[]; left: number }
interface Cand { b: Box; sc: number; host: number }
interface Limits { minLeft: number; minSide: number; minBody: number }
interface Way2 { door: Doorway; land: Box }

export class Solver {
  X: Float64Array; Z: Float64Array; W: number; H: number;
    lab: Int8Array;
  lock: Uint8Array; open: Uint8Array;
    out: Uint8Array; glass: Uint8Array;
    tOut: Int32Array; tRoom: Int32Array; tLock: Int32Array;
  area: Float64Array;
  rooms: Placed[] = []; roots: number[] = [];
  total = 0; left = 0; glazed = 0; glassLeft = 0;
  lit = 0;
  q: Int32Array; core: Uint8Array;
  entry: XZ;
    bx: number[]; bz: number[];
    usable = 0;
  private hist: Int32Array;
  private opened = new Uint8Array(0);

  static of(o: Outline): Solver | null {
    const ring = o.poly[0];
    if (o.poly.length > 1 || ring.length > 48 || Math.max(rw(rectOf(ring)), rd(rectOf(ring))) > 60) return null;
    for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length]; if (Math.abs(a[0] - b[0]) > 1e-3 && Math.abs(a[1] - b[1]) > 1e-3) return null; }
    const s = new Solver(o);
    return s.ready(o) ? s : null;
  }

  constructor(o: Outline) {
    const ring = o.poly[0];
    this.X = lines(ring.map((q) => q[0])); this.Z = lines(ring.map((q) => q[1]));
    this.bx = [...new Set(ring.map((q) => lineAt(this.X, q[0])))]; this.bz = [...new Set(ring.map((q) => lineAt(this.Z, q[1])))];
    const W = (this.W = this.X.length - 1), H = (this.H = this.Z.length - 1), n = W * H, S = (W + 1) * (H + 1);
    this.lab = new Int8Array(n).fill(-1); this.lock = new Uint8Array(n); this.open = new Uint8Array(n);
    this.out = new Uint8Array(n); this.glass = new Uint8Array(n);
    this.tOut = new Int32Array(S); this.tRoom = new Int32Array(S); this.tLock = new Int32Array(S);
    this.area = new Float64Array(S);
    this.q = new Int32Array(n); this.core = new Uint8Array(n);
    this.hist = new Int32Array(W + 2);
    this.entry = o.entry; this.lit = o.lit ?? 0;
    for (let j = 0; j < H; j++) {
      const z = this.cz(j), xs: number[] = [];
      for (let i = 0; i < ring.length; i++) { const a = ring[i], b = ring[(i + 1) % ring.length]; if ((a[1] > z) !== (b[1] > z)) xs.push(a[0]); }
      xs.sort((p, q) => p - q);
      let c = 0, ar = 0;
      for (let k = 0; k + 1 < xs.length; k += 2) for (let i = lineAt(this.X, xs[k]), e = lineAt(this.X, xs[k + 1]); i < e; i++) this.lab[j * W + i] = 0;
      for (let i = 0; i < W; i++) {
        const s = (j + 1) * (W + 1) + i + 1, inside = this.lab[j * W + i] === 0;
        if (inside) ar += (this.X[i + 1] - this.X[i]) * (this.Z[j + 1] - this.Z[j]); else c++;
        this.tOut[s] = this.tOut[s - W - 1] + c; this.area[s] = this.area[s - W - 1] + ar;
      }
    }
    this.total = this.left = this.area[S - 1];
  }

  L(i: number, j: number) { return i < 0 || j < 0 || i >= this.W || j >= this.H ? -1 : this.lab[j * this.W + i]; }
  cx(i: number) { return (this.X[i] + this.X[i + 1]) / 2; }
  cz(j: number) { return (this.Z[j] + this.Z[j + 1]) / 2; }
  bw(b: Box) { return this.X[b[2]] - this.X[b[0]]; }
  bd(b: Box) { return this.Z[b[3]] - this.Z[b[1]]; }
  rect(b: Box): Rect { return { x0: this.X[b[0]], z0: this.Z[b[1]], x1: this.X[b[2]], z1: this.Z[b[3]] }; }
  inb(b: Box) { return b[0] >= 0 && b[1] >= 0 && b[2] <= this.W && b[3] <= this.H && b[2] > b[0] && b[3] > b[1]; }
  cnt(t: Int32Array | Float64Array, b: Box) { const S = this.W + 1; return t[b[3] * S + b[2]] - t[b[1] * S + b[2]] - t[b[3] * S + b[0]] + t[b[1] * S + b[0]]; }
  boxOf(x0: number, z0: number, x1: number, z1: number): Box {
    if (x1 <= this.X[0] || z1 <= this.Z[0] || x0 >= this.X[this.W] || z0 >= this.Z[this.H]) return [0, 0, 0, 0];
    return [find(this.X, x0 + 0.03), find(this.Z, z0 + 0.03), find(this.X, Math.max(x0, x1 - 0.03)) + 1, find(this.Z, Math.max(z0, z1 - 0.03)) + 1];
  }
  each(b: Box, f: (k: number, i: number, j: number) => void) { for (let j = b[1]; j < b[3]; j++) for (let i = b[0]; i < b[2]; i++) f(j * this.W + i, i, j); }

  ready(o: Outline) {
    const { W } = this;
    for (const f of o.faces) {
      const d = sideOf(f.n), bit = 1 << d, alongX = d % 2 === 0, steps = Math.max(1, Math.ceil(f.w / (STEP / 2)));
      for (let s = 0; s < steps; s++) {
        const t = ((s + 0.5) / steps - 0.5) * f.w, x = f.at[0] + (alongX ? t : 0) + f.n[0] * 0.1, z = f.at[1] + (alongX ? 0 : t) + f.n[1] * 0.1;
        const i = find(this.X, x), j = find(this.Z, z);
        for (const m of [0, 1, -1, 2]) {
          const ii = i + DI[d] * m, jj = j + DJ[d] * m;
          if (this.L(ii, jj) !== 0 || this.L(ii + DI[d], jj + DJ[d]) !== -1) continue;
          const k = jj * W + ii;
          this.out[k] |= bit;
          if (f.glass && !this.glass[k]) this.glazed += STEP;
          if (f.glass) this.glass[k] |= bit;
          break;
        }
      }
    }
    const lands = o.ways.map((w) => {
      const hw = w.w / 2 + 0.1, p = rectOf([[w.at[0] + w.n[1] * hw, w.at[1] - w.n[0] * hw], [w.at[0] - w.n[1] * hw + w.n[0] * w.depth, w.at[1] + w.n[0] * hw + w.n[1] * w.depth]]);
      return this.boxOf(p.x0, p.z0, p.x1, p.z1);
    });
    for (const [x, z, r] of o.keep) lands.push(this.boxOf(x - r, z - r, x + r, z + r));
    for (const b of lands) this.each(b, (k) => { if (this.lab[k] === 0) this.lock[k] = 1; });
    this.index();
    if (!lands.length) return false;
    this.cores();
    let best = -1, most = 0;
    for (let k = 0; k < this.core.length; k++) if (this.core[k] === 1) { const n = this.flood(k); if (n > most) { most = n; best = k; } }
    if (best < 0) return false;
    this.cores(); this.stray = this.free1() - this.flood(best);
    for (const b of lands) {
      let hit = this.coreNear(b, 2);
      if (hit < 0) hit = this.lead(b);
      if (hit < 0) { let any = false; this.each(b, (k) => { if (this.lab[k] === 0) any = true; }); if (any) return false; continue; }
      this.hold(hit);
    }
    if (!this.roots.length) return false;
    this.index();
    this.usable = this.wide(8);
    if (this.usable < this.total - 1 && this.usable > 0) {
      let best = Infinity;
      for (let k = 0; k < this.opened.length; k++) {
        if (!this.opened[k]) continue;
        const x = this.cx(k % this.W), z = this.cz((k / this.W) | 0), d = Math.hypot(x - o.entry[0], z - o.entry[1]);
        if (d < best) { best = d; if (best > 1) this.entry = [x, z]; }
      }
      if (best <= 1.5) this.entry = o.entry;
    }
    return true;
  }

  wide(m: number) {
    const { W, H, q } = this, S = W + 1;
    q.fill(0);
    const opened = (this.opened = new Uint8Array(W * H));
    for (let j = 0; j + m <= H; j++) for (let i = 0; i + m <= W; i++) {
      if (this.tOut[(j + m) * S + i + m] - this.tOut[j * S + i + m] - this.tOut[(j + m) * S + i] + this.tOut[j * S + i]) continue;
      q[j * W + i] = 1;
    }
    for (let j = 0; j < H; j++) { let run = 0; for (let i = 0; i < W; i++) { if (q[j * W + i]) run = m; if (run > 0) { opened[j * W + i] = 1; run--; } } }
    let a = 0;
    for (let i = 0; i < W; i++) { let run = 0; for (let j = 0; j < H; j++) { if (opened[j * W + i]) run = m; if (run > 0) { a += (this.X[i + 1] - this.X[i]) * (this.Z[j + 1] - this.Z[j]); run--; } } }
    return a;
  }

  coreNear(b: Box, slack: number) {
    const mi = (b[0] + b[2]) / 2, mj = (b[1] + b[3]) / 2;
    let hit = -1, nd = Infinity;
    for (let j = Math.max(0, b[1] - WAY + 1 + (WAY - 1 - slack)); j <= Math.min(this.H - 1, b[3] - WAY - 1 + slack + 1); j++) for (let i = Math.max(0, b[0] - WAY + 1 + (WAY - 1 - slack)); i <= Math.min(this.W - 1, b[2] - WAY - 1 + slack + 1); i++) {
      const k = j * this.W + i;
      if (this.core[k] !== 2) continue;
      const d = (i + WAY / 2 - mi) ** 2 + (j + WAY / 2 - mj) ** 2;
      if (d < nd) { nd = d; hit = k; }
    }
    return hit;
  }
  hold(k: number) { const i = k % this.W, j = (k / this.W) | 0; this.each([i, j, i + WAY, j + WAY], (c) => (this.lock[c] = 1)); this.roots.push(k); }

  private lead(b: Box) {
    const W = this.W, prev = new Int32Array(this.lab.length).fill(-1), q = this.q;
    let n = 0;
    this.each(b, (k) => { if (this.lab[k] === 0) { prev[k] = k; q[n++] = k; } });
    for (let h = 0; h < n; h++) {
      const k = q[h], i = k % W, j = (k / W) | 0;
      const hit = this.coreAround(i, j);
      if (hit >= 0) { for (let m = k; ; m = prev[m]) { this.lock[m] = 1; if (prev[m] === m) break; } return hit; }
      for (let d = 0; d < 4; d++) {
        if (this.L(i + DI[d], j + DJ[d]) !== 0) continue;
        const m = k + DI[d] + DJ[d] * W;
        if (prev[m] < 0) { prev[m] = k; q[n++] = m; }
      }
    }
    return -1;
  }
  private coreAround(i: number, j: number) {
    for (let jj = Math.max(0, j - WAY + 1); jj <= j; jj++) for (let ii = Math.max(0, i - WAY + 1); ii <= i; ii++) if (this.core[jj * this.W + ii] === 2) return jj * this.W + ii;
    return -1;
  }

  index() {
    const { W, H } = this;
    let g = 0;
    for (let j = 0; j < H; j++) {
      let a = 0, l = 0;
      for (let i = 0; i < W; i++) {
        const k = j * W + i, s = (j + 1) * (W + 1) + i + 1, v = this.lab[k];
        this.open[k] = v === 0 ? 1 : 0;
        if (v > 0) a++; else if (v === 0) { if (this.lock[k]) l++; if (this.glass[k]) g += STEP; }
        this.tRoom[s] = this.tRoom[s - W - 1] + a; this.tLock[s] = this.tLock[s - W - 1] + l;
      }
    }
    this.glassLeft = g;
  }

  cores(cut?: Box, extra?: number[]) {
    const { W, H, open, core } = this;
    core.fill(0);
    if (extra) for (const k of extra) open[k] = 0;
    const run = this.hist.fill(0);
    for (let j = H - 1; j >= 0; j--) {
      let across = 0;
      for (let i = W - 1; i >= 0; i--) {
        const k = j * W + i, o = open[k] && !(cut && i >= cut[0] && i < cut[2] && j >= cut[1] && j < cut[3]);
        run[i] = o ? run[i] + 1 : 0;
        across = run[i] >= WAY ? across + 1 : 0;
        if (across >= WAY) core[k] = 1;
      }
    }
    if (extra) for (const k of extra) open[k] = 1;
  }
  flood(s: number) {
    const { W, core, q } = this, N = core.length;
    let n = 0; core[s] = 2; q[n++] = s;
    for (let h = 0; h < n; h++) {
      const k = q[h], i = k % W;
      if (i > 0 && core[k - 1] === 1) { core[k - 1] = 2; q[n++] = k - 1; }
      if (i < W - 1 && core[k + 1] === 1) { core[k + 1] = 2; q[n++] = k + 1; }
      if (k >= W && core[k - W] === 1) { core[k - W] = 2; q[n++] = k - W; }
      if (k + W < N && core[k + W] === 1) { core[k + W] = 2; q[n++] = k + W; }
    }
    return n;
  }
  stray = 0;
  free1() { let n = 0; for (let k = 0; k < this.core.length; k++) n += this.core[k] === 1 ? 1 : 0; return n; }
  joined() {
    if (this.core[this.roots[0]] !== 1) return false;
    this.flood(this.roots[0]);
    for (const r of this.roots) if (this.core[r] !== 2) return false;
    return true;
  }

  corners() {
    const { W, H } = this, res: [number, number, number, number][] = [];
    const f = (i: number, j: number) => i >= 0 && j >= 0 && i < W && j < H && this.open[j * W + i] === 1 && !this.lock[j * W + i];
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      if (!f(i, j)) continue;
      const n = !f(i, j - 1), s = !f(i, j + 1);
      if (!n && !s) continue;
      const w = !f(i - 1, j), e = !f(i + 1, j);
      if (n && w) res.push([i, j, 1, 1]);
      if (n && e) res.push([i + 1, j, -1, 1]);
      if (s && w) res.push([i, j + 1, 1, -1]);
      if (s && e) res.push([i + 1, j + 1, -1, -1]);
    }
    if (this.bx.length > 2 || this.bz.length > 2) {
      const seen = new Set(res.map((c) => c.join()));
      const push = (i: number, j: number, si: number, sj: number) => {
        const c: [number, number, number, number] = [i, j, si, sj];
        if (seen.has(c.join()) || res.length > 120) return;
        seen.add(c.join()); res.push(c);
      };
      for (const [i, j, si, sj] of res.slice()) {
        for (const x of this.bx) if ((i - x) * si > 0 && Math.abs(this.X[i] - this.X[x]) <= 1.01) push(x, j, si, sj);
        for (const z of this.bz) if ((j - z) * sj > 0 && Math.abs(this.Z[j] - this.Z[z]) <= 1.01) push(i, z, si, sj);
      }
    }
    return res;
  }

  ok(b: Box, bite: boolean) {
    if (!this.inb(b) || this.cnt(this.tRoom, b) || this.cnt(this.tLock, b)) return false;
    const o = this.cnt(this.tOut, b);
    if (!o) return true;
    return bite && o <= (b[2] - b[0]) * (b[3] - b[1]) * 0.14;
  }

  adj(b: Box, d: number, t: number, m: number) {
    return d === 0 ? [t, b[1] - m] : d === 2 ? [t, b[3] - 1 + m] : d === 3 ? [b[0] - m, t] : [b[2] - 1 + m, t];
  }
  beyond(b: Box, d: number, max = GAP) {
    const { W, H, open } = this, v = d & 1, lo = v ? b[1] : b[0], hi = v ? b[3] : b[2], st = DI[d] + DJ[d] * W;
    const edge = d === 0 ? b[1] : d === 2 ? H - b[3] : d === 3 ? b[0] : W - b[2];
    if (edge <= 0) return NONE;
    let least = NONE;
    for (let t = lo; t < hi; t++) {
      let k = d === 0 ? (b[1] - 1) * W + t : d === 2 ? b[3] * W + t : d === 3 ? t * W + b[0] - 1 : t * W + b[2];
      if (!open[k]) continue;
      let s = 0;
      while (s < edge && s < max && open[k]) { s++; k += st; }
      if (s < least) least = s;
    }
    return least;
  }

  recesses(b: Box): number[] | null {
    const res: number[] = [], W = this.W;
    for (let d = 0; d < 4; d++) {
      if (this.beyond(b, d) >= GAP) continue;
      const v = d & 1;
      for (let t = v ? b[1] : b[0]; t < (v ? b[3] : b[2]); t++) {
        const [i, j] = this.adj(b, d, t, 1);
        if (this.L(i, j) !== 0) continue;
        if (this.L(i - DI[d], j - DJ[d]) !== 0) continue;
        let s = 0;
        while (s < GAP && this.L(i + DI[d] * s, j + DJ[d] * s) === 0) s++;
        if (s >= GAP) continue;
        if (s > 4) return null;
        for (let m = 0; m < s; m++) { const k = (j + DJ[d] * m) * W + i + DI[d] * m; if (this.lock[k]) return null; res.push(k); }
      }
    }
    return res;
  }

  sides(b: Box) {
    const solid = [0, 0, 0, 0]; let outer = 0, glass = 0, bed = 0, run = 0;
    const { W, out, lab } = this;
    for (let d = 0; d < 4; d++) {
      const v = d & 1, A = v ? this.Z : this.X, bit = 1 << d, depth = v ? b[2] - b[0] : b[3] - b[1];
      let now = 0;
      for (let t = v ? b[1] : b[0]; t < (v ? b[3] : b[2]); t++) {
        let i = d === 3 ? b[0] : d === 1 ? b[2] - 1 : t, j = d === 0 ? b[1] : d === 2 ? b[3] - 1 : t;
        let m = 0;
        while (m < depth && lab[j * W + i] < 0) { i -= DI[d]; j -= DJ[d]; m++; }
        if (m === depth) { now = 0; continue; }
        const len = A[t + 1] - A[t], o = this.L(i + DI[d], j + DJ[d]);
        now = o < 0 && this.glass[j * W + i] & bit ? now + len : 0;
        run = Math.max(run, now);
        if (o === 0) continue;
        solid[d] += len;
        if (o < 0) { const k = j * W + i; if (out[k] & bit) outer += len; if (this.glass[k] & bit) glass += len; }
        else if (this.rooms[o - 1].use === 'bedroom') bed += len;
      }
    }
    return { solid, outer, glass, bed, run };
  }

  bodies(): Rect[] {
    const { W, H, open } = this, mx = new Uint8Array(W + 1), mz = new Uint8Array(H + 1);
    mx[0] = mx[W] = mz[0] = mz[H] = 1;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const k = j * W + i;
      if (i && open[k] !== open[k - 1]) mx[i] = 1;
      if (j && open[k] !== open[k - W]) mz[j] = 1;
    }
    const xs: number[] = [], zs: number[] = [];
    for (let i = 0; i <= W; i++) if (mx[i]) xs.push(i);
    for (let j = 0; j <= H; j++) if (mz[j]) zs.push(j);
    const n = xs.length - 1, m = zs.length - 1, out: Rect[] = [], o = (i: number, j: number) => open[zs[j] * W + xs[i]];
    for (let j0 = 0; j0 < m; j0++) for (let i0 = 0; i0 < n; i0++) {
      if (!o(i0, j0)) continue;
      let i1 = n;
      for (let j = j0; j < m && o(i0, j); j++) {
        let e = i0; while (e < i1 && o(e, j)) e++;
        i1 = e;
        let below = j + 1 < m; for (let i = i0; below && i < i1; i++) if (!o(i, j + 1)) below = false;
        if (below) continue;
        let above = j0 > 0; for (let i = i0; above && i < i1; i++) if (!o(i, j0 - 1)) above = false;
        if (above) continue;
        let left = i0 > 0; for (let q = j0; left && q <= j; q++) if (!o(i0 - 1, q)) left = false;
        if (!left) out.push({ x0: this.X[xs[i0]], z0: this.Z[zs[j0]], x1: this.X[xs[i1]], z1: this.Z[zs[j + 1]] });
      }
    }
    return out;
  }

  doorway(b: Box, host: number, use: Use): Way2 | null {
    const least = use === 'bedroom' ? 1.1 : 1.0, most = use === 'bedroom' ? 1.5 : 1.3, deep = host ? 1.2 : 1.3, hr = host ? this.rooms[host - 1] : null;
    let best: Way2 | null = null, bs = -Infinity;
    for (let d = 0; d < 4; d++) {
      const v = (d & 1) === 1, A = v ? this.Z : this.X, B = v ? this.X : this.Z, lo = v ? b[1] : b[0], hi = v ? b[3] : b[2];
      if (A[hi] - A[lo] < least + 0.3) continue;
      const edge = d === 0 ? b[1] : d === 2 ? b[3] : d === 3 ? b[0] : b[2], sg = d === 1 || d === 2 ? 1 : -1;
      let far = edge;
      while (Math.abs(B[far] - B[edge]) < deep - 0.1 && far + sg >= 0 && far + sg < B.length) far += sg;
      if (Math.abs(B[far] - B[edge]) < deep - 0.1) continue;
      const m = Math.abs(far - edge), cell = (t: number, s: number) => (v ? this.L(sg > 0 ? edge + s : edge - 1 - s, t) : this.L(t, sg > 0 ? edge + s : edge - 1 - s));
      const clear = (t: number) => { if (cell(t, -1) !== 0) return false; for (let s = 0; s < m; s++) if (cell(t, s) !== host) return false; return true; };
      for (let t = lo; t < hi; t++) {
        if (!clear(t)) continue;
        let u = t + 1; while (u < hi && clear(u)) u++;
        const a0 = A[t], a1 = A[u];
        t = u;
        if (a1 - a0 < least + 0.3) continue;
        const w = clamp(a1 - a0 - 0.45, least, most);
        for (const end of [0, 1]) {
          const gap = Math.min(0.2, (a1 - a0 - w) / 2), c = end ? a1 - gap - w / 2 : a0 + gap + w / 2, dir = end ? -1 : 1;
          const p0 = Math.min(edge, far), p1 = Math.max(edge, far), q0 = find(A, c - w / 2 + 0.03), q1 = find(A, c + w / 2 - 0.03) + 1;
          const land: Box = v ? [p0, q0, p1, q1] : [q0, p0, q1, p1];
          if (!host && this.coreNear(land, 2) < 0) continue;
          const at: XZ = v ? [B[edge], c] : [c, B[edge]];
          if (hr && Math.hypot(at[0] - hr.door.at[0], at[1] - hr.door.at[1]) < 1.8) continue;
          const goal = hr ? hr.door.at : this.entry, span = A[hi] - A[lo], across = v ? this.bw(b) : this.bd(b);
          const sc = -Math.hypot(at[0] - goal[0], at[1] - goal[1]) * 0.5 + (use === 'bathroom' ? (span > across ? 1.5 : 0) : (span >= across - 0.3 ? 0.5 : 0) + (a1 - a0 < 1.8 ? -1 : 0));
          if (sc > bs) { bs = sc; best = { door: { at, n: v ? [-sg, 0] : [0, -sg], along: v ? [0, dir] : [dir, 0], w }, land }; }
        }
      }
    }
    return best;
  }

  place(use: Use, b: Box, host: number, way: Way2, extra: number[], root: number) {
    this.rooms.push({ use, b, host, ...way });
    const id = this.rooms.length;
    let a = this.cnt(this.area, b);
    this.each(b, (k) => { if (this.lab[k] === 0) this.lab[k] = id; });
    for (const k of extra) if (this.lab[k] === 0) { this.lab[k] = id; a += STEP * STEP; }
    this.left -= a;
    if (!host) { const l = way.land; this.each([Math.max(0, l[0] - 1), Math.max(0, l[1] - 1), Math.min(this.W, l[2] + 1), Math.min(this.H, l[3] + 1)], (k) => { if (this.lab[k] === 0) this.lock[k] = 1; }); this.hold(root); }
    this.index();
  }
  save(): State { return { lab: this.lab.slice(), lock: this.lock.slice(), rooms: this.rooms.slice(), roots: this.roots.slice(), left: this.left }; }
  load(s: State) { this.lab.set(s.lab); this.lock.set(s.lock); this.rooms = s.rooms.slice(); this.roots = s.roots.slice(); this.left = s.left; this.index(); }
}

function span(A: Float64Array, from: number, sg: number, m: number) {
  const to = A[from] + sg * m;
  if (to < A[0] - 0.15 || to > A[A.length - 1] + 0.15) return -1;
  const i = find(A, to);
  return Math.abs(A[i + 1] - to) < Math.abs(A[i] - to) ? i + 1 : i;
}

function fit(S: Solver, c: [number, number, number, number], w: number, d: number, minW: number, minD: number, grow: number, bite: boolean): Box | null {
  const [i0, j0, si, sj] = c, from = [i0, j0], sg = [si, sj], A = [S.X, S.Z], want = [w, d], min = [minW, minD];
  const end = [span(S.X, i0, si, w), span(S.Z, j0, sj, d)];
  const cutShort = [end[0] < 0, end[1] < 0];
  if (cutShort[0] && cutShort[1]) return null;
  if (cutShort[0]) end[0] = si > 0 ? S.W : 0;
  if (cutShort[1]) end[1] = sj > 0 ? S.H : 0;
  const mk = (): Box => [Math.min(i0, end[0]), Math.min(j0, end[1]), Math.max(i0, end[0]), Math.max(j0, end[1])];
  const len = (ax: number, e = end[ax]) => (A[ax][e] - A[ax][from[ax]]) * sg[ax];
  const usable = (): boolean => len(0) >= minW - 0.03 && len(1) >= minD - 0.03 && S.ok(mk(), bite);
  if ((cutShort[0] && len(0) < minW - 0.03) || (cutShort[1] && len(1) < minD - 0.03)) return null;
  for (const o of S.rooms) for (const ax of [0, 1]) {
    const ob = o.b, perp = 1 - ax, b0 = mk();
    if (ob[perp] !== b0[perp + 2] && ob[perp + 2] !== b0[perp]) continue;
    for (const e of [ob[ax], ob[ax + 2]]) if (len(ax, e) >= min[ax] - 0.03 && Math.abs(len(ax, e) - len(ax)) <= (grow > 1 ? 0.8 : 0.6)) end[ax] = e;
  }
  for (const ax of [0, 1]) for (const e of ax ? S.bz : S.bx) if (len(ax, e) >= min[ax] - 0.03 && Math.abs(len(ax, e) - len(ax)) <= 0.5) { end[ax] = e; break; }
  if (!S.ok(mk(), bite)) {
    let fixed = false;
    for (const ax of [0, 1]) {
      const e = end[ax];
      while (len(ax) >= min[ax] - 0.03 && !S.ok(mk(), bite)) end[ax] -= sg[ax];
      if (usable()) { fixed = true; break; }
      end[ax] = e;
    }
    if (!fixed) return null;
  }
  for (let pass = 0; pass < 2; pass++) for (const ax of [0, 1]) {
    const dir = ax ? (sj > 0 ? 2 : 0) : si > 0 ? 1 : 3, g = S.beyond(mk(), dir);
    if (g >= GAP) continue;
    const e = end[ax], A0 = A[ax];
    end[ax] = clamp(e + sg[ax] * g, 0, A0.length - 1);
    if (len(ax) <= want[ax] + grow && S.ok(mk(), bite)) continue;
    end[ax] = e - sg[ax] * (GAP - g);
    if (len(ax) >= min[ax] - 0.03 && S.ok(mk(), bite)) continue;
    if (bite && g <= 4) { end[ax] = e; continue; }
    return null;
  }
  return usable() ? mk() : null;
}

function candidates(S: Solver, use: Use, sizes: [number, number][], lim: Limits, ensuite: boolean, bite: boolean, several: boolean): Cand[] {
  const bed = use === 'bedroom', minS = bed ? 2.7 : 1.75, minL = bed ? 2.95 : 2.35, lit = S.glazed > 0;
  const out: Cand[] = [], seen = new Set<number>();
  for (const c of S.corners()) for (const [s, l] of sizes) for (let turn = 0; turn < 2; turn++) {
    const b = turn ? fit(S, c, l, s, minL, minS, bed ? 1.3 : 0.6, bite) : fit(S, c, s, l, minS, minL, bed ? 1.3 : 0.6, bite);
    if (!b) continue;
    const key = b[0] + 256 * (b[1] + 256 * (b[2] + 256 * b[3]));
    if (seen.has(key)) continue;
    seen.add(key);
    const a = S.cnt(S.area, b), w = S.bw(b), d = S.bd(b);
    if (S.left - a < lim.minLeft || Math.max(w, d) / Math.min(w, d) > 1.9 || (bed ? a < 8.2 : a > 7.6)) continue;
    const sd = S.sides(b), per = 2 * (w + d), walls = sd.solid[0] + sd.solid[1] + sd.solid[2] + sd.solid[3];
    if (walls > per - 1.4 || (bed && S.lit > 0 && sd.run < S.lit)) continue;
    let full = 0, part = 0;
    for (let q = 0; q < 4; q++) { const L = q & 1 ? d : w; if (sd.solid[q] > L - 0.3) full++; else if (sd.solid[q] > 0.05) part++; }
    if (!full) continue;
    const far = Math.min(10, Math.hypot((S.X[b[0]] + S.X[b[2]]) / 2 - S.entry[0], (S.Z[b[1]] + S.Z[b[3]]) / 2 - S.entry[1]));
    let sc = (walls / per) * 8 + (full >= 2 ? 3 : 0) - part * 3 - Math.abs(a - s * l) * 0.6 - (w * d - a) * 2, host = 0;
    if (S.rooms.some((o) => flush(o.b, b, sd.solid))) sc += 4;
    if (bed) {
      if (lit) { sc += sd.glass >= 0.75 ? 14 + (several && sd.glass > 3 ? -4 : 0) : sd.glass * 10; if (S.glassLeft - sd.glass < 0.75 && S.glazed > 2) sc -= 25; }
      if (S.lit && several) sc -= Math.max(0, sd.glass - 3.2) * 3;
      sc += Math.min(sd.outer, 3) * (lit ? 1.5 : 4) + far * 0.5;
      if (several) sc -= Math.max(0, a - s * l);
    } else {
      sc -= Math.min(sd.glass, 3) * 10 + Math.min(sd.outer, 3) * 5 + far * 0.7;
      if (sd.outer > 0.5) sc -= 6;
      sc += Math.min(sd.bed, 2.5) * 1.2;
      if (ensuite && sd.bed > 1.3) host = hostOf(S, b);
    }
    out.push({ b, sc, host });
  }
  out.sort((p, q) => q.sc - p.sc);
  if (!out.length) return out;
  const bodies = S.bodies(), before = living(bodies, lim.minSide).a, top: Cand[] = [];
  const spread: Cand[] = [], crowd = new Map<number, number>();
  for (const c of out) {
    const key = ((c.b[0] + c.b[2]) >> 3) * 512 + ((c.b[1] + c.b[3]) >> 3), n = crowd.get(key) ?? 0;
    if (n >= 6) continue;
    crowd.set(key, n + 1); spread.push(c);
    if (spread.length >= 40) break;
  }
  for (const c of spread) {
    const r = living(bodies, lim.minSide, S.rect(c.b));
    if (r.a < lim.minBody || r.side < lim.minSide - 0.01) continue;
    for (let d = 0; d < 4; d++) { const g = S.beyond(c.b, d, 10); if (g > 5 && g < 10) c.sc -= (d & 1 ? S.bd(c.b) : S.bw(c.b)) * 0.9; }
    c.sc += Math.min(r.side, 4.5) * 1.5 - Math.max(0, before - r.a - S.cnt(S.area, c.b)) * 0.5;
    top.push(c);
  }
  return top.sort((p, q) => q.sc - p.sc);
}

function living(list: Rect[], minSide: number, cut?: Rect) {
  let a = 0, side = 0, bs = -1;
  const see = (w: number, d: number) => {
    const s = Math.min(w, d), v = s * Math.min(Math.max(w, d), s * 2.4), sc = (s >= minSide - 0.01 ? 1000 : 0) + v;
    if (s > 0 && sc > bs) { bs = sc; a = v; side = s; }
  };
  for (const r of list) {
    if (!cut || !overlaps(r, cut)) { see(rw(r), rd(r)); continue; }
    see(cut.x0 - r.x0, rd(r)); see(r.x1 - cut.x1, rd(r)); see(rw(r), cut.z0 - r.z0); see(rw(r), r.z1 - cut.z1);
  }
  return { a, side };
}

function flush(o: Box, b: Box, solid: number[]) {
  const open = (d: number) => solid[d] < 0.3;
  if ((o[0] === b[2] || o[2] === b[0]) && o[1] < b[3] && b[1] < o[3]) return (o[1] === b[1] && open(0)) || (o[3] === b[3] && open(2));
  if ((o[1] === b[3] || o[3] === b[1]) && o[0] < b[2] && b[0] < o[2]) return (o[0] === b[0] && open(3)) || (o[2] === b[2] && open(1));
  return false;
}

function hostOf(S: Solver, b: Box) {
  let best = 0, most = 1.4;
  S.rooms.forEach((r, i) => {
    if (r.use !== 'bedroom' || S.cnt(S.area, r.b) < 9.5 || S.rooms.some((q) => q.host === i + 1)) return;
    const o = r.b, x = Math.max(0, Math.min(S.X[o[2]], S.X[b[2]]) - Math.max(S.X[o[0]], S.X[b[0]])), z = Math.max(0, Math.min(S.Z[o[3]], S.Z[b[3]]) - Math.max(S.Z[o[1]], S.Z[b[1]]));
    const l = o[2] === b[0] || o[0] === b[2] ? z : o[3] === b[1] || o[1] === b[3] ? x : 0;
    if (l > most) { most = l; best = i + 1; }
  });
  return best;
}

function take(S: Solver, use: Use, list: Cand[], skip = 0): boolean {
  for (const c of list) {
    const b = c.b;
    let bad = false;
    for (const [i, j, si, sj] of cornersOf(b)) if (S.L(i, j + sj) === 0 && S.L(i + si, j) === 0 && S.L(i + si, j + sj) !== 0) bad = true;
    if (bad) continue;
    if (S.cnt(S.tOut, b)) {
      const own = new Uint8Array(S.W * S.H);
      S.each(b, (k) => (own[k] = S.lab[k] === 0 ? 1 : 0));
      const m = maxRect(own, S.W, b), w = m ? S.bw(m) : 0, d = m ? S.bd(m) : 0, bed = use === 'bedroom';
      if (Math.min(w, d) < (bed ? 2.6 : 1.7) || Math.max(w, d) < (bed ? 2.8 : 2.3)) continue;
    }
    const extra = S.recesses(b);
    if (!extra) continue;
    S.cores(b, extra);
    if (!S.joined()) continue;
    if (S.free1() > S.stray + 2) continue;
    for (const host of c.host ? [c.host, 0] : [0]) {
      const way = S.doorway(b, host, use);
      if (!way) continue;
      if (skip-- > 0) break;
      S.place(use, b, host, way, extra, host ? -1 : S.coreNear(way.land, 2));
      return true;
    }
  }
  return false;
}
const cornersOf = (b: Box) => [[b[0], b[1], -1, -1], [b[2] - 1, b[1], 1, -1], [b[0], b[3] - 1, -1, 1], [b[2] - 1, b[3] - 1, 1, 1]];

const BATHS: [number, number][] = [[2, 3], [2.5, 2.75]];
const SNUG: [number, number][] = [[2, 2.75], [1.75, 2.75], [2, 2.5]];

function bedSizes(n: number, usable: number, tight: boolean): [number, number][] {
  if (tight) return [[2.75, 3.25], [3, 3], [2.75, 3]];
  const each = clamp((usable * 0.42) / n, 10, n > 1 ? 12.5 : 15);
  return each > 13.5 ? [[3.5, 4], [3.25, 3.75], [3, 4.25]] : each > 11 ? [[3.25, 3.75], [3, 3.75], [3.25, 3.5]] : [[3, 3.5], [3, 3.25], [2.75, 3.75]];
}

export function carveUnit(S: Solver, prog: Program): Carving | null {
  const start = S.save(), usable = S.usable, odd = S.bx.length > 2 || S.bz.length > 2;
  if (!prog.beds) return lone(S, start, odd);

  interface Won { s: State; sc: number; beds: number }
  const wins: Won[] = [];
  const attempt = (n: number, tight: boolean, bathFirst: boolean, skip: number) => {
    S.load(start);
    const sizes = bedSizes(n, usable, tight), bite = odd;
    const lim: Limits = tight ? { minLeft: Math.max(13, usable * 0.28), minSide: 2.5, minBody: 10 } : { minLeft: Math.max(16, usable * (n > 2 ? 0.33 : 0.38)), minSide: 2.9, minBody: 12 };
    const held = (m: number): Limits => ({ ...lim, minLeft: lim.minLeft + m });
    const bath = (k: number, m = 0) => take(S, 'bathroom', candidates(S, 'bathroom', tight ? SNUG : BATHS, held(m), k > 0, bite, false));
    const bed = (sk: number) => take(S, 'bedroom', candidates(S, 'bedroom', sizes, held(bathFirst ? 0 : 4.5), false, bite, n > 1), sk);
    if (bathFirst && !bath(0, 8)) return;
    let got = 0; const marks: State[] = [];
    while (got < n) { marks.push(S.save()); if (!bed(got ? 0 : skip)) break; got++; }
    if (!got) return;
    if (!bathFirst) while (!bath(0)) { if (--got < 1) return; S.load(marks[got]); }
    const baths = Math.min(prog.baths, prog.told ? got : Math.max(1, got - 1));
    for (let k = 1; k < baths; k++) if (!bath(k)) break;
    const body = living(S.bodies(), 2.5);
    let sc = got * 30 + (S.rooms.length - got) * 10 + Math.min(body.a, 12 + usable * 0.3) * 0.8 + Math.min(body.side, 5) * 3;
    for (const r of S.rooms) {
      const sd = S.sides(r.b);
      sc += r.use === 'bedroom' ? (sd.glass > 0.7 ? 10 : !S.glazed && sd.outer > 1.5 ? 6 : 0) : -Math.min(sd.glass + sd.outer * 0.5, 4) * 4;
    }
    if (S.glazed > 2 && S.glassLeft < 0.7) sc -= 35;
    wins.push({ s: S.save(), sc, beds: got });
  };
  const top = () => wins.reduce<Won | undefined>((m, w) => (!m || w.sc > m.sc ? w : m), undefined);
  attempt(prog.beds, false, false, 0);
  if (!top()) attempt(prog.beds, false, true, 0);
  else if (prog.beds > 1) attempt(prog.beds, false, false, 3);
  if ((top()?.beds ?? 0) < prog.beds) {
    attempt(prog.beds, true, false, 0);
    if ((top()?.beds ?? 0) < prog.beds) attempt(prog.beds, true, true, 0);
  }
  if (S.lit && (top()?.beds ?? 0) < prog.beds) for (const skip of [1, 2, 5]) {
    attempt(prog.beds, true, false, skip);
    if ((top()?.beds ?? 0) >= prog.beds) break;
  }
  const w = top();
  if (!w) return lone(S, start, odd);
  S.load(w.s);
  return result(S);
}

function lone(S: Solver, start: State, odd: boolean) {
  S.load(start);
  const lim: Limits = { minLeft: 10, minSide: 2.5, minBody: 9 };
  return take(S, 'bathroom', candidates(S, 'bathroom', [[2, 2.75], [2, 2.5], [1.75, 2.75]], lim, false, odd, false)) ? result(S) : null;
}

function result(S: Solver): Carving | null {
  const { W, H, lab, q } = S;
  const seen = new Uint8Array(W * H), fill = (s: number) => {
    let n = 0; seen[s] = 1; q[n++] = s;
    for (let h = 0; h < n; h++) { const k = q[h], i = k % W, j = (k / W) | 0; for (let d = 0; d < 4; d++) { const m = k + DI[d] + DJ[d] * W; if (S.L(i + DI[d], j + DJ[d]) === 0 && !seen[m]) { seen[m] = 1; q[n++] = m; } } }
    return n;
  };
  fill(S.roots[0]);
  for (let k = 0; k < lab.length; k++) {
    if (lab[k] !== 0 || seen[k]) continue;
    const n = fill(k), touch = new Map<number, number>();
    for (let h = 0; h < n; h++) { const c = q[h]; if (S.lock[c]) return null; for (let d = 0; d < 4; d++) { const o = S.L((c % W) + DI[d], ((c / W) | 0) + DJ[d]); if (o > 0) touch.set(o, (touch.get(o) ?? 0) + 1); } }
    const to = [...touch].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (!to || n * STEP * STEP > 6) return null;
    for (let h = 0; h < n; h++) lab[q[h]] = to;
  }
  const seams: Seam[] = [], cutX = new Set<number>(), cutZ = new Set<number>();
  for (let i = 1; i < W; i++) for (let j = 0; j < H; j++) {
    const a = lab[j * W + i - 1], b = lab[j * W + i];
    if (a < 0 || b < 0 || a === b) continue;
    let e = j + 1; while (e < H && lab[e * W + i - 1] === a && lab[e * W + i] === b) e++;
    seams.push({ a: [S.X[i], S.Z[j]], b: [S.X[i], S.Z[e]], left: a, right: b }); cutX.add(S.X[i]); j = e - 1;
  }
  for (let j = 1; j < H; j++) for (let i = 0; i < W; i++) {
    const a = lab[(j - 1) * W + i], b = lab[j * W + i];
    if (a < 0 || b < 0 || a === b) continue;
    let e = i + 1; while (e < W && lab[(j - 1) * W + e] === a && lab[j * W + e] === b) e++;
    seams.push({ a: [S.X[i], S.Z[j]], b: [S.X[e], S.Z[j]], left: b, right: a }); cutZ.add(S.Z[j]); i = e - 1;
  }
  const m = Uint8Array.from(lab, (v) => (v === 0 ? 1 : 0)), rects: Rect[] = [];
  for (let i = 0; i < 4; i++) {
    const bx = maxRect(m, W, [0, 0, W, H]);
    if (!bx) break;
    const r = S.rect(bx);
    if (i && (Math.min(rw(r), rd(r)) < 1.6 || rArea(r) < 4)) break;
    rects.push(r);
    for (let j = bx[1]; j < bx[3]; j++) m.fill(0, j * W + bx[0], j * W + bx[2]);
  }
  if (!rects.length) return null;
  const rooms = S.rooms.map((r, i): Cell => {
    let b = r.b;
    if (S.cnt(S.tOut, b)) { const own = new Uint8Array(W * H); S.each(b, (k) => (own[k] = lab[k] === i + 1 ? 1 : 0)); b = maxRect(own, W, b) ?? b; }
    return { use: r.use, rect: S.rect(b), host: r.host, door: r.door };
  });
  const fin = lab.slice(), X = S.X, Z = S.Z;
  return { rooms, rects, seams, cutX: [...cutX], cutZ: [...cutZ], owner: (x, z) => Math.max(0, fin[find(Z, z) * W + find(X, x)]) };
}
