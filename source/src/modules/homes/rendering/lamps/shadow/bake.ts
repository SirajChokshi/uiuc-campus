

export interface Soup { tri: Float32Array; kind: Uint8Array; count: number }
export const SOLID = 0, GLOW = 1;

export const CLEAR = 0.32;
export const OPEN = 1000;

export const FACES: readonly (readonly number[])[] = [
  [1, 0, 0, 0, 0, -1, 0, 1, 0],
  [-1, 0, 0, 0, 0, 1, 0, 1, 0],
  [0, 1, 0, 1, 0, 0, 0, 0, 1],
  [0, -1, 0, 1, 0, 0, 0, 0, -1],
  [0, 0, 1, 1, 0, 0, 0, 1, 0],
  [0, 0, -1, -1, 0, 0, 0, 1, 0],
];

export interface Cube { n: number; depth: Float32Array; kind: Uint8Array; ok: boolean }

export function texelDir(f: number, i: number, j: number, n: number, out: number[]) {
  const F = FACES[f], u = ((i + 0.5) / n) * 2 - 1, v = ((j + 0.5) / n) * 2 - 1;
  const x = F[0] + F[3] * u + F[6] * v, y = F[1] + F[4] * u + F[7] * v, z = F[2] + F[5] * u + F[8] * v, l = Math.hypot(x, y, z);
  out[0] = x / l; out[1] = y / l; out[2] = z / l;
  return out;
}

export function texelOf(x: number, y: number, z: number, n: number) {
  const ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z);
  const f = ax >= ay && ax >= az ? (x > 0 ? 0 : 1) : ay >= az ? (y > 0 ? 2 : 3) : z > 0 ? 4 : 5, F = FACES[f];
  const w = x * F[0] + y * F[1] + z * F[2] || 1;
  const at = (c: number) => Math.min(n - 1, Math.max(0, Math.floor(((c / w) * 0.5 + 0.5) * n)));
  return f * n * n + at(x * F[6] + y * F[7] + z * F[8]) * n + at(x * F[3] + y * F[4] + z * F[5]);
}

const NEAR = 0.05;

