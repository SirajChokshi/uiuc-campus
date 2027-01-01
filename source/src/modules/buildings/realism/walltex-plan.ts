import type { AssetEntry } from '../../../core/assets.ts';
import type { Quality } from '../../../core/types.ts';
import { withWhole, type Indices } from './mf-lean-indices.ts';

export interface WallBudget { tiers: { size: number; slots: number }[]; reach: number }
export const WALL_BUDGET: Partial<Record<Quality, WallBudget>> = {
  high: { tiers: [{ size: 2048, slots: 1 }, { size: 1024, slots: 4 }], reach: 16 },
  ultra: { tiers: [{ size: 2048, slots: 2 }, { size: 1024, slots: 6 }], reach: 24 },
};
export const tileBytes = (size: number) => Math.round(((size * size * 4) / 3) * 4);


const NAMES = {
  color: ['basecolor', 'base_color', 'baseColor', 'albedo', 'diffuse', 'color', 'diff'],
  normal: ['normal', 'normal_gl', 'nor_gl', 'normalgl', 'nor'],
  orm: ['orm', 'arm', 'occlusionRoughnessMetallic', 'metallicRoughness'],
  ao: ['ao', 'occlusion'],
};
const pick = (m: Record<string, string> | undefined, names: string[]) => (m ? names.map((k) => m[k]).find((v) => typeof v === 'string') : undefined);
const levels = (e: AssetEntry) => (e.lods ?? []).filter((l) => l.resolution && pick(l.maps, NAMES.color)).sort((a, b) => a.resolution! - b.resolution!);

export function largest(e: AssetEntry) {
  const top = levels(e).at(-1)?.resolution ?? 0;
  return top > 0 ? 2 ** Math.floor(Math.log2(top)) : 0;
}

export function filesFor(e: AssetEntry, size: number) {
  const L = levels(e), at = (n: number) => (L.find((l) => l.resolution! >= n) ?? L.at(-1))?.maps, a = at(size), o = at(size / 2);
  if (!a) return undefined;
  return { color: pick(a, NAMES.color)!, normal: pick(a, NAMES.normal), ao: pick(o, NAMES.orm) ?? pick(o, NAMES.ao), directX: /directx|dx/i.test(String(e.extra?.normal_convention ?? '')) };
}


export interface Patches {
  p: Float32Array;
  slice: Uint16Array;
  ref: Int32Array;
  f: Float32Array;
  fslice: Uint16Array;
  fref: Int32Array;
  gaps: boolean;
}
const PATCH = 8, FACE = 11, CELL = 4;

