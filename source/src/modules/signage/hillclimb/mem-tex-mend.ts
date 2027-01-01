
import { DRAWN, glower, type Glow } from './mem-tex-glow.ts';

export interface Mend {
  w: number; h: number;
  x0: number; y0: number; x1: number; y1: number;
  cut: boolean; alpha: boolean; glows: Glow[];
  src: Uint8Array; got: Uint8Array; blocks: Uint8Array;
  aim: number; most: number;
  coarse?: boolean;
  others?: number[];
}

const PARTS = Uint16Array.of(
  0xcccc, 0x8888, 0xeeee, 0xecc8, 0xc880, 0xfeec, 0xfec8, 0xec80, 0xc800, 0xffec, 0xfe80, 0xe800, 0xffe8, 0xff00, 0xfff0, 0xf000,
  0xf710, 0x008e, 0x7100, 0x08ce, 0x008c, 0x7310, 0x3100, 0x8cce, 0x088c, 0x3110, 0x6666, 0x366c, 0x17e8, 0x0ff0, 0x718e, 0x399c,
  0xaaaa, 0xf0f0, 0x5a5a, 0x33cc, 0x3c3c, 0x55aa, 0x9696, 0xa55a, 0x73ce, 0x13c8, 0x324c, 0x3bdc, 0x6996, 0xc33c, 0x9966, 0x0660,
  0x0272, 0x04e4, 0x4e40, 0x2720, 0xc936, 0x936c, 0x39c6, 0x639c, 0x9336, 0x9cc6, 0x817e, 0xe718, 0xccf0, 0x0fcc, 0x7744, 0xee22);
const ANCHOR = Uint8Array.of(
  15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15,
  15, 2, 8, 2, 2, 8, 8, 15, 2, 8, 2, 2, 8, 8, 2, 2,
  15, 15, 6, 8, 2, 8, 15, 15, 2, 8, 2, 2, 2, 15, 15, 6,
  6, 2, 6, 8, 15, 15, 2, 2, 15, 15, 15, 15, 15, 2, 2, 15);
const W3 = [0, 9, 18, 27, 37, 46, 55, 64], W4 = [0, 4, 9, 13, 17, 21, 26, 30, 34, 38, 43, 47, 51, 55, 60, 64];
const ALL = Array.from({ length: 16 }, (_, i) => i);
const SUBSETS = Array.from(PARTS, (m) => [ALL.filter((i) => !((m >> i) & 1)), ALL.filter((i) => (m >> i) & 1)]);
const TRIED = 6, TRIED_HARD = 24;

type Lit = ReturnType<typeof glower>;

interface Line { a: number[]; b: number[]; p: number; idx: Uint8Array; err: number }

class Block {
  P = new Int32Array(48);
  G: Float32Array;
  weight = new Float64Array(16);
  private lights: Lit[];
  private tmp = new Float64Array(3);
  private pal = new Int32Array(48);
  private palG: Float32Array;
  constructor(lights: Lit[]) { this.lights = lights; this.G = new Float32Array(48 * lights.length); this.palG = new Float32Array(48 * lights.length); }

  light() { for (let i = 0; i < 16; i++) this.lights.forEach((f, k) => f(this.P[i * 3], this.P[i * 3 + 1], this.P[i * 3 + 2], this.G, (i * this.lights.length + k) * 3)); }

  err(i: number, r: number, g: number, b: number) {
    const P = this.P, o = i * 3, t = this.tmp;
    let e = (P[o] - r) ** 2 + (P[o + 1] - g) ** 2 + (P[o + 2] - b) ** 2;
    for (let k = 0; k < this.lights.length; k++) {
      this.lights[k](r, g, b, t);
      const q = (i * this.lights.length + k) * 3;
      e += (this.G[q] - t[0]) ** 2 + (this.G[q + 1] - t[1]) ** 2 + (this.G[q + 2] - t[2]) ** 2;
    }
    return e * this.weight[i];
  }

