import { dirOf, luminance as lum, type V3 } from './catalog.ts';

export const MASK_W = 256, MASK_H = 64;

const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const pct = (a: number[], p: number) => { a.sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(a.length * p))] ?? 0; };

export function cloudMask(rgb: Float32Array, w: number, h: number, cover: number, sun: V3 | null, seen: boolean): Uint8Array {
  const N = MASK_W * MASK_H, out = new Uint8Array(N);
  if (cover < 0.1) return out.fill(255);
  if (cover > 0.95) return out;
  const L = new Float32Array(N), B = new Float32Array(N);
  for (let j = 0; j < MASK_H; j++) for (let i = 0; i < MASK_W; i++) {
    const x0 = Math.floor((i * w) / MASK_W), x1 = Math.max(x0 + 1, Math.floor(((i + 1) * w) / MASK_W));
    const y0 = Math.floor(h / 2 + (j * h) / 2 / MASK_H), y1 = Math.max(y0 + 1, Math.floor(h / 2 + ((j + 1) * h) / 2 / MASK_H));
    let r = 0, g = 0, b = 0;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const o = (y * w + x) * 3; r += rgb[o]; g += rgb[o + 1]; b += rgb[o + 2]; }
    const k = j * MASK_W + i, n = (x1 - x0) * (y1 - y0);
    L[k] = Math.max(lum(r, g, b) / n, 1e-5); B[k] = (b - r) / Math.max(b + r, 1e-9);
  }
  const toward = new Float32Array(N);
  for (let j = 0; j < MASK_H; j++) for (let i = 0; i < MASK_W; i++) {
    const d = dirOf((i + 0.5) / MASK_W, 0.5 + (0.5 * (j + 0.5)) / MASK_H);
    toward[j * MASK_W + i] = sun ? d[0] * sun[0] + d[1] * sun[1] + d[2] * sun[2] : 0;
  }

  const BANDS = 8, SECT = 2;
  const refB = new Float32Array(BANDS * SECT), refL = new Float32Array(BANDS * SECT);
  for (let jb = 0; jb < BANDS; jb++) for (let s = 0; s < SECT; s++) {
    const cells: number[] = [];
    for (let j = (jb * MASK_H) / BANDS; j < ((jb + 1) * MASK_H) / BANDS; j++) for (let i = 0; i < MASK_W; i++) {
      const k = j * MASK_W + i;
      if ((toward[k] > 0.75 ? 1 : 0) === s) cells.push(k);
    }
    if (cells.length < 12) { refB[jb * SECT + s] = NaN; refL[jb * SECT + s] = NaN; continue; }
    const clear = pct(cells.map((k) => B[k]), 0.92);
    refB[jb * SECT + s] = clear;
    refL[jb * SECT + s] = pct(cells.filter((k) => B[k] >= clear - 0.04).map((k) => L[k]), 0.5);
  }
  for (let jb = 0; jb < BANDS; jb++) if (Number.isNaN(refB[jb * 2 + 1])) { refB[jb * 2 + 1] = refB[jb * 2]; refL[jb * 2 + 1] = refL[jb * 2]; }
  const ref = (R: Float32Array, j: number, near: number) => {
    const f = Math.min(BANDS - 1, Math.max(0, ((j + 0.5) / MASK_H) * BANDS - 0.5)), a = Math.min(BANDS - 2, Math.floor(f)), t = f - a;
    const at = (s: number) => R[a * 2 + s] * (1 - t) + R[a * 2 + 2 + s] * t;
    return at(0) + (at(1) - at(0)) * near;
  };

  const at = (i: number, j: number) => Math.min(MASK_H - 1, Math.max(0, j)) * MASK_W + ((i + MASK_W) % MASK_W);


  const RING = 0.04, RINGS = 18, ang = (k: number) => Math.acos(Math.max(-1, Math.min(1, toward[k])));
  const ring = new Float32Array(RINGS);
  if (sun) {
    const bins: number[][] = Array.from({ length: RINGS }, () => []);
    for (let k = MASK_W; k < N; k++) if (toward[k] > 0.7) { const r = Math.floor(ang(k) / RING); if (r < RINGS) bins[r].push(L[k]); }
    let last = 0;
    for (let r = RINGS - 1; r >= 0; r--) ring[r] = last = bins[r].length > 2 ? pct(bins[r], seen ? 0.3 : 0.6) : last;
    for (let r = 1; r < RINGS; r++) if (!ring[r]) ring[r] = ring[r - 1];
  }

  const raw = new Float32Array(N);
  for (let j = 0; j < MASK_H; j++) for (let i = 0; i < MASK_W; i++) {
    const k = j * MASK_W + i, near = ss(0.6, 0.85, toward[k]);
    const rb = ref(refB, j, near), rl = Math.max(ref(refL, j, near), 1e-5);
    const trust = ss(0.02, 0.2, rb);
    const grey = ss(0.25, 0.8, (rb - B[k]) / Math.max(rb + 0.05, 0.12));
    const q = L[k] / rl;
    let cloud = trust * Math.max(grey, 0.8 * Math.max(ss(1.6, 3, q), ss(0.65, 0.35, q))) + (1 - trust) * ss(0.8, 0.5, q);
    if (sun && near > 0) {
      const a = ang(k), f = Math.min(RINGS - 1.001, Math.max(0, a / RING - 0.5)), r = Math.floor(f);
      const glow = ring[r] + (ring[r + 1] - ring[r]) * (f - r), dim = L[k] / Math.max(glow, 1e-5);
      const shade = ss(0.85, 0.5, dim);
      const here = seen ? Math.max(shade, grey * trust * 0.8 * ss(0.1, 0.35, a)) : Math.max(shade, 0.5 * cloud * (1 - ss(0.6, 1.1, dim)));
      cloud += (here - cloud) * (1 - ss(0.3, 0.6, a));
      if (seen) cloud *= ss(0.03, 0.08, a);
    }
    raw[k] = 1 - cloud;
  }
  for (let j = 0; j < MASK_H; j++) for (let i = 0; i < MASK_W; i++) {
    const v = (raw[at(i, j)] * 4 + raw[at(i - 1, j)] + raw[at(i + 1, j)] + raw[at(i, j - 1)] + raw[at(i, j + 1)]) / 8;
    out[j * MASK_W + i] = Math.round(v * 255);
  }
  return out;
}