export function gather(f: Float32Array, stride: number, c: Uint8Array, idx: ArrayLike<number>, cover: (style: number) => number, whole?: Indices): Patches {
  if (whole) {
    const P = withWhole(whole, (all) => gather(f, stride, c, all, cover));
    P.gaps = false;
    return P;
  }
  let gaps = false;
  const out: number[] = [], slices: number[] = [], refs: number[] = [], cells = new Map<number, number>(), big: number[] = [], bslice: number[] = [], bref: number[] = [];
  for (let i = 0; i + 2 < idx.length; i += 3) {
    const v = idx[i];
    if (v === idx[i + 1]) { gaps = true; continue; }
    const s = c[v * 4 + 3];
    const A = v * stride, B = idx[i + 1] * stride, C = idx[i + 2] * stride;
    const ax = f[A], ay = f[A + 1], az = f[A + 2], ux = f[B] - ax, uy = f[B + 1] - ay, uz = f[B + 2] - az, wx = f[C] - ax, wy = f[C + 1] - ay, wz = f[C + 2] - az;
    const ex = uy * wz - uz * wy, ey = uz * wx - ux * wz, ez = ux * wy - uy * wx, l = Math.sqrt(ex * ex + ey * ey + ez * ez);
    if (l < 0.1) continue;
    let nx = ex / l, ny = ey / l, nz = ez / l;
    if (nx * f[A + 3] + ny * f[A + 4] + nz * f[A + 5] < 0) { nx = -nx; ny = -ny; nz = -nz; }
    const style = f[A + 9], area = (l / 2) * (style > 0 ? cover(style) : 1);
    if (area <= 0.03) continue;
    const x = ax + (ux + wx) / 3, y = ay + (uy + wy) / 3, z = az + (uz + wz) / 3;
    const ext = Math.max(ux * ux + uy * uy + uz * uz, wx * wx + wy * wy + wz * wz, (ux - wx) ** 2 + (uy - wy) ** 2 + (uz - wz) ** 2);
    if (ext > 36 && area > 1) {
      const o = (ex * nx + ey * ny + ez * nz) > 0;
      if (o) big.push(ax, ay, az, ux, uy, uz, wx, wy, wz, area, Math.sqrt(ext)); else big.push(ax, ay, az, wx, wy, wz, ux, uy, uz, area, Math.sqrt(ext));
      bslice.push(s); bref.push(i);
      continue;
    }
    const side = Math.abs(ny) > 0.7 ? (ny > 0 ? 4 : 5) : Math.abs(nx) > Math.abs(nz) ? (nx > 0 ? 0 : 1) : nz > 0 ? 2 : 3;
    const key = ((((Math.floor(x / CELL) & 4095) * 4096 + (Math.floor(z / CELL) & 4095)) * 64 + (Math.floor(y / CELL) & 63)) * 256 + s) * 8 + side;
    let at = cells.get(key);
    if (at === undefined) { cells.set(key, (at = slices.length)); out.push(0, 0, 0, 0, 0, 0, 0, CELL * 0.5); slices.push(s); refs.push(i); }
    const o = at * PATCH;
    out[o] += x * area; out[o + 1] += y * area; out[o + 2] += z * area; out[o + 3] += nx * area; out[o + 4] += ny * area; out[o + 5] += nz * area; out[o + 6] += area;
  }
  const p = Float32Array.from(out);
  for (let o = 0; o < p.length; o += PATCH) {
    const a = p[o + 6], l = Math.hypot(p[o + 3], p[o + 4], p[o + 5]) || 1;
    for (let j = 0; j < 3; j++) { p[o + j] /= a; p[o + 3 + j] /= l; }
  }
  return { p, slice: Uint16Array.from(slices), ref: Int32Array.from(refs), f: Float32Array.from(big), fslice: Uint16Array.from(bslice), fref: Int32Array.from(bref), gaps };
}

export interface Eye { x: number; y: number; z: number;   dir: [number, number, number] | null }
export interface Demand { score: Float32Array; dist: Float32Array }
export const demand = (n: number): Demand => ({ score: new Float32Array(n), dist: new Float32Array(n).fill(Infinity) });

function offer(d: Demand, eye: Eye, s: number, x: number, y: number, z: number, near: number, face: number, area: number, slack: number) {
  const l = Math.sqrt(x * x + y * y + z * z) || 1e-3;
  let w = (area * Math.max(0.15, face / l)) / ((near + 2) * (near + 2));
  const dir = eye.dir;
  if (dir && l > 0.5) { const ahead = (x * dir[0] + y * dir[1] + z * dir[2] + slack) / l; if (ahead < 0.45) w *= ahead < 0 ? 0.15 : 0.4; }
  d.score[s] += w;
  if (near < d.dist[s]) d.dist[s] = near;
}

