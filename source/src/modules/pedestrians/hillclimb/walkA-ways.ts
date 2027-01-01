import { segT } from '../util.ts';
export const W_APPROACH = 2, W_DECK = 4, W_OPENEND = 8, W_STEPS = 16;
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const grow = <T extends Float64Array | Float32Array | Int32Array | Uint8Array | Uint16Array>(a: T, n: number): T => {
  const b = new (a.constructor as new (n: number) => T)(Math.max(n, a.length * 2)); b.set(a); return b;
};
export class Ways {
  count = 0;
  px = new Float64Array(4096); pz = new Float64Array(4096); cum = new Float64Array(4096); np = 0;
  first = new Int32Array(512); pts = new Int32Array(512); len = new Float64Array(512);
  kind = new Uint8Array(512);
  band = new Float32Array(16384); nb = 0;
  b0 = new Int32Array(512); last = new Int32Array(512);
  from = new Float64Array(512); to = new Float64Array(512);
  deck = new Float32Array(1024); nd = 0; d0 = new Int32Array(512); dn = new Int32Array(512);
  x = 0; z = 0; dx = 0; dz = 1; lo = 0; hi = 0; min = 0; max = 0;

  clear() { this.count = this.np = this.nb = this.nd = 0; }
  add(p: ArrayLike<number>, c: ArrayLike<number>) {
    const w = this.count++, m = c.length;
    if (w >= this.first.length) {
      const n = w * 2;
      this.first = grow(this.first, n); this.pts = grow(this.pts, n); this.len = grow(this.len, n); this.kind = grow(this.kind, n);
      this.b0 = grow(this.b0, n); this.last = grow(this.last, n); this.from = grow(this.from, n); this.to = grow(this.to, n);
      this.d0 = grow(this.d0, n); this.dn = grow(this.dn, n);
    }
    if (this.np + m > this.px.length) { const n = this.np + m; this.px = grow(this.px, n); this.pz = grow(this.pz, n); this.cum = grow(this.cum, n); }
    const o = this.first[w] = this.np;
    for (let k = 0; k < m; k++) { this.px[o + k] = p[k * 2]; this.pz[o + k] = p[k * 2 + 1]; this.cum[o + k] = c[k]; }
    this.np += m; this.pts[w] = m; this.len[w] = c[m - 1]; this.last[w] = 0; this.dn[w] = 0; this.kind[w] = 0;
    return w;
  }
  corridor(w: number, last: number, lo: Float32Array, hi: Float32Array, min: Float32Array, max: Float32Array, from: number, to: number, kind: number, deck?: Float32Array) {
    const n = last + 1;
    if (this.last[w] !== last) {
      if ((this.nb + n) * 4 > this.band.length) this.band = grow(this.band, (this.nb + n) * 4);
      this.b0[w] = this.nb; this.nb += n; this.last[w] = last;
    }
    for (let k = 0, o = this.b0[w] * 4; k < n; k++, o += 4) { this.band[o] = lo[k]; this.band[o + 1] = hi[k]; this.band[o + 2] = min[k]; this.band[o + 3] = max[k]; }
    const wasDeck = (this.kind[w] & W_DECK) !== 0;
    this.from[w] = from; this.to[w] = to; this.kind[w] = deck ? kind | W_DECK : kind;
    const m = deck ? deck.length : Math.max(2, Math.ceil(this.len[w] / 2) + 1);
    if (this.dn[w] !== m) { if (this.nd + m > this.deck.length) this.deck = grow(this.deck, this.nd + m); this.d0[w] = this.nd; this.nd += m; this.deck.fill(NaN, this.d0[w], this.d0[w] + m); }
    else if (!deck && wasDeck) this.deck.fill(NaN, this.d0[w], this.d0[w] + m);
    if (deck) this.deck.set(deck, this.d0[w]);
    this.dn[w] = m;
  }
  seg(w: number, s: number) {
    const o = this.first[w]; let lo = 0, hi = this.pts[w] - 2;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (this.cum[o + m] <= s) lo = m; else hi = m - 1; }
    return lo;
  }
  at(w: number, s: number, dir: number) {
    const L = this.len[w], r = clamp(dir > 0 ? s : L - s, 0, L), i = this.first[w] + this.seg(w, r);
    const l = this.cum[i + 1] - this.cum[i] || 1e-6, ax = this.px[i], az = this.pz[i], t = r - this.cum[i];
    const dx = (this.px[i + 1] - ax) / l, dz = (this.pz[i + 1] - az) / l;
    this.x = ax + dx * t; this.z = az + dz * t;
    this.dx = dir > 0 ? dx : -dx; this.dz = dir > 0 ? dz : -dz;
  }
  project(w: number, x: number, z: number, s0: number, s1: number) {
    const o = this.first[w], end = this.seg(w, s1);
    let best = Infinity, bs = s0;
    for (let k = o + this.seg(w, s0), e = o + end; k <= e; k++) {
      const ax = this.px[k], az = this.pz[k], bx = this.px[k + 1], bz = this.pz[k + 1], t = segT(x, z, ax, az, bx, bz);
      const ex = ax + (bx - ax) * t - x, ez = az + (bz - az) * t - z, d = ex * ex + ez * ez;
      if (d < best) { best = d; bs = this.cum[k] + t * (this.cum[k + 1] - this.cum[k]); }
    }
    return bs;
  }
  bandAt(w: number, s: number, dir: number) {
    const L = this.len[w], last = this.last[w], B = this.band, o = this.b0[w] * 4;
    if (dir < 0) s = L - s;
    const f = clamp(s / (L || 1), 0, 1) * last, i = Math.min(last - 1, Math.floor(f)), a = o + i * 4, b = a + 4;
    let lo = Math.max(B[a], B[b]), hi = Math.min(B[a + 1], B[b + 1]), min = Math.max(B[a + 2], B[b + 2]), max = Math.min(B[a + 3], B[b + 3]);
    if (min > max - 0.2) {
      const ahead = dir > 0 ? b : a, behind = dir > 0 ? a : b, t = dir > 0 ? f - i : i + 1 - f;
      const k = t < 0.5 && B[behind + 3] - B[behind + 2] < B[ahead + 3] - B[ahead + 2] ? behind : ahead;
      lo = B[k]; hi = B[k + 1]; min = B[k + 2]; max = B[k + 3];
    }
    if (lo > hi) lo = hi = clamp((lo + hi) / 2, min, max);
    if (dir > 0) { this.lo = lo; this.hi = hi; this.min = min; this.max = max; } else { this.lo = -hi; this.hi = -lo; this.min = -max; this.max = -min; }
  }
  height(w: number, s: number, dir: number, fill: (w: number, k: number) => number) {
    const n = this.dn[w] - 1, L = this.len[w] || 1, f = clamp((dir > 0 ? s : L - s) / L, 0, 1) * n, i = Math.min(n - 1, Math.floor(f)), o = this.d0[w] + i;
    let a = this.deck[o], b = this.deck[o + 1];
    if (a !== a) a = this.deck[o] = fill(w, i);
    if (b !== b) b = this.deck[o + 1] = fill(w, i + 1);
    return a + (b - a) * (f - i);
  }
}