export function openAt(mask: Uint8Array, u: number, el: number): number {
  if (!mask.length) return 1;
  const x = (u - Math.floor(u)) * MASK_W - 0.5, y = Math.min(MASK_H - 1, Math.max(0, (el / (Math.PI / 2)) * MASK_H - 0.5));
  const i = Math.floor(x), j = Math.min(MASK_H - 2, Math.floor(y)), fx = x - i, fy = y - j;
  const g = (a: number, b: number) => mask[b * MASK_W + ((a + MASK_W) % MASK_W)];
  return ((g(i, j) * (1 - fx) + g(i + 1, j) * fx) * (1 - fy) + (g(i, j + 1) * (1 - fx) + g(i + 1, j + 1) * fx) * fy) / 255;
}

export function openAround(mask: Uint8Array, u: number, el: number, r = 0.02): number {
  const du = r / (2 * Math.PI) / Math.max(0.3, Math.cos(el));
  return (2 * openAt(mask, u, el) + openAt(mask, u - du, el) + openAt(mask, u + du, el) + openAt(mask, u, el - r) + openAt(mask, u, el + r)) / 6;
}

const FIELD_W = 32, FIELD_H = 12;

export interface ClearSky { level: number; blue: number; bright: number; at(u: number, v: number): number }

export function clearSky(rgb: Float32Array, w: number, h: number, mask: Uint8Array, cover: number): ClearSky | null {
  if (cover > 0.95) return null;
  const W = FIELD_W, H = FIELD_H, n = W * H, sx = Math.max(1, Math.min(8, Math.floor(w / W))), sy = Math.max(1, Math.min(4, Math.floor(h / 2 / H)));
  const num = new Float64Array(n), den = new Float64Array(n), picks: { l: number; b: number }[] = [];
  type Cell = { l: number; b: number; rank: number };
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const cells: Cell[] = [];
    for (let y = 0; y < sy; y++) for (let x = 0; x < sx; x++) {
      const u = (i + (x + 0.5) / sx) / W, v = (j + (y + 0.5) / sy) / H;
      const o = (Math.min(h - 1, Math.floor(h / 2 + (v * h) / 2)) * w + Math.floor(u * w)) * 3;
      const l = Math.max(lum(rgb[o], rgb[o + 1], rgb[o + 2]), 1e-4), b = (rgb[o + 2] - rgb[o]) / l;
      cells.push({ l, b, rank: openAt(mask, u, (v * Math.PI) / 2) + 0.15 * Math.min(3, Math.max(0, b)) });
    }
    cells.sort((p, q) => q.rank - p.rank);
    const best = cells.slice(0, Math.max(1, cells.length >> 2)).sort((p, q) => p.l - q.l), c = best[best.length >> 1];
    if (c.b < 0.15) continue;
    const k = j * W + i, wt = ss(0.4, 0.9, c.rank) + 1e-3;
    num[k] = Math.log(c.l) * wt; den[k] = wt;
    if (j >= 2 && j < H - 1) picks.push(c);
  }
  if (picks.length < n / 8) return null;
  picks.sort((p, q) => q.b - p.b);
  const top = picks.slice(0, Math.max(1, picks.length >> 1)), blue = pct(top.map((c) => c.b), 0.5), level = pct(top.map((c) => c.l), 0.5);
  if (blue < 0.4) return null;

  const field = new Float32Array(n), floor = 0.02;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    let a = Math.log(level) * floor, d = floor;
    for (let dj = -3; dj <= 3; dj++) for (let di = -5; di <= 5; di++) {
      const jj = j + dj;
      if (jj < 0 || jj >= H) continue;
      const k = jj * W + ((i + di + W) % W), g = Math.exp(-(di * di) / 5 - (dj * dj) / 1.5);
      a += num[k] * g; d += den[k] * g;
    }
    field[j * W + i] = Math.exp(a / d);
  }
  const at = (u: number, v: number) => {
    const x = u * W - 0.5, y = Math.min(H - 1.001, Math.max(0, (v - 0.5) * 2 * H - 0.5)), i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
    const i0 = ((i % W) + W) % W, i1 = (i0 + 1) % W, r0 = j * W, r1 = r0 + W;
    return (field[r0 + i0] * (1 - fx) + field[r0 + i1] * fx) * (1 - fy) + (field[r1 + i0] * (1 - fx) + field[r1 + i1] * fx) * fy;
  };
  const ratios: number[] = [];
  for (let j = 4; j < MASK_H - 6; j++) for (let i = 0; i < MASK_W; i += 2) {
    const u = (i + 0.5) / MASK_W, v = 0.5 + (0.5 * (j + 0.5)) / MASK_H, o = (Math.floor(v * h) * w + Math.floor(u * w)) * 3;
    ratios.push(lum(rgb[o], rgb[o + 1], rgb[o + 2]) / Math.max(at(u, v), 0.05));
  }
  return { level, blue, bright: pct(ratios, 0.93), at };
}

