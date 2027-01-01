import { LIN } from '../read.ts';
import { SH, SW, srgb, type Sheet } from './bake.ts';

const sm = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const GW = SW / 4, GH = SH / 4, GN = GW * GH;

export interface Grain {
  contrast: number; relief: number;
  pattern: number;
  busy: number;
  keep: number; own: number;
  folds: number;
  soft: number;
  gain: [number, number, number]; match: number;
  tone: number;
}

function blur(a: Float32Array, w: number, h: number, r: number) {
  const s = a.slice(), t = new Float32Array(a.length), col = new Float32Array(w), n = 1 / (2 * r + 1);
  for (let pass = 0; pass < 2; pass++) {
    for (let y = 0; y < h; y++) {
      const o = y * w; let acc = 0;
      for (let i = -r; i <= r; i++) acc += s[o + ((i + w) % w)];
      for (let x = 0; x < w; x++) {
        t[o + x] = acc * n;
        let p = x + r + 1, q = x - r; if (p >= w) p -= w; if (q < 0) q += w;
        acc += s[o + p] - s[o + q];
      }
    }
    col.fill(0);
    for (let i = -r; i <= r; i++) { const o = Math.max(0, Math.min(h - 1, i)) * w; for (let x = 0; x < w; x++) col[x] += t[o + x]; }
    for (let y = 0; y < h; y++) {
      const o = y * w, p = Math.min(h - 1, y + r + 1) * w, q = Math.max(0, y - r) * w;
      for (let x = 0; x < w; x++) { s[o + x] = col[x] * n; col[x] += t[p + x] - t[q + x]; }
    }
  }
  return s;
}

function grid(rgb: Uint8Array) {
  const L = new Float32Array(GN), A = new Float32Array(GN), B = new Float32Array(GN);
  for (let y = 0; y < SH; y++) for (let x = y & 1; x < SW; x += 2) {
    const o = (y * SW + x) * 3, g = (y >> 2) * GW + (x >> 2);
    L[g] += LIN[rgb[o]]; A[g] += LIN[rgb[o + 1]]; B[g] += LIN[rgb[o + 2]];
  }
  let tone = 0, n = 0;
  for (let g = 0; g < GN; g++) {
    const r = L[g] / 8 + 0.004, gg = A[g] / 8 + 0.004, b = B[g] / 8 + 0.004, l = 0.2126 * r + 0.7152 * gg + 0.0722 * b;
    if (g >= Y0 * GW && g < Y1 * GW) { tone += l - 0.004; n++; }
    L[g] = Math.log2(l); A[g] = Math.log2(r / gg); B[g] = Math.log2(b / gg);
  }
  return { L, A, B, tone: tone / n };
}

const Y0 = Math.floor(GH * 0.15), Y1 = Math.floor(GH * 0.8);

function spread(d: Float32Array) {
  const v = d.slice(Y0 * GW, Y1 * GW).sort();
  return (v[Math.floor(v.length * 0.9)] - v[Math.floor(v.length * 0.1)]) / 2.56;
}
const less = (a: Float32Array, b: Float32Array) => { const o = new Float32Array(a.length); for (let i = 0; i < a.length; i++) o[i] = a[i] - b[i]; return o; };

function woven(d: Float32Array) {
  const W = 16, row = new Float32Array(W), col = new Float32Array(W); let got = 0, all = 0;
  for (let y0 = Y0; y0 + W <= Y1; y0 += W / 2) for (let x0 = 0; x0 < GW; x0 += W / 2) {
    row.fill(0); col.fill(0); let m = 0, e = 0;
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) { const v = d[(y0 + y) * GW + ((x0 + x) % GW)]; row[y] += v / W; col[x] += v / W; m += v / (W * W); e += (v * v) / (W * W); }
    e -= m * m; if (e < 1e-4) continue;
    let k = 0; for (let i = 0; i < W; i++) k += ((row[i] - m) ** 2 + (col[i] - m) ** 2) / W;
    got += k; all += e;
  }
  return all > 0 ? Math.min(1, got / all) : 0;
}

const EASY = 0.05, SLOPE = 0.04;

