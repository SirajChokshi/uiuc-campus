import type { Field } from '../actors/grid.ts';

export class Heap {
  private k = new Int32Array(256);
  private f = new Float64Array(256);
  size = 0;
  clear() { this.size = 0; }
  push(key: number, f: number) {
    let i = this.size++;
    if (i === this.k.length) this.grow();
    const K = this.k, F = this.f;
    while (i > 0) {
      const p = (i - 1) >> 1, fp = F[p];
      if (fp <= f) break;
      K[i] = K[p]; F[i] = fp; i = p;
    }
    K[i] = key; F[i] = f;
  }
  private grow() {
    const k = new Int32Array(this.k.length * 2), f = new Float64Array(this.k.length * 2);
    k.set(this.k); f.set(this.f); this.k = k; this.f = f;
  }
  top() { return this.f[0]; }
  pop() {
    const K = this.k, F = this.f, out = K[0], n = --this.size;
    if (!n) return out;
    const key = K[n], f = F[n];
    let i = 0;
    for (;;) {
      let c = i * 2 + 1;
      if (c >= n) break;
      let fc = F[c];
      if (c + 1 < n && F[c + 1] < fc) fc = F[++c];
      if (fc >= f) break;
      K[i] = K[c]; F[i] = fc; i = c;
    }
    K[i] = key; F[i] = f;
    return out;
  }
}

const DI = [1, -1, 0, 0, 1, 1, -1, -1], DJ = [0, 0, 1, -1, 1, -1, 1, -1];
const DL = [1, 1, 1, 1, Math.SQRT2, Math.SQRT2, Math.SQRT2, Math.SQRT2];

interface Cells { cost: Float32Array; g: Float32Array; from: Uint8Array; shut: Uint8Array; heap: Heap }
const pool: Cells[] = [];
const KEEP = 1 << 17;

function take(n: number): Cells {
  let best = -1;
  for (let i = 0; i < pool.length; i++) if (pool[i].cost.length >= n && (best < 0 || pool[i].cost.length < pool[best].cost.length)) best = i;
  if (best >= 0) return pool.splice(best, 1)[0];
  const old = pool.pop(), m = n <= KEEP ? Math.min(KEEP, Math.max(4096, n, (old?.cost.length ?? 0) * 2)) : n;
  return { cost: new Float32Array(m).fill(-1), g: new Float32Array(m).fill(Infinity), from: new Uint8Array(m), shut: new Uint8Array(m), heap: old?.heap ?? new Heap() };
}

const guess = (i: number, j: number, ti: number, tj: number, wgt: number) => {
  const a = i > ti ? i - ti : ti - i, b = j > tj ? j - tj : tj - j;
  return (a > b ? a + 0.4142 * b : b + 0.4142 * a) * wgt;
};

interface Hit<T> { v: T; extra: number; x: number; z: number }

export class Lattice<T = never> {
  private W: number; private H: number;
  private xs: Float64Array; private zs: Float64Array;
  readonly cells: Cells;
  private field: Field;
  private limit: number;
  private n = 0;
  private held = -1;
  private i0 = 0; private i1 = -1; private j0 = 0; private j1 = -1;
  private t = -1; private ti = 0; private tj = 0; private wgt = 0;
  near = 0; private nearH = 0; private look = 0;
  private hit: ((x: number, z: number) => Hit<T> | null) | null = null;
  private cell = 0;
  best: (Hit<T> & { k: number; score: number }) | null = null;

  constructor(field: Field, W: number, H: number, limit: number, X: (i: number) => number, Z: (j: number) => number) {
    this.field = field; this.W = W; this.H = H; this.limit = limit;
    this.xs = new Float64Array(W); this.zs = new Float64Array(H);
    for (let i = 0; i < W; i++) this.xs[i] = X(i);
    for (let j = 0; j < H; j++) this.zs[j] = Z(j);
    this.cells = take(W * H);
  }

  private mark(k: number) { this.i0 = this.i1 = k % this.W; this.j0 = this.j1 = (k - this.i0) / this.W; }

  aim(s: number, t: number, wgt: number, look = 0) {
    const { cost, g, heap } = this.cells, W = this.W;
    this.look = look;
    this.t = t; this.ti = t % W; this.tj = (t - this.ti) / W; this.wgt = wgt;
    cost[s] = 1; cost[t] = 1; g[s] = 0;
    this.mark(s);
    const i = s % W;
    this.near = s; this.nearH = guess(i, (s - i) / W, this.ti, this.tj, wgt);
    heap.push(s, this.nearH);
  }

  spread(s: number, cell: number, hit: (x: number, z: number) => Hit<T> | null) {
    const { cost, g, heap } = this.cells;
    this.cell = cell; this.hit = hit;
    cost[s] = 1; g[s] = 0; heap.push(s, 0);
    this.mark(s);
  }