  private pick(set: number[], a: number[], b: number[], W: number[], idx: Uint8Array) {
    const L = this.lights.length, pal = this.pal, G = this.palG, P = this.P;
    for (let k = 0; k < W.length; k++) {
      const w = W[k];
      for (let c = 0; c < 3; c++) pal[k * 3 + c] = ((64 - w) * a[c] + w * b[c] + 32) >> 6;
      for (let l = 0; l < L; l++) this.lights[l](pal[k * 3], pal[k * 3 + 1], pal[k * 3 + 2], G, (k * L + l) * 3);
    }
    let sum = 0;
    for (const i of set) {
      let best = Infinity, at = 0;
      const r = P[i * 3], g = P[i * 3 + 1], bl = P[i * 3 + 2];
      for (let k = 0; k < W.length; k++) {
        let e = (r - pal[k * 3]) ** 2 + (g - pal[k * 3 + 1]) ** 2 + (bl - pal[k * 3 + 2]) ** 2;
        if (e >= best) continue;
        for (let c = 0; c < L * 3; c++) { const d = this.G[i * L * 3 + c] - G[k * L * 3 + c]; e += d * d; }
        if (e < best) { best = e; at = k; }
      }
      idx[i] = at; sum += best * this.weight[i];
    }
    return sum;
  }

  fit(set: number[], W: number[], shared: boolean): Line {
    const P = this.P, n = set.length, mu = [0, 0, 0];
    for (const i of set) for (let c = 0; c < 3; c++) mu[c] += P[i * 3 + c] / n;
    let xx = 0, xy = 0, xz = 0, yy = 0, yz = 0, zz = 0;
    for (const i of set) { const x = P[i * 3] - mu[0], y = P[i * 3 + 1] - mu[1], z = P[i * 3 + 2] - mu[2]; xx += x * x; xy += x * y; xz += x * z; yy += y * y; yz += y * z; zz += z * z; }
    let ax = xx >= yy && xx >= zz ? [xx, xy, xz] : yy >= zz ? [xy, yy, yz] : [xz, yz, zz];
    for (let k = 0; k < 6; k++) {
      const v = [xx * ax[0] + xy * ax[1] + xz * ax[2], xy * ax[0] + yy * ax[1] + yz * ax[2], xz * ax[0] + yz * ax[1] + zz * ax[2]], l = Math.hypot(v[0], v[1], v[2]);
      if (l < 1e-9) { ax = [0, 0, 0]; break; }
      ax = v.map((q) => q / l);
    }
    let lo = Infinity, hi = -Infinity;
    for (const i of set) { const t = (P[i * 3] - mu[0]) * ax[0] + (P[i * 3 + 1] - mu[1]) * ax[1] + (P[i * 3 + 2] - mu[2]) * ax[2]; lo = Math.min(lo, t); hi = Math.max(hi, t); }
    let A = mu.map((m, c) => m + ax[c] * lo), B = mu.map((m, c) => m + ax[c] * hi);
    let best: Line | null = null;
    const idx = new Uint8Array(16);
    for (let round = 0; round < 3; round++) {
      let a: number[], b: number[], p = 0;
      if (shared) {
        const a0 = A.map((v) => seven(v, 0)), b0 = B.map((v) => seven(v, 0)), a1 = A.map((v) => seven(v, 1)), b1 = B.map((v) => seven(v, 1));
        p = off(A, a1) + off(B, b1) < off(A, a0) + off(B, b0) ? 1 : 0;
        a = p ? a1 : a0; b = p ? b1 : b0;
      } else { a = eight(A); b = eight(B); }
      const err = this.pick(set, a, b, W, idx);
      if (!best || err < best.err) best = { a, b, p, idx: idx.slice(), err };
      if (err === 0) break;
      let aa = 0, ab = 0, bb = 0;
      const sa = [0, 0, 0], sb = [0, 0, 0];
      for (const i of set) {
        const t = W[idx[i]] / 64, s = 1 - t;
        aa += s * s; ab += s * t; bb += t * t;
        for (let c = 0; c < 3; c++) { sa[c] += s * P[i * 3 + c]; sb[c] += t * P[i * 3 + c]; }
      }
      const det = aa * bb - ab * ab;
      if (det < 1e-3) break;
      A = sa.map((v, c) => (bb * v - ab * sb[c]) / det); B = sb.map((v, c) => (aa * v - ab * sa[c]) / det);
    }
    return best!;
  }

  likeliest(most: number) {
    const P = this.P, score: [number, number][] = [];
    for (let k = 0; k < 64; k++) {
      let s = 0;
      for (const set of SUBSETS[k]) {
        let r = 0, g = 0, b = 0, q = 0;
        for (const i of set) { const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; r += x; g += y; b += z; q += x * x + y * y + z * z; }
        s += q - (r * r + g * g + b * b) / set.length;
      }
      score.push([s, k]);
    }
    return score.sort((u, v) => u[0] - v[0]).slice(0, most).map((s) => s[1]);
  }
}

