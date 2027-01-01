import type { Mip, Pixels } from '../pixels.ts';

export interface Relief { max: number; scale: number; ao?: number; rough?: number }

export function packRelief(r: Relief, bump?: Pixels, ao?: Pixels, rough?: Pixels): Mip[] {
  const first = (bump ?? ao ?? rough)!;
  let w = first.w, h = first.h;
  for (const p of [ao, rough]) if (p && p.w * p.h > w * h) { w = p.w; h = p.h; }
  const data = new Uint8Array(w * h * 4);
  const at = (p: Pixels, x: number, y: number) => (((y * p.h) / h | 0) * p.w + ((x * p.w) / w | 0)) * 4;
  const keep = r.ao ?? 1, k = Math.min(3, Math.max(0, r.scale));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = (y * w + x) * 4;
    let nx = 0, ny = 0;
    if (bump) {
      const i = at(bump, x, y), d = bump.data;
      if ((d[i] | d[i + 1] | d[i + 2]) !== 0 && d[i + 3] > 0) {
        nx = (d[i] / 127.5 - 1) * k; ny = (d[i + 1] / 127.5 - 1) * k;
        const l = Math.sqrt(nx * nx + ny * ny);
        if (l > 0.97) { nx *= 0.97 / l; ny *= 0.97 / l; }
      }
    }
    data[o] = Math.round((nx + 1) * 127.5); data[o + 1] = Math.round((ny + 1) * 127.5);
    data[o + 2] = ao ? Math.round(255 + (ao.data[at(ao, x, y)] - 255) * keep) : 255;
    data[o + 3] = rough && r.rough !== undefined ? Math.round(Math.min(1, Math.max(0.05, (rough.data[at(rough, x, y) + 1] / 255) * r.rough)) * 255) : 255;
  }
  return [{ data, width: w, height: h }];
}

export const CAVITY = 0.6;
const MOST = 1.3;
const SAMPLES = 4000, EDGE = 256;

export function occlusionOf({ data, width, height }: Mip): Pixels {
  const w = Math.min(EDGE, width), h = Math.min(EDGE, height), out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = Math.floor(((y + 0.5) * height) / h) * width;
    for (let x = 0; x < w; x++) out[y * w + x] = data[(row + Math.floor(((x + 0.5) * width) / w)) * 4 + 2];
  }
  return { w, h, data: out };
}

export interface Cover { w: number; h: number; bits: Uint8Array }
export function coverOf({ w, h, data }: Pixels): Cover {
  const bits = new Uint8Array((w * h + 7) >> 3);
  for (let i = 0; i < w * h; i++) if (data[i * 4 + 3] >= 128) bits[i >> 3] |= 1 << (i & 7);
  return { w, h, bits };
}

type Arr = ArrayLike<number>;
const cell = (v: number, n: number) => Math.min(n - 1, ((v >= 0 && v < 1 ? v : v - Math.floor(v)) * n) | 0);

export function cavityGain(open: Pixels, at: { pos: Arr; uv: Arr; tint: Arr; idx: Arr }, mask?: Pixels | Cover | null) {
  const { pos: P, uv: U, tint: T, idx: I } = at, tris = Math.floor(I.length / 3), count = Math.min(SAMPLES, tris * 8);
  const cut = mask && ('bits' in mask || mask.data.length >= mask.w * mask.h * 4) ? mask : null;
  const bare = (i: number) => ('bits' in cut! ? !(cut.bits[i >> 3] & (1 << (i & 7))) : cut!.data[i * 4 + 3] < 128);
  let sum = 0, total = 0, seed = 4321;
  const rnd = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let j = 0; j < count; j++) {
    const k = Math.floor(((j + rnd()) / count) * tris) * 3, a = I[k], b = I[k + 1], c = I[k + 2];
    if (T[a * 4 + 3] < 0) continue;
    let p = rnd(), q = rnd();
    if (p + q > 1) { p = 1 - p; q = 1 - q; }
    const r = 1 - p - q, u = U[a * 2] * p + U[b * 2] * q + U[c * 2] * r, v = U[a * 2 + 1] * p + U[b * 2 + 1] * q + U[c * 2 + 1] * r;
    if (cut && bare(cell(v, cut.h) * cut.w + cell(u, cut.w))) continue;
    const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2], vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
    const area = Math.sqrt((uy * vz - uz * vy) ** 2 + (uz * vx - ux * vz) ** 2 + (ux * vy - uy * vx) ** 2);
    sum += area * open.data[cell(v, open.h) * open.w + cell(u, open.w)];
    total += area;
  }
  return total > 0 ? Math.min(MOST, 1 / (1 - CAVITY + (CAVITY * sum) / total / 255)) : 1;
}