  run() {
    const { cost, g, from, shut, heap } = this.cells, { W, H, xs, zs, field, limit, t, ti, tj, wgt, hit, cell } = this;
    const step = field.step;
    for (;;) {
      let k = this.held;
      if (k >= 0) this.held = -1;
      else {
        if (!heap.size || !(this.n < limit)) return false;
        k = heap.pop();
        if (shut[k]) continue;
        shut[k] = 1;
        if ((++this.n & 63) === 0) {
          if (this.n === this.look && k !== t && this.shutIn()) return false;
          this.held = k; return true;
        }
      }
      const i = k % W, j = (k - i) / W, gk = g[k], kx = xs[i], kz = zs[j];
      if (hit) {
        if (this.best && gk * cell > this.best.score) return false;
        const found = hit(kx, kz);
        if (found) {
          const score = gk * cell + found.extra;
          if (!this.best || score < this.best.score) this.best = { k, v: found.v, score, x: found.x, z: found.z, extra: found.extra };
        }
      } else {
        const hk = guess(i, j, ti, tj, wgt);
        if (hk < this.nearH) { this.nearH = hk; this.near = k; }
        if (k === t) return false;
      }
      if (i <= this.i0) this.i0 = i > 0 ? i - 1 : 0;
      if (i >= this.i1) this.i1 = i < W - 1 ? i + 1 : W - 1;
      if (j <= this.j0) this.j0 = j > 0 ? j - 1 : 0;
      if (j >= this.j1) this.j1 = j < H - 1 ? j + 1 : H - 1;
      for (let d = 0; d < 8; d++) {
        const di = DI[d], dj = DJ[d], u = i + di, v = j + dj;
        if (u < 0 || v < 0 || u >= W || v >= H) continue;
        const m = u + v * W;
        if (shut[m]) continue;
        let cm = cost[m];
        if (cm < 0) cost[m] = cm = field.cost(xs[u], zs[v]);
        if (!cm) continue;
        if (d >= 4) {
          let c1 = cost[k + di];
          if (c1 < 0) cost[k + di] = c1 = field.cost(xs[u], kz);
          if (!c1) continue;
          let c2 = cost[k + dj * W];
          if (c2 < 0) cost[k + dj * W] = c2 = field.cost(kx, zs[v]);
          if (!c2) continue;
        }
        const gm = gk + DL[d] * cm;
        if (gm >= g[m]) continue;
        if (step && !field.step!(kx, kz, xs[u], zs[v])) continue;
        g[m] = gm; from[m] = d + 1;
        heap.push(m, hit ? gm : gm + guess(u, v, ti, tj, wgt));
      }
    }
  }

  private shutIn() {
    const { cost, g } = this.cells, { W, H, xs, zs, field, t } = this;
    const extra = new Map<number, number>(), seen = new Set<number>([t]), queue = [t];
    const open = (k: number) => {
      let c = cost[k];
      if (c < 0) { const v = extra.get(k); if (v !== undefined) c = v; else extra.set(k, (c = Math.fround(field.cost(xs[k % W], zs[Math.floor(k / W)])))); }
      return !!c;
    };
    if (g[t] < Infinity) return false;
    for (let q = 0; q < queue.length; q++) {
      const m = queue[q], u = m % W, v = (m - u) / W;
      for (let d = 0; d < 8; d++) {
        const di = DI[d], dj = DJ[d], i = u - di, j = v - dj;
        if (i < 0 || j < 0 || i >= W || j >= H) continue;
        const k = i + j * W;
        if (seen.has(k) || !open(k)) continue;
        if (d >= 4 && (!open(k + di) || !open(k + dj * W))) continue;
        if (field.step && !field.step(xs[i], zs[j], xs[u], zs[v])) continue;
        if (g[k] < Infinity || queue.length >= 400) return false;
        seen.add(k); queue.push(k);
      }
    }
    return true;
  }

  path(end: number) {
    const { from } = this.cells, W = this.W, rev: number[] = [];
    for (let k = end; ;) {
      rev.push(k);
      const d = from[k] - 1;
      if (d < 0) break;
      k -= DI[d] + DJ[d] * W;
    }
    const pts: number[] = new Array(rev.length * 2);
    for (let q = 0, r = rev.length - 1; r >= 0; r--, q += 2) {
      const k = rev[r], i = k % W;
      pts[q] = this.xs[i]; pts[q + 1] = this.zs[(k - i) / W];
    }
    return pts;
  }

  free() {
    const c = this.cells, { cost, g, from, shut, heap } = c, W = this.W;
    heap.clear();
    if (cost.length > KEEP || pool.length >= 2) return;
    for (let j = this.j0; j <= this.j1; j++) {
      const a = j * W + this.i0, b = j * W + this.i1 + 1;
      cost.fill(-1, a, b); g.fill(Infinity, a, b); from.fill(0, a, b); shut.fill(0, a, b);
    }
    if (this.t >= 0) { const t = this.t; cost[t] = -1; g[t] = Infinity; from[t] = 0; shut[t] = 0; }
    pool.push(c);
  }
}