class Raster {
  readonly n: number; readonly depth: Float32Array; readonly kind: Uint8Array; readonly inv: Float32Array;
  clear: number; far: number;
  private a = new Float64Array(12); private b = new Float64Array(12);
  constructor(n: number, clear: number, far: number) {
    this.n = n; this.clear = clear; this.far = far;
    this.depth = new Float32Array(6 * n * n).fill(OPEN);
    this.kind = new Uint8Array(6 * n * n);
    this.inv = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const u = ((i + 0.5) / n) * 2 - 1, v = ((j + 0.5) / n) * 2 - 1; this.inv[j * n + i] = Math.sqrt(1 + u * u + v * v); }
  }

  tri(ax: number, ay: number, az: number, bx: number, by: number, bz: number, cx: number, cy: number, cz: number, k: number) {
    const A = this.a;
    for (let f = 0; f < 6; f++) {
      const F = FACES[f];
      const za = ax * F[0] + ay * F[1] + az * F[2], zb = bx * F[0] + by * F[1] + bz * F[2], zc = cx * F[0] + cy * F[1] + cz * F[2];
      if (za < NEAR && zb < NEAR && zc < NEAR) continue;
      const xa = ax * F[3] + ay * F[4] + az * F[5], xb = bx * F[3] + by * F[4] + bz * F[5], xc = cx * F[3] + cy * F[4] + cz * F[5];
      if ((xa > za && xb > zb && xc > zc) || (xa < -za && xb < -zb && xc < -zc)) continue;
      const ya = ax * F[6] + ay * F[7] + az * F[8], yb = bx * F[6] + by * F[7] + bz * F[8], yc = cx * F[6] + cy * F[7] + cz * F[8];
      if ((ya > za && yb > zb && yc > zc) || (ya < -za && yb < -zb && yc < -zc)) continue;
      A[0] = xa; A[1] = ya; A[2] = za; A[3] = xb; A[4] = yb; A[5] = zb; A[6] = xc; A[7] = yc; A[8] = zc;
      const base = f * this.n * this.n;
      if (za >= NEAR && zb >= NEAR && zc >= NEAR) { this.fill(A, 0, 3, 6, base, k); continue; }
      const B = this.b; let m = 0;
      for (let i = 0; i < 3; i++) {
        const p = i * 3, q = ((i + 1) % 3) * 3, pin = A[p + 2] >= NEAR, qin = A[q + 2] >= NEAR;
        if (pin) { B[m++] = A[p]; B[m++] = A[p + 1]; B[m++] = A[p + 2]; }
        if (pin !== qin) { const t = (NEAR - A[p + 2]) / (A[q + 2] - A[p + 2]); B[m++] = A[p] + (A[q] - A[p]) * t; B[m++] = A[p + 1] + (A[q + 1] - A[p + 1]) * t; B[m++] = NEAR; }
      }
      for (let i = 6; i < m; i += 3) this.fill(B, 0, i - 3, i, base, k);
    }
  }

  private put(base: number, c: number, iw: number, k: number) {
    const d = this.inv[c] / iw;
    if (d < this.clear || d > this.far || d >= this.depth[base + c]) return;
    this.depth[base + c] = d; this.kind[base + c] = k;
  }

  private fill(V: Float64Array, i0: number, i1: number, i2: number, base: number, k: number) {
    const n = this.n, h = n / 2;
    const w0 = 1 / V[i0 + 2], w1 = 1 / V[i1 + 2], w2 = 1 / V[i2 + 2];
    const x0 = V[i0] * w0 * h + h, y0 = V[i0 + 1] * w0 * h + h, x1 = V[i1] * w1 * h + h, y1 = V[i1 + 1] * w1 * h + h, x2 = V[i2] * w2 * h + h, y2 = V[i2 + 1] * w2 * h + h;
    const lo = Math.min(x0, x1, x2), hi = Math.max(x0, x1, x2), bo = Math.min(y0, y1, y2), to = Math.max(y0, y1, y2);
    if (hi < 0 || to < 0 || lo > n || bo > n) return;
    const area = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
    let hit = false;
    if (Math.abs(area) > 1e-9) {
      const ia = 1 / area;
      const gx = ((w1 - w0) * (y2 - y0) - (w2 - w0) * (y1 - y0)) * ia, gy = ((w2 - w0) * (x1 - x0) - (w1 - w0) * (x2 - x0)) * ia;
      const j0 = Math.max(0, Math.ceil(bo - 0.5)), j1 = Math.min(n - 1, Math.floor(to - 0.5));
      const D = this.depth, I = this.inv, K = this.kind, clear = this.clear, far = this.far;
      for (let j = j0; j <= j1; j++) {
        const y = j + 0.5;
        let l = Infinity, r = -Infinity;
        if ((y0 <= y) !== (y1 <= y)) { const x = x0 + ((y - y0) / (y1 - y0)) * (x1 - x0); l = r = x; }
        if ((y1 <= y) !== (y2 <= y)) { const x = x1 + ((y - y1) / (y2 - y1)) * (x2 - x1); if (x < l) l = x; if (x > r) r = x; }
        if ((y2 <= y) !== (y0 <= y)) { const x = x2 + ((y - y2) / (y0 - y2)) * (x0 - x2); if (x < l) l = x; if (x > r) r = x; }
        const a = Math.max(0, Math.ceil(l - 0.5)), b = Math.min(n - 1, Math.floor(r - 0.5));
        if (a > b) continue;
        hit = true;
        let w = w0 + gx * (a + 0.5 - x0) + gy * (y - y0);
        for (let i = a, c = j * n + a; i <= b; i++, c++, w += gx) {
          const d = I[c] / w;
          if (d < D[base + c] && d >= clear && d <= far) { D[base + c] = d; K[base + c] = k; }
        }
      }
    }
    if (hit && Math.abs(area) > 2 * Math.max(hi - lo, to - bo)) return;
    const e0 = Math.hypot(x1 - x0, y1 - y0), e1 = Math.hypot(x2 - x1, y2 - y1), e2 = Math.hypot(x0 - x2, y0 - y2), e = Math.max(e0, e1, e2);
    if (e < 0.35 || (hit && Math.abs(area) > e * 1.5)) return;
    let sx = x2, sy = y2, sw = w2, tx = x0, ty = y0, tw = w0;
    if (e === e0) { sx = x0; sy = y0; sw = w0; tx = x1; ty = y1; tw = w1; } else if (e === e1) { sx = x1; sy = y1; sw = w1; tx = x2; ty = y2; tw = w2; }
    const steps = Math.min(n, Math.ceil(e * 1.5));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps, i = Math.floor(sx + (tx - sx) * t), j = Math.floor(sy + (ty - sy) * t);
      if (i >= 0 && j >= 0 && i < n && j < n) this.put(base, j * n + i, sw + (tw - sw) * t, k);
    }
  }
}