const lum3 = (c: readonly number[]) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
function toward(sh: Sheet, pattern: number): { gain: [number, number, number]; match: number } {
  const B = sh.body, none = { gain: [1, 1, 1] as [number, number, number], match: 1 };
  if (!B?.torso) return none;
  const a = lum3(B.sleeve), b = lum3(B.torso);
  if (a < 0.005 || b < 0.005) return none;
  const ratio = b / a, hue = [0, 1, 2].map((c) => (B.torso![c] / b) / Math.max(B.sleeve[c] / a, 1e-3));
  const off = Math.max(...hue.map((h) => Math.abs(Math.log2(Math.max(h, 1e-3)))));
  const k = sm(0.35, 0.15, off) * sm(0.7, 0.4, Math.abs(Math.log2(ratio))) * (1 - 0.5 * pattern);
  const match = 1 + (Math.max(0.9, Math.min(1.15, ratio)) - 1) * k;
  return { gain: hue.map((h) => 1 + (Math.max(0.94, Math.min(1.06, h)) - 1) * k) as [number, number, number], match };
}

function read(sh: Sheet) {
  const { L, A, B, tone } = grid(sh.rgb);
  const d = less(L, blur(L, GW, GH, 6)), contrast = spread(d);
  let r = 0, n = 0;
  for (let y = Y0 * 4; y < Y1 * 4; y += 3) for (let x = 0; x < SW; x += 3) { const o = (y * SW + x) * 3, u = sh.bump[o] / 127.5 - 1, v = sh.bump[o + 1] / 127.5 - 1; r += u * u + v * v; n++; }
  const relief = Math.sqrt(r / n);
  let pattern = 0;
  if (contrast >= 0.08) {
    const hue = Math.hypot(spread(less(A, blur(A, GW, GH, 6))), spread(less(B, blur(B, GW, GH, 6))));
    pattern = Math.max(sm(0.25, 0.35, contrast), sm(0.12, 0.22, hue), sm(0.6, 0.75, woven(d)) * sm(0.1, 0.18, contrast));
  }
  const left = contrast > EASY ? 1 - (1 - Math.max(0.35, (EASY / contrast) ** 1.1)) * (1 - pattern) : 1, keep = left > 0.92 ? 1 : left;
  const own = relief > SLOPE ? Math.max(0.55, (SLOPE / relief) ** 0.7) : 1;
  const busy = Math.max(0.7 * sm(0.04, 0.12, relief), sm(0.06, 0.14, contrast) * (1 - pattern));
  const folds = (1 - 0.3 * busy) * (1 - 0.3 * pattern);
  const soft = Math.min(1, 0.5 + 0.5 * busy + 0.2 * pattern);
  const G: Grain = { contrast, relief, pattern, busy, keep, own, folds, soft, ...toward(sh, pattern), tone };
  return { G, L };
}

export const measure = (sh: Sheet): Grain => read(sh).G;

const XI = new Int32Array(SW), XJ = new Int32Array(SW), XU = new Float32Array(SW);
for (let x = 0; x < SW; x++) { const f = (x + 0.5) / 4 - 0.5, i = Math.floor(f); XI[x] = (i + GW) % GW; XJ[x] = (i + 1 + GW) % GW; XU[x] = f - i; }
function spreadRow(F: Float32Array, y: number, out: Float32Array, by = 1) {
  const f = Math.max(0, Math.min(GH - 1.001, (y + 0.5) / 4 - 0.5)), j = Math.floor(f), v = f - j, a = j * GW, b = a + GW;
  for (let x = 0; x < SW; x += by) {
    const i = XI[x], k = XJ[x], u = XU[x], p = F[a + i] + (F[b + i] - F[a + i]) * v, q = F[a + k] + (F[b + k] - F[a + k]) * v;
    out[x] = p + (q - p) * u;
  }
  return out;
}

function evenCuff(rgb: Uint8Array, k: number) {
  const rows = Math.floor(SH * 0.14), M = new Float32Array(rows * 3), pick = new Float32Array(SW / 8), mid = [0, 0, 0];
  const key = (o: number) => rgb[o] * 0.3 + rgb[o + 1] * 0.6 + rgb[o + 2] * 0.1;
  for (let y = 0; y < rows; y++) {
    const o0 = y * SW * 3;
    for (let i = 0; i < pick.length; i++) pick[i] = key(o0 + i * 24);
    pick.sort();
    const lo = pick[(pick.length * 0.35) | 0], hi = pick[(pick.length * 0.65) | 0]; let n = 0;
    for (let i = 0; i < pick.length; i++) {
      const o = o0 + i * 24, v = key(o);
      if (v < lo || v > hi) continue;
      n++; for (let c = 0; c < 3; c++) M[y * 3 + c] += LIN[rgb[o + c]];
    }
    for (let c = 0; c < 3; c++) M[y * 3 + c] /= n || 1;
  }
  for (let y = 0; y < rows; y++) {
    const w = k * (1 - sm(0.07, 0.14, y / SH));
    for (let c = 0; c < 3; c++) { let s = 0; for (let q = -4; q <= 4; q++) s += M[Math.max(0, Math.min(rows - 1, y + q)) * 3 + c]; mid[c] = s / 9; }
    const ml = 0.2126 * mid[0] + 0.7152 * mid[1] + 0.0722 * mid[2] + 0.002;
    for (let x = 0, o = y * SW * 3; x < SW; x++, o += 3) {
      const r = LIN[rgb[o]], g = LIN[rgb[o + 1]], b = LIN[rgb[o + 2]], l = 0.2126 * r + 0.7152 * g + 0.0722 * b + 0.002;
      const t = ml * Math.max(0.85, Math.min(1.15, l / ml)) / ml;
      rgb[o] = srgb(r + (mid[0] * t - r) * w); rgb[o + 1] = srgb(g + (mid[1] * t - g) * w); rgb[o + 2] = srgb(b + (mid[2] * t - b) * w);
    }
  }
}