export function look(P: Patches, idx: ArrayLike<number>, eye: Eye, reach: number, d: Demand, sliceOf: ArrayLike<number>) {
  const { p, f } = P, lim = reach + CELL;
  for (let i = 0, o = 0; i < P.slice.length; i++, o += PATCH) {
    const s = sliceOf[P.slice[i]], x = p[o] - eye.x, z = p[o + 2] - eye.z;
    if (s < 0 || x > lim || x < -lim || z > lim || z < -lim) continue;
    const y = p[o + 1] - eye.y, r = p[o + 7], near = Math.max(0, Math.sqrt(x * x + y * y + z * z) - r), face = -(x * p[o + 3] + y * p[o + 4] + z * p[o + 5]);
    if (near > reach || face < -0.3 || idx[P.ref[i]] === idx[P.ref[i] + 1]) continue;
    offer(d, eye, s, x, y, z, near, face, p[o + 6], r);
  }
  for (let i = 0, o = 0; i < P.fslice.length; i++, o += FACE) {
    const s = sliceOf[P.fslice[i]], lim2 = reach + f[o + 10], x = eye.x - f[o], z = eye.z - f[o + 2];
    if (s < 0 || x > lim2 || x < -lim2 || z > lim2 || z < -lim2) continue;
    const y = eye.y - f[o + 1], ux = f[o + 3], uy = f[o + 4], uz = f[o + 5], wx = f[o + 6], wy = f[o + 7], wz = f[o + 8];
    const ex = uy * wz - uz * wy, ey = uz * wx - ux * wz, ez = ux * wy - uy * wx, g = ex * ex + ey * ey + ez * ez, l = Math.sqrt(g);
    const face = (x * ex + y * ey + z * ez) / l;
    if (face < -0.3 || face > reach || idx[P.fref[i]] === idx[P.fref[i] + 1]) continue;
    let a = ((z * wx - x * wz) * ey + (y * wz - z * wy) * ex + (x * wy - y * wx) * ez) / g;
    let b = ((uz * x - ux * z) * ey + (uy * z - uz * y) * ex + (ux * y - uy * x) * ez) / g;
    if (a < 0 || b < 0 || a + b > 1) {
      const uu = ux * ux + uy * uy + uz * uz, ww = wx * wx + wy * wy + wz * wz, uw = ux * wx + uy * wy + uz * wz, xu = a * uu + b * uw, xw = a * uw + b * ww;
      const one = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);
      let best = Infinity, ba = 0, bb = 0;
      const tryAt = (p: number, q: number) => { const e = p * p * uu + q * q * ww + 2 * p * q * uw - 2 * (p * xu + q * xw); if (e < best) { best = e; ba = p; bb = q; } };
      tryAt(one(xu / uu), 0); tryAt(0, one(xw / ww));
      const t = one((xw - xu - uw + uu) / (uu + ww - 2 * uw));
      tryAt(1 - t, t);
      a = ba; b = bb;
    }
    const qx = ux * a + wx * b - x, qy = uy * a + wy * b - y, qz = uz * a + wz * b - z, near = Math.sqrt(qx * qx + qy * qy + qz * qz);
    if (near > reach) continue;
    const m = Math.min(0.5, 3 / f[o + 10]), cx = (ux + wx) / 3 - x - qx, cy = (uy + wy) / 3 - y - qy, cz = (uz + wz) / 3 - z - qz;
    offer(d, eye, s, qx + cx * m, qy + cy * m, qz + cz * m, near, face, Math.min(f[o + 9], 3 * (near + 4) ** 2), 1.5);
  }
}


export const texelsWanted = (tile: number, dist: number, pixel: number) => tile / (Math.max(dist, 0.5) * pixel);

export interface Bid { slice: number; score: number; want: number; max: number; now: number }

const LEAST = 0.05;

export function assign(bids: Bid[], tiers: WallBudget['tiers'], base: number): Map<number, number> {
  const out = new Map<number, number>();
  let open = bids.filter((b) => b.want > base * (b.now ? 0.5 : 0.7) && b.score > LEAST * (b.now ? 0.4 : 1))
    .map((b) => ({ b, v: b.score * (b.now ? 1.6 : 1) })).sort((p, q) => q.v - p.v);
  const sorted = [...tiers].sort((a, b) => b.size - a.size);
  sorted.forEach((t, i) => {
    const lower = sorted[i + 1]?.size ?? base;
    let fits = open.filter(({ b }) => b.max >= t.size);
    if (lower !== base) {
      const gain = ({ b, v }: (typeof open)[number]) => v * Math.min(2.5, b.want / lower) ** 2 * (b.now >= t.size ? 1.5 : 1);
      fits = fits.filter(({ b }) => b.want > lower * (b.now >= t.size ? 0.6 : 0.8)).sort((p, q) => gain(q) - gain(p));
    }
    const taken = new Set(fits.slice(0, t.slots));
    for (const { b } of taken) out.set(b.slice, t.size);
    open = open.filter((o) => !taken.has(o));
  });
  return out;
}
