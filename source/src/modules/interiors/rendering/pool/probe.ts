
import * as THREE from 'three/webgpu';
import type { Steps } from '../../hero-pace.ts';

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
export type RGB = [number, number, number];

export interface Pic { w: number; h: number; px: Float32Array; mean: RGB }

const LIN = Float32Array.from({ length: 256 }, (_, i) => (i <= 10 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4));
const RAW = Float32Array.from({ length: 256 }, (_, i) => i / 255);

export function readPic(t: THREE.Texture | null | undefined, edge: number, img = t?.image as CanvasImageSource & { width: number; height: number } | undefined): Pic | null {
  if (!t || !img?.width || !img.height || typeof document === 'undefined' || (t as THREE.CompressedTexture).isCompressedTexture) return null;
  try {
    const s = Math.min(1, edge / Math.max(img.width, img.height)), w = Math.max(1, Math.round(img.width * s)), h = Math.max(1, Math.round(img.height * s));
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const g = cv.getContext('2d', { willReadFrequently: true });
    if (!g) return null;
    g.imageSmoothingQuality = edge > 128 ? 'low' : 'medium';
    g.drawImage(img, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data, lut = t.colorSpace === THREE.SRGBColorSpace ? LIN : RAW, px = new Float32Array(w * h * 4), sum = [0, 0, 0, 0];
    for (let i = 0; i < d.length; i += 4) {
      const a = d[i + 3] / 255;
      for (let c = 0; c < 3; c++) { px[i + c] = lut[d[i + c]]; sum[c] += px[i + c] * a; }
      px[i + 3] = a; sum[3] += a;
    }
    const k = 1 / Math.max(sum[3], 1e-3);
    return { w, h, px, mean: [sum[0] * k, sum[1] * k, sum[2] * k] };
  } catch { return null; }
}

const texel = (p: Pic, u: number, v: number) => {
  u -= Math.floor(u); v -= Math.floor(v);
  return (Math.min(p.h - 1, (v * p.h) | 0) * p.w + Math.min(p.w - 1, (u * p.w) | 0)) * 4;
};

export interface Surface {
  mesh: THREE.Mesh;
  copies: THREE.Matrix4[] | null;
  color: RGB; map: Pic | null; mapXf: number[];
  lamps: Pic | null; day: Pic | null; channel: number; gain: [number, number];
  vertex: boolean; vertexDay: boolean;
  around: ((x: number, z: number) => { lamps: RGB; day: RGB }) | null;
  glow: RGB; skyGlow: RGB; glowMap: Pic | null;
  fill: number;
}

export const FACES: number[][][] = [
  [[1, 0, 0], [0, 0, 1], [0, 1, 0]], [[-1, 0, 0], [0, 0, -1], [0, 1, 0]],
  [[0, 0, 1], [-1, 0, 0], [0, 1, 0]], [[0, 0, -1], [1, 0, 0], [0, 1, 0]],
  [[0, 1, 0], [1, 0, 0], [0, 0, 1]],
];
export const GUTTER = 2;
export const reach = (n: number) => n / (n - 2 * GUTTER);
export const LOWEST = -0.35;

export interface Probe {
  n: number;
  lamps: Float32Array; day: Float32Array;
}

const NEAR = 0.3;
type Read = (i: number, c: number) => number;
type Item = { s: Surface; P: Float32Array; ix: ArrayLike<number> | undefined; T0?: Read; T1?: Read; C?: Read; B?: Read; D?: Read };

function reader(A: Attr): Read {
  const B = A as THREE.BufferAttribute;
  if (!(A as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute && !B.normalized && B.array instanceof Float32Array) { const a = B.array, k = B.itemSize; return (i, c) => a[i * k + c]; }
  return (i, c) => A.getComponent(i, c);
}

export function* drawProbe(list: Surface[], at: THREE.Vector3, n: number, hollow: THREE.Box3 | null = null): Steps<Probe> {
  const N = n * 2, area = N * N, total = area * 5, half = N / 2 / reach(n), floorRow = Math.max(0, Math.floor(N / 2 + LOWEST * half) - 2);
  const depth = new Float32Array(total), owner = new Int32Array(total).fill(-1), tri = new Int32Array(total), bu = new Float32Array(total), bv = new Float32Array(total);
  const items: Item[] = [];
  const clip = new Float64Array(15), poly = new Float64Array(25);
  const hx0 = hollow?.min.x ?? 0, hy0 = hollow?.min.y ?? 0, hz0 = hollow?.min.z ?? 0, hx1 = hollow?.max.x ?? -1, hy1 = hollow?.max.y ?? -1, hz1 = hollow?.max.z ?? -1;
  let work = 0;

  for (const s of list) {
    const g = s.mesh.geometry, A = g.attributes.position, ix = g.index?.array, nv = A.count, count = Math.floor((ix ? ix.length : nv) / 3), rd = reader(A);
    const lit = s.glow[0] + s.glow[1] + s.glow[2] > 0.5;
    const G = g.attributes, opt = (a: Attr | undefined) => (a ? reader(a) : undefined);
    const reads = { ix, T0: s.map || s.glowMap ? opt(G.uv) : undefined, T1: s.lamps ? opt(G[s.channel ? `uv${s.channel}` : 'uv']) : undefined,
      C: (s.mesh.material as THREE.MeshStandardMaterial).vertexColors ? opt(G.color) : undefined, B: s.vertex ? opt(G.bakelight) : undefined, D: s.vertexDay ? opt(G.skylight) : undefined };
    const mats = s.copies ?? [s.mesh.matrixWorld];
    for (let ci = 0; ci < mats.length; ci++) {
      const e = mats[ci].elements, P = new Float32Array(nv * 3);
      const ox = e[12] - at.x, oy = e[13] - at.y, oz = e[14] - at.z;
      for (let i = 0; i < nv; i++) {
        const x = rd(i, 0), y = rd(i, 1), z = rd(i, 2);
        P[i * 3] = e[0] * x + e[4] * y + e[8] * z + ox; P[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + oy; P[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + oz;
      }
      const id = items.length;
      items.push({ s, P, ...reads });
      work += nv >> 2;
      for (let t = 0; t < count; t++) {
        if (++work > 5000) { work = 0; yield; }
        const i0 = (ix ? ix[t * 3] : t * 3) * 3, i1 = (ix ? ix[t * 3 + 1] : t * 3 + 1) * 3, i2 = (ix ? ix[t * 3 + 2] : t * 3 + 2) * 3;
        const ax = P[i0], ay = P[i0 + 1], az = P[i0 + 2], bx = P[i1], by = P[i1 + 1], bz = P[i1 + 2], cx = P[i2], cy = P[i2 + 1], cz = P[i2 + 2];
        if (ay < 0 && by < 0 && cy < 0 && ay < LOWEST * Math.max(Math.abs(ax), Math.abs(az)) && by < LOWEST * Math.max(Math.abs(bx), Math.abs(bz)) && cy < LOWEST * Math.max(Math.abs(cx), Math.abs(cz))) continue;
        if (hollow) {
          const mx = (ax + bx + cx) / 3, my = (ay + by + cy) / 3, mz = (az + bz + cz) / 3;
          if (mx > hx0 && mx < hx1 && my > hy0 && my < hy1 && mz > hz0 && mz < hz1) continue;
        }
        if (!lit) {
          const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az, d2 = ax * ax + ay * ay + az * az;
          const facing = Math.abs((uy * vz - uz * vy) * ax + (uz * vx - ux * vz) * ay + (ux * vy - uy * vx) * az);
          if (facing * half * half < 0.5 * d2 * Math.sqrt(d2)) continue;
        }
        for (let f = 0; f < 5; f++) {
          let za: number, zb: number, zc: number, xa: number, xb: number, xc: number, ya = ay, yb = by, yc = cy;
          if (f === 0) { za = ax; zb = bx; zc = cx; xa = az; xb = bz; xc = cz; }
          else if (f === 1) { za = -ax; zb = -bx; zc = -cx; xa = -az; xb = -bz; xc = -cz; }
          else if (f === 2) { za = az; zb = bz; zc = cz; xa = -ax; xb = -bx; xc = -cx; }
          else if (f === 3) { za = -az; zb = -bz; zc = -cz; xa = ax; xb = bx; xc = cx; }
          else { za = ay; zb = by; zc = cy; xa = ax; xb = bx; xc = cx; ya = az; yb = bz; yc = cz; }
          if (za < NEAR && zb < NEAR && zc < NEAR) continue;
          if ((xa > za * 1.1 && xb > zb * 1.1 && xc > zc * 1.1) || (xa < -za * 1.1 && xb < -zb * 1.1 && xc < -zc * 1.1)) continue;
          if ((ya > za * 1.1 && yb > zb * 1.1 && yc > zc * 1.1) || (ya < -za * 1.1 && yb < -zb * 1.1 && yc < -zc * 1.1)) continue;
          let k = 3;
          if (za >= NEAR && zb >= NEAR && zc >= NEAR) {
            let w = 1 / za; poly[0] = N / 2 + xa * w * half; poly[1] = N / 2 + ya * w * half; poly[2] = w; poly[3] = 0; poly[4] = 0;
            w = 1 / zb; poly[5] = N / 2 + xb * w * half; poly[6] = N / 2 + yb * w * half; poly[7] = w; poly[8] = w; poly[9] = 0;
            w = 1 / zc; poly[10] = N / 2 + xc * w * half; poly[11] = N / 2 + yc * w * half; poly[12] = w; poly[13] = 0; poly[14] = w;
          } else {
            clip[0] = xa; clip[1] = ya; clip[2] = za; clip[3] = 0; clip[4] = 0;
            clip[5] = xb; clip[6] = yb; clip[7] = zb; clip[8] = 1; clip[9] = 0;
            clip[10] = xc; clip[11] = yc; clip[12] = zc; clip[13] = 0; clip[14] = 1;
            k = 0;
            for (let j = 0; j < 3; j++) {
              const p = j * 5, q = ((j + 1) % 3) * 5, pin = clip[p + 2] >= NEAR, qin = clip[q + 2] >= NEAR;
              if (pin) emit(poly, k++, clip, p, p, 0, N, half);
              if (pin !== qin) emit(poly, k++, clip, p, q, (NEAR - clip[p + 2]) / (clip[q + 2] - clip[p + 2]), N, half);
            }
          }
          const base = f * area, low = f < 4 ? floorRow : 0;
          if (lit && k === 3 && Math.abs((poly[5] - poly[0]) * (poly[11] - poly[1]) - (poly[6] - poly[1]) * (poly[10] - poly[0])) < 2) {
            const x = Math.floor(poly[0]), y = Math.floor(poly[1]), i = base + y * N + x;
            if (x >= 0 && y >= low && x < N && y < N && poly[2] * 1.01 > depth[i]) { depth[i] = poly[2] * 1.01; owner[i] = id; tri[i] = t; bu[i] = bv[i] = 0.33; }
            continue;
          }
          for (let j = 1; j + 1 < k; j++) {
            const b = j * 5, c = b + 5, x0f = poly[0], y0f = poly[1], e1x = poly[b] - x0f, e1y = poly[b + 1] - y0f, e2x = poly[c] - x0f, e2y = poly[c + 1] - y0f;
            const det = e1x * e2y - e1y * e2x;
            if (Math.abs(det) < 1e-9) continue;
            const x0 = Math.max(0, Math.ceil(x0f + Math.min(0, e1x, e2x) - 0.5)), x1 = Math.min(N - 1, Math.floor(x0f + Math.max(0, e1x, e2x) - 0.5));
            const y0 = Math.max(low, Math.ceil(y0f + Math.min(0, e1y, e2y) - 0.5)), y1 = Math.min(N - 1, Math.floor(y0f + Math.max(0, e1y, e2y) - 0.5));
            if (x0 > x1 || y0 > y1) continue;
            const inv = 1 / det, z0 = poly[2], z1 = poly[b + 2] - z0, z2 = poly[c + 2] - z0, u0 = poly[3], u1 = poly[b + 3] - u0, u2 = poly[c + 3] - u0, v0 = poly[4], v1 = poly[b + 4] - v0, v2 = poly[c + 4] - v0;
            for (let y = y0; y <= y1; y++) {
              const py = y + 0.5 - y0f;
              for (let x = x0; x <= x1; x++) {
                const px = x + 0.5 - x0f, w1 = (px * e2y - py * e2x) * inv, w2 = (e1x * py - e1y * px) * inv;
                if (w1 < 0 || w2 < 0 || w1 + w2 > 1) continue;
                const z = z0 + w1 * z1 + w2 * z2, i = base + y * N + x;
                if (z <= depth[i]) continue;
                depth[i] = z; owner[i] = id; tri[i] = t;
                bu[i] = (u0 + w1 * u1 + w2 * u2) / z; bv[i] = (v0 + w1 * v1 + w2 * v2) / z;
              }
            }
            work += ((x1 - x0 + 1) * (y1 - y0 + 1)) >> 4;
          }
        }
      }
    }
  }

  const lamps = new Float32Array(n * n * 5 * 4), day = new Float32Array(n * n * 5 * 4), out = new Float32Array(6), ids = [0, 0, 0, 0];
  for (let f = 0; f < 5; f++) for (let y = f < 4 ? floorRow >> 1 : 0; y < n; y++) {
    if (y % 12 === 0) yield;
    for (let x = 0; x < n; x++) {
      const o = ((f * n + y) * n + x) * 4, i0 = f * area + y * 2 * N + x * 2;
      ids[0] = i0; ids[1] = i0 + 1; ids[2] = i0 + N; ids[3] = i0 + N + 1;
      let cov = 0, far = 0, last = -1;
      for (let q = 0; q < 4; q++) {
        const i = ids[q];
        if (owner[i] < 0) continue;
        if (owner[i] !== last) { shade(items[owner[i]], tri[i], bu[i], bv[i], at, out); last = owner[i]; }
        const u = ((x * 2 + (q & 1) + 0.5) - N / 2) / half, v = ((y * 2 + (q >> 1) + 0.5) - N / 2) / half;
        far += Math.sqrt(1 + u * u + v * v) / depth[i]; cov++;
        for (let c = 0; c < 3; c++) { lamps[o + c] += out[c] * 0.25; day[o + c] += out[3 + c] * 0.25; }
      }
      lamps[o + 3] = cov / 4; day[o + 3] = cov ? far / cov : 0;
    }
  }
  return { n, lamps, day };
}

function emit(poly: Float64Array, k: number, c: Float64Array, p: number, q: number, t: number, N: number, half: number) {
  const w = 1 / (c[p + 2] + (c[q + 2] - c[p + 2]) * t), o = k * 5;
  poly[o] = N / 2 + (c[p] + (c[q] - c[p]) * t) * w * half; poly[o + 1] = N / 2 + (c[p + 1] + (c[q + 1] - c[p + 1]) * t) * w * half;
  poly[o + 2] = w; poly[o + 3] = (c[p + 3] + (c[q + 3] - c[p + 3]) * t) * w; poly[o + 4] = (c[p + 4] + (c[q + 4] - c[p + 4]) * t) * w;
}

function shade(it: Item, t: number, b: number, c: number, at: THREE.Vector3, out: Float32Array) {
  const { s, P, ix, T0, T1, C, B, D } = it, a = 1 - b - c;
  const i0 = ix ? ix[t * 3] : t * 3, i1 = ix ? ix[t * 3 + 1] : t * 3 + 1, i2 = ix ? ix[t * 3 + 2] : t * 3 + 2;
  let r = s.color[0], gr = s.color[1], bl = s.color[2], u = 0, v = 0;
  if (T0) { const m = s.mapXf, tu = T0(i0, 0) * a + T0(i1, 0) * b + T0(i2, 0) * c, tv = T0(i0, 1) * a + T0(i1, 1) * b + T0(i2, 1) * c; u = m[0] * tu + m[3] * tv + m[6]; v = m[1] * tu + m[4] * tv + m[7]; }
  if (s.map && T0) { const k = texel(s.map, u, v), px = s.map.px; r *= px[k]; gr *= px[k + 1]; bl *= px[k + 2]; }
  if (C) { r *= C(i0, 0) * a + C(i1, 0) * b + C(i2, 0) * c; gr *= C(i0, 1) * a + C(i1, 1) * b + C(i2, 1) * c; bl *= C(i0, 2) * a + C(i1, 2) * b + C(i2, 2) * c; }
  const j0 = i0 * 3, j1 = i1 * 3, j2 = i2 * 3;
  const ux = P[j1] - P[j0], uy = P[j1 + 1] - P[j0 + 1], uz = P[j1 + 2] - P[j0 + 2], vx = P[j2] - P[j0], vy = P[j2 + 1] - P[j0 + 1], vz = P[j2 + 2] - P[j0 + 2];
  const nx = uy * vz - uz * vy, ny0 = uz * vx - ux * vz, nz = ux * vy - uy * vx, len = Math.sqrt(nx * nx + ny0 * ny0 + nz * nz) || 1;
  const ny = (ny0 / len) * (nx * P[j0] + ny0 * P[j0 + 1] + nz * P[j0 + 2] > 0 ? -1 : 1), up = ny * 0.5 + 0.5;
  let l0 = 0, l1 = 0, l2 = 0, d0 = 0, d1 = 0, d2 = 0;
  const q = s.gain[0], q2 = s.gain[1];
  if (s.lamps && T1) {
    const lu = T1(i0, 0) * a + T1(i1, 0) * b + T1(i2, 0) * c, lv = T1(i0, 1) * a + T1(i1, 1) * b + T1(i2, 1) * c, k = texel(s.lamps, lu, lv), px = s.lamps.px;
    l0 = px[k] * q; l1 = px[k + 1] * q; l2 = px[k + 2] * q;
    if (s.day) { const k2 = texel(s.day, lu, lv), p2 = s.day.px; d0 = p2[k2] * q2; d1 = p2[k2 + 1] * q2; d2 = p2[k2 + 2] * q2; }
  } else if (B) {
    const get = (T: Read, k: number) => T(i0, k) * a + T(i1, k) * b + T(i2, k) * c;
    l0 = get(B, 0) * q; l1 = get(B, 1) * q; l2 = get(B, 2) * q;
    if (D) { d0 = get(D, 0) * q2; d1 = get(D, 1) * q2; d2 = get(D, 2) * q2; }
  }
  if (s.around) {
    const w = s.around(at.x + P[j0] * a + P[j1] * b + P[j2] * c, at.z + P[j0 + 2] * a + P[j1 + 2] * b + P[j2 + 2] * c), kl = 0.62 + 0.68 * up, kd = 0.92 + 0.25 * ny;
    if (!s.lamps && !s.vertex) { l0 = w.lamps[0] * kl; l1 = w.lamps[1] * kl; l2 = w.lamps[2] * kl; }
    if (!s.day && !s.vertexDay) { d0 = w.day[0] * kd; d1 = w.day[1] * kd; d2 = w.day[2] * kd; }
  }
  const fill = s.fill * (0.6 + 0.8 * up);
  let e0 = 1, e1 = 1, e2 = 1;
  if (s.glowMap && T0) { const k = texel(s.glowMap, u, v), px = s.glowMap.px; e0 = px[k]; e1 = px[k + 1]; e2 = px[k + 2]; }
  out[0] = Math.min(16, r * (l0 + fill) + s.glow[0] * e0); out[1] = Math.min(16, gr * (l1 + fill) + s.glow[1] * e1); out[2] = Math.min(16, bl * (l2 + fill) + s.glow[2] * e2);
  out[3] = Math.min(16, r * d0 + s.skyGlow[0] * e0); out[4] = Math.min(16, gr * d1 + s.skyGlow[1] * e1); out[5] = Math.min(16, bl * d2 + s.skyGlow[2] * e2);
}

export function dirOf(f: number, x: number, y: number, n: number, out: THREE.Vector3) {
  const [F, R, U] = FACES[f], k = reach(n), u = (((x + 0.5) / n) * 2 - 1) * k, v = (((y + 0.5) / n) * 2 - 1) * k;
  return out.set(F[0] + R[0] * u + U[0] * v, F[1] + R[1] * u + U[1] * v, F[2] + R[2] * u + U[2] * v).normalize();
}

export function closeGaps(p: Probe, windows: boolean) {
  const { n, lamps, day } = p, sum = new Float64Array(7), R = Math.max(2, Math.round(n / 16));
  for (let o = 0; o < lamps.length; o += 4) {
    if (lamps[o + 3] < 1) continue;
    for (let c = 0; c < 3; c++) { sum[c] += lamps[o + c]; sum[3 + c] += day[o + c]; }
    sum[6]++;
  }
  if (!sum[6]) return;
  const W = n + 1, tab = new Float32Array(W * W);
  for (let f = 0; f < 5; f++) {
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) tab[(y + 1) * W + x + 1] = 1 - lamps[((f * n + y) * n + x) * 4 + 3] + tab[y * W + x + 1] + tab[(y + 1) * W + x] - tab[y * W + x];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const o = ((f * n + y) * n + x) * 4, gap = 1 - lamps[o + 3];
      if (gap <= 0) continue;
      if (windows && (f === 4 || y > n * 0.45)) {
        const x0 = Math.max(0, x - R), x1 = Math.min(n, x + R + 1), y0 = Math.max(0, y - R), y1 = Math.min(n, y + R + 1);
        const open = (tab[y1 * W + x1] - tab[y0 * W + x1] - tab[y1 * W + x0] + tab[y0 * W + x0]) / ((x1 - x0) * (y1 - y0));
        if (open > 0.3) continue;
      }
      for (let c = 0; c < 3; c++) { lamps[o + c] += (gap * sum[c]) / sum[6]; day[o + c] += (gap * sum[3 + c]) / sum[6]; }
      lamps[o + 3] = 1;
    }
  }
}

export function probeTexture(p: Probe) {
  const n = p.n, W = n * 5, data = new Uint16Array(W * n * 2 * 4), h = THREE.DataUtils.toHalfFloat;
  for (let f = 0; f < 5; f++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const o = ((f * n + y) * n + x) * 4, a = (y * W + f * n + x) * 4, b = a + W * n * 4;
    for (let c = 0; c < 4; c++) { data[a + c] = h(p.lamps[o + c]); data[b + c] = h(p.day[o + c]); }
  }
  const t = new THREE.DataTexture(data, W, n * 2, THREE.RGBAFormat, THREE.HalfFloatType);
  t.name = 'pool.probe'; t.magFilter = t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true;
  return t;
}