function* draw(R: Raster, s: Soup, list: Uint32Array, m: number, x: number, y: number, z: number) {
  const T = s.tri;
  for (let q = 0; q < m; q++) {
    const t = list[q], o = t * 9;
    R.tri(T[o] - x, T[o + 1] - y, T[o + 2] - z, T[o + 3] - x, T[o + 4] - y, T[o + 5] - z, T[o + 6] - x, T[o + 7] - y, T[o + 8] - z, s.kind[t]);
    if ((q & 255) === 255) yield;
  }
}

const share = (R: Raster, d: number) => { let c = 0; for (let i = 0; i < R.depth.length; i++) if (R.depth[i] < d) c++; return c / R.depth.length; };

export function* bakeCube(s: Soup, x: number, y: number, z: number, far: number, n: number): Generator<void, Cube> {
  const T = s.tri, list = new Uint32Array(s.count); let m = 0;
  for (let t = 0, o = 0; t < s.count; t++, o += 9) {
    if ((t & 32767) === 32767) yield;
    const ax = T[o] - x, bx = T[o + 3] - x, cx = T[o + 6] - x;
    if ((ax > far && bx > far && cx > far) || (ax < -far && bx < -far && cx < -far)) continue;
    const ay = T[o + 1] - y, by = T[o + 4] - y, cy = T[o + 7] - y;
    if ((ay > far && by > far && cy > far) || (ay < -far && by < -far && cy < -far)) continue;
    const az = T[o + 2] - z, bz = T[o + 5] - z, cz = T[o + 8] - z;
    if ((az > far && bz > far && cz > far) || (az < -far && bz < -far && cz < -far)) continue;
    list[m++] = t;
  }
  let clear = CLEAR;
  const probe = new Raster(16, clear, far);
  yield* draw(probe, s, list, m, x, y, z);
  if (share(probe, 0.8) > 0.8) {
    const wider = new Raster(16, 0.8, far);
    yield* draw(wider, s, list, m, x, y, z);
    if (share(wider, 1.6) > 0.8) return { n, depth: new Float32Array(0), kind: new Uint8Array(0), ok: false };
    clear = 0.8;
  }
  const R = new Raster(n, clear, far);
  yield* draw(R, s, list, m, x, y, z);
  return { n, depth: R.depth, kind: R.kind, ok: true };
}

export function finish<T>(g: Generator<void, T>): T { for (;;) { const r = g.next(); if (r.done) return r.value; } }

export interface Soft { n: number; texels: Uint16Array }

export function* soften(c: Cube, half: (v: number) => number, r = 2): Generator<void, Soft> {
  const n = c.n, D = c.depth, texels = new Uint16Array(D.length * 4), one = half(1), glow = half(-2);
  const K: number[] = [];
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) { const w = Math.max(0, 1 - Math.hypot(x, y) / (r + 0.75)); if (w > 0) K.push(x, y, w); }
  const S = new Float32Array(K.length / 3);
  for (let f = 0; f < 6; f++) for (let j = 0; j < n; j++) {
    if ((j & 15) === 15) yield;
    for (let i = 0; i < n; i++) {
      let lo = Infinity, hi = 0;
      for (let k = 0, q = 0; k < K.length; k += 3, q++) {
        const x = Math.min(n - 1, Math.max(0, i + K[k])), y = Math.min(n - 1, Math.max(0, j + K[k + 1])), d = D[(f * n + y) * n + x];
        S[q] = d; if (d < lo) lo = d; if (d > hi) hi = d;
      }
      const o = (j * n * 6 + f * n + i) * 4;
      texels[o + 1] = half(hi); texels[o + 3] = c.kind[(f * n + j) * n + i] === GLOW ? glow : one;
      if (hi < lo * 1.2 + 0.2) { texels[o] = texels[o + 1]; continue; }
      const cut = Math.min(lo * 1.35 + 0.25, (lo + hi) / 2);
      let a = 0, w = 0, all = 0;
      for (let q = 0; q < S.length; q++) { const k = K[q * 3 + 2]; all += k; if (S[q] <= cut) { w += k; if (S[q] > a) a = S[q]; } }
      texels[o] = half(a); texels[o + 2] = half(w / all);
    }
  }
  return { n, texels };
}