const clamp = (v: number, top: number) => (v < 0 ? 0 : v > top ? top : v);
const seven = (v: number, p: number) => { const k = (clamp(Math.round((v * 127) / 510 - p / 2), 63) << 1) | p; return (k << 1) | (k >> 6); };
const off = (v: number[], q: number[]) => (v[0] - q[0]) ** 2 + (v[1] - q[1]) ** 2 + (v[2] - q[2]) ** 2;
const eight = (v: number[]) => {
  const e = v.map((x) => clamp(Math.round(x / 2) * 2, 254)), o = v.map((x) => clamp(Math.round((x - 1) / 2) * 2 + 1, 255));
  return off(v, o) < off(v, e) ? o : e;
};

class Bits {
  private d: Uint8Array; private at = 0;
  constructor(d: Uint8Array) { this.d = d; d.fill(0); }
  put(v: number, n: number) { for (let i = 0; i < n; i++, this.at++) if ((v >> i) & 1) this.d[this.at >> 3] |= 1 << (this.at & 7); }
}

function turn(l: Line, set: number[], anchor: number, top: number) {
  if (l.idx[anchor] <= top >> 1) return;
  [l.a, l.b] = [l.b, l.a];
  for (const i of set) l.idx[i] = top - l.idx[i];
}

function write6(l: Line, out: Uint8Array) {
  turn(l, ALL, 0, 15);
  const w = new Bits(out);
  w.put(64, 7);
  for (let c = 0; c < 3; c++) { w.put(l.a[c] >> 1, 7); w.put(l.b[c] >> 1, 7); }
  w.put(127, 7); w.put(127, 7); w.put(l.a[0] & 1, 1); w.put(l.b[0] & 1, 1);
  for (let i = 0; i < 16; i++) w.put(l.idx[i], i ? 4 : 3);
}

function write1(k: number, l: Line[], out: Uint8Array) {
  turn(l[0], SUBSETS[k][0], 0, 7); turn(l[1], SUBSETS[k][1], ANCHOR[k], 7);
  const w = new Bits(out);
  w.put(2, 2); w.put(k, 6);
  for (let c = 0; c < 3; c++) for (const s of l) { w.put(s.a[c] >> 2, 6); w.put(s.b[c] >> 2, 6); }
  w.put(l[0].p, 1); w.put(l[1].p, 1);
  for (let i = 0; i < 16; i++) w.put(l[(PARTS[k] >> i) & 1].idx[i], i === 0 || i === ANCHOR[k] ? 2 : 3);
}