export function deckSky(rgb: Float32Array, w: number, h: number): ClearSky {
  const W = 8, H = 12, n = W * H, sum = new Float64Array(n), cnt = new Float64Array(n);
  const cells: [number, number, number][] = [];
  for (let j = 0; j < MASK_H; j++) for (let i = 0; i < MASK_W; i++) {
    const u = (i + 0.5) / MASK_W, v = (j + 0.5) / MASK_H, o = (Math.floor(h / 2 + (v * h) / 2) * w + Math.floor(u * w)) * 3;
    const l = Math.max(lum(rgb[o], rgb[o + 1], rgb[o + 2]), 1e-4), k = Math.floor(v * H) * W + Math.floor(u * W);
    sum[k] += l; cnt[k]++; cells.push([u, v, l]);
  }
  const field = new Float32Array(n);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    let a = 0, d = 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = 0; di < W; di++) {
      const jj = j + dj;
      if (jj < 0 || jj >= H) continue;
      const k = jj * W + ((i + di) % W), far = Math.min(di, W - di), g = Math.exp(-(far * far) / 12 - dj * dj * 1.5);
      a += (sum[k] / Math.max(cnt[k], 1)) * g; d += g;
    }
    field[j * W + i] = a / d;
  }
  const at = (u: number, v: number) => {
    const x = u * W - 0.5, y = Math.min(H - 1.001, Math.max(0, (v - 0.5) * 2 * H - 0.5)), i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
    const i0 = ((i % W) + W) % W, i1 = (i0 + 1) % W, r0 = j * W, r1 = r0 + W;
    return (field[r0 + i0] * (1 - fx) + field[r0 + i1] * fx) * (1 - fy) + (field[r1 + i0] * (1 - fx) + field[r1 + i1] * fx) * fy;
  };
  const ratios = cells.filter((c) => c[1] > 0.08).map(([u, v, l]) => l / at(u, 0.5 + v / 2));
  const level = pct(cells.map((c) => c[2]), 0.5);
  return { level, blue: 0, bright: pct(ratios, 0.9) / Math.max(pct(ratios, 0.1), 1e-3), at };
}
