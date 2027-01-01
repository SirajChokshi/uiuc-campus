import { CELL, SIZE } from './grid.ts';

const NEAR = 70 / CELL;

export function plane(F: Float32Array, out: Float64Array) {
  let rr = 2e-5, rg = 1.4e-5, rb = 1.3e-5, gg = 1.3e-5, gb = 1.25e-5, bb = 1.23e-5;
  for (let j = 2; j < SIZE; j += 4) for (let i = 2; i < SIZE; i += 4) {
    const o = (j * SIZE + i) * 4, d = ((i - SIZE / 2) ** 2 + (j - SIZE / 2) ** 2) / NEAR ** 2;
    const w = 1 / (1 + d * d) + 0.01, r = F[o] * w, g = F[o + 1] * w, b = F[o + 2] * w;
    rr += r * F[o]; rg += r * F[o + 1]; rb += r * F[o + 2]; gg += g * F[o + 1]; gb += g * F[o + 2]; bb += b * F[o + 2];
  }
  let u = unit([rr + rg + rb, rg + gg + gb, rb + gb + bb]);
  for (let k = 0; k < 12; k++) u = unit([rr * u[0] + rg * u[1] + rb * u[2], rg * u[0] + gg * u[1] + gb * u[2], rb * u[0] + gb * u[1] + bb * u[2]]);
  const off = (v: number[]) => { const d = v[0] * u[0] + v[1] * u[1] + v[2] * u[2]; return unit([v[0] - d * u[0], v[1] - d * u[1], v[2] - d * u[2]]); };
  let v = off([1, 0, -1]);
  for (let k = 0; k < 12; k++) v = off([rr * v[0] + rg * v[1] + rb * v[2], rg * v[0] + gg * v[1] + gb * v[2], rb * v[0] + gb * v[1] + bb * v[2]]);
  out.set(u, 0); out.set(v, 3);
}

function unit(v: number[]) {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

export class Floors {
  readonly map = new Float32Array(SIZE * SIZE * 4);
  readonly axes = Float64Array.from([1, 0, 0, 0, 1, 0]);
  private light = new Float32Array(SIZE * SIZE * 4);

  *bake(S: Float32Array, R: Float32Array, high: Float32Array | null) {
    const F = this.map, L = this.light;
    for (let j = 0; j < SIZE; j++) {
      for (let o = j * SIZE * 4, end = o + SIZE * 4; o < end; o += 4) {
        const up = Math.min(1, (S[o] / Math.max(S[o + 1], 0.03)) * 0.7);
        F[o] = S[o];
        const loss = ((Math.min(S[o], 0.95) * (1 - R[o + 2])) / R[o + 2] + (0.3 * up * (1 - R[o + 3])) / R[o + 3]) / R[o + 1];
        F[o + 1] = R[o] + Math.min(1, 0.01 / Math.max(loss, 0.01));
        if (high) { L[o] = high[o] * up; L[o + 1] = high[o + 1] * up; L[o + 2] = high[o + 2] * up; } else F[o + 2] = F[o + 3] = 0;
      }
      if ((j & 63) === 63) yield;
    }
    if (!high) return;
    plane(L, this.axes);
    yield;
    const [a, b, c, d, e, f] = this.axes;
    for (let j = 0; j < SIZE; j++) {
      for (let o = j * SIZE * 4, end = o + SIZE * 4; o < end; o += 4) {
        const r = L[o], g = L[o + 1], bl = L[o + 2];
        F[o + 2] = a * r + b * g + c * bl; F[o + 3] = d * r + e * g + f * bl;
      }
      if ((j & 127) === 127) yield;
    }
  }
}