export function mend(m: Mend): number {
  const { w, h, src, got } = m, across = w >> 2, count = across * (h >> 2);
  const lights = m.glows.map(glower), L = lights.length, K = 3 + L * 3;
  const total = new Float64Array(K), each = new Float32Array(count * K), order: number[] = [], score = new Float64Array(count);
  const B = new Block(lights), ta = new Float64Array(3), tb = new Float64Array(3);
  const inside = (x: number, y: number) => x >= m.x0 && y >= m.y0 && x < m.x1 && y < m.y1;
  const add = (o: number, r: number, g: number, b: number, e: Float32Array | Float64Array, at: number) => {
    e[at] += (src[o] - r) ** 2; e[at + 1] += (src[o + 1] - g) ** 2; e[at + 2] += (src[o + 2] - b) ** 2;
    for (let l = 0; l < L; l++) {
      lights[l](src[o], src[o + 1], src[o + 2], ta); lights[l](r, g, b, tb);
      for (let c = 0; c < 3; c++) e[at + 3 + l * 3 + c] += (ta[c] - tb[c]) ** 2;
    }
  };
  const coarse = !!m.coarse && !m.cut, rim = new Float32Array(count);
  let n = 0, lost = 0;
  for (let y = m.y0; y < m.y1; y++) for (let x = m.x0; x < m.x1; x++) {
    const o = (y * w + x) * 4;
    if (m.alpha) { const d = (src[o + 3] - got[o + 3]) ** 2; lost += d; if (coarse) rim[(y >> 2) * across + (x >> 2)] += d; }
    if (m.cut && src[o + 3] < DRAWN) continue;
    n++;
    if (src[o] !== got[o] || src[o + 1] !== got[o + 1] || src[o + 2] !== got[o + 2]) add(o, got[o], got[o + 1], got[o + 2], each, ((y >> 2) * across + (x >> 2)) * K);
  }
  const mse = 65025 / 10 ** (m.aim / 10), limit = mse * n, cover = mse * (m.x1 - m.x0) * (m.y1 - m.y0);
  if (!n || (!coarse && lost > cover)) return 0;
  const held = new Uint8Array(count), O = m.others ?? [];
  for (let i = 0; i + 3 < O.length; i += 4) for (let y = Math.max(0, O[i + 1]) >> 2; y < Math.min(h, O[i + 3]) / 4; y++) for (let x = Math.max(0, O[i]) >> 2; x < Math.min(w, O[i + 2]) / 4; x++) held[y * across + x] = 1;
  for (let b = 0; b < count; b++) {
    for (let c = 0; c < K; c++) { total[c] += each[b * K + c]; score[b] += each[b * K + c]; }
    score[b] += rim[b];
    if (score[b] > 0 && !held[b]) order.push(b);
  }
  order.sort((u, v) => score[v] - score[u]);
  const worst = () => Math.max(...total);
  const out = new Int32Array(48), fresh = new Float64Array(K), code = new Uint8Array(16);
  let tried = 0;
  for (const b of order) {
    if ((worst() <= limit && lost <= cover) || tried >= m.most) break;
    const bx = (b % across) * 4, by = Math.floor(b / across) * 4;
    let solid = true, was = 0;
    for (let i = 0; i < 16; i++) {
      const x = bx + (i & 3), y = by + (i >> 2), o = (y * w + x) * 4;
      const own = inside(x, y), clear = coarse && !own && src[o + 3] !== 255;
      if (src[o + 3] !== 255 && !clear) { solid = false; break; }
      const q = clear ? (Math.min(m.y1 - 1, Math.max(m.y0, y)) * w + Math.min(m.x1 - 1, Math.max(m.x0, x))) * 4 : o;
      B.P[i * 3] = src[q]; B.P[i * 3 + 1] = src[q + 1]; B.P[i * 3 + 2] = src[q + 2];
      B.weight[i] = own ? 1 : clear ? 0 : 0.25;
    }
    if (!solid) continue;
    tried++;
    B.light();
    for (let i = 0; i < 16; i++) { const o = ((by + (i >> 2)) * w + bx + (i & 3)) * 4; was += B.err(i, got[o], got[o + 1], got[o + 2]); }
    was += rim[b];
    let best = was, one: Line | null = null, two: Line[] | null = null, part = 0;
    const six = B.fit(ALL, W4, false);
    if (six.err < best) { best = six.err; one = six; }
    if (best > (coarse ? 4 : 16) * mse) for (const k of B.likeliest(coarse ? TRIED_HARD : TRIED)) {
      const [s0, s1] = SUBSETS[k], l0 = B.fit(s0, W3, true);
      if (l0.err >= best) continue;
      const l1 = B.fit(s1, W3, true);
      if (l0.err + l1.err < best) { best = l0.err + l1.err; two = [l0, l1]; part = k; }
    }
    if (!one && !two) continue;
    const fill = (l: Line, set: number[], W: number[]) => { for (const i of set) { const t = W[l.idx[i]]; for (let c = 0; c < 3; c++) out[i * 3 + c] = ((64 - t) * l.a[c] + t * l.b[c] + 32) >> 6; } };
    if (two) { fill(two[0], SUBSETS[part][0], W3); fill(two[1], SUBSETS[part][1], W3); } else fill(one!, ALL, W4);
    fresh.fill(0);
    for (let i = 0; i < 16; i++) { const x = bx + (i & 3), y = by + (i >> 2); if (inside(x, y)) add((y * w + x) * 4, out[i * 3], out[i * 3 + 1], out[i * 3 + 2], fresh, 0); }
    let sound = true;
    for (let c = 0; c < K; c++) if (total[c] <= limit && total[c] + fresh[c] - each[b * K + c] > limit) sound = false;
    if (!sound) continue;
    if (two) write1(part, two, code); else write6(one!, code);
    m.blocks.set(code, b * 16);
    for (let c = 0; c < K; c++) total[c] += fresh[c] - each[b * K + c];
    lost -= rim[b];
  }
  const e = Math.max(worst(), (lost * limit) / cover);
  return e > limit ? 0 : e > 0 ? 10 * Math.log10((65025 * n) / e) : 99;
}