export function calm(sh: Sheet): Grain {
  const { G, L } = read(sh);
  const cut = 1 - G.keep, ease = Math.max(cut, 0.6 * G.busy), { rgb, bump } = sh;
  if (ease < 0.08) return G;
  const row = new Float32Array(SW), row2 = new Float32Array(SW);
  if (cut >= 0.08) {
    const d = less(L, blur(L, GW, GH, 10));
    for (let g = 0; g < GN; g++) {
      const dev = Math.max(-1.5, Math.min(1.5, d[g]));
      d[g] = 2 ** (-cut * sm(0.06, 0.14, ((g / GW) | 0) / GH) * (0.6 + 0.4 * sm(0.03, 0.2, Math.abs(dev))) * dev);
    }
    for (let y = Math.floor(SH * 0.06); y < SH; y++) {
      spreadRow(d, y, row);
      for (let x = 0, o = y * SW * 3; x < SW; x++, o += 3) {
        const k = row[x];
        rgb[o] = srgb(LIN[rgb[o]] * k); rgb[o + 1] = srgb(LIN[rgb[o + 1]] * k); rgb[o + 2] = srgb(LIN[rgb[o + 2]] * k);
      }
    }
  }
  if (cut >= 0.2) evenCuff(rgb, Math.min(0.9, cut * 1.4));
  const O = new Float32Array(GN), U = new Float32Array(GN), V = new Float32Array(GN);
  for (let y = 0; y < SH; y += 2) for (let x = 0; x < SW; x += 2) {
    const o = (y * SW + x) * 3, g = (y >> 2) * GW + (x >> 2);
    U[g] += bump[o] / 4; V[g] += bump[o + 1] / 4; O[g] += bump[o + 2] / 4;
  }
  const OB = blur(O, GW, GH, 8), UB = blur(U, GW, GH, 1), VB = blur(V, GW, GH, 1), row3 = new Float32Array(SW);
  const hold = 1 - ease, soften = 0.6 * G.busy, steep = G.busy / 1600;
  const hem = (1 - G.pattern) * G.busy * 0.85;
  for (let y = 0; y < SH; y += 2) {
    const flat = 1 - hem * (1 - sm(0.04, 0.12, y / SH));
    spreadRow(OB, y, row, 2); spreadRow(UB, y, row2, 2); spreadRow(VB, y, row3, 2);
    for (let x = 0, o = y * SW * 3; x < SW; x += 2, o += 6) {
      const ob = row[x], q = o + SW * 3;
      const u0 = (bump[o] + bump[q + 3]) * 0.5, v0 = (bump[o + 1] + bump[q + 4]) * 0.5, w0 = (bump[o + 2] + bump[q + 5]) * 0.5;
      const u = u0 + (row2[x] - u0) * soften - 127.5, v = v0 + (row3[x] - v0) * soften - 127.5;
      const lim = flat / Math.sqrt(1 + steep * (u * u + v * v));
      const val = ob + (w0 - ob) * hold + (ob < 215 ? 215 - ob : 0) * ease + 0.5;
      const ru = (128 + u * lim) | 0, rv = (128 + v * lim) | 0, rw = val < 0 ? 0 : val > 255 ? 255 : val | 0;
      bump[o] = bump[o + 3] = bump[q] = bump[q + 3] = ru;
      bump[o + 1] = bump[o + 4] = bump[q + 1] = bump[q + 4] = rv;
      bump[o + 2] = bump[o + 5] = bump[q + 2] = bump[q + 5] = rw;
    }
  }
  return G;
}
