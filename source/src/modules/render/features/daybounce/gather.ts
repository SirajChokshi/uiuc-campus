import type { Canopy } from '../gi/canopy.ts';
import type { City } from '../gi/city.ts';
import { CELL, PAD, SIZE, WIDE } from '../gi/grid.ts';
import { blockSide, blockUp } from '../gi/rays.ts';
import { sweep } from '../gi/sunlight.ts';
import type { Surfaces } from '../gi/surfaces.ts';

export const LOW = 1.0, HIGH = 9;
const WALLS = 1.6;
const NEAR_LOW = 9, NEAR_HIGH = 24;

const M = SIZE / 2, DIRS = 12;
const REACH = [1, 1.8, 2.8, 4, 5.6, 7.6, 10.2, 13.5, 18, 24, 32];
const STEPS = REACH.length;
const dx = new Float32Array(DIRS), dz = new Float32Array(DIRS), dist = new Float32Array(DIRS * STEPS);
const offs = new Int32Array(DIRS * STEPS), back = new Int32Array(DIRS);
const lobe = new Float32Array(DIRS * 4);
const QUAD = [1, WIDE, WIDE + 1], NEAR = [-1, 1, -M, M];
for (let d = 0; d < DIRS; d++) {
  const a = ((d + 0.3) / DIRS) * Math.PI * 2;
  dx[d] = Math.cos(a); dz[d] = Math.sin(a);
  back[d] = -(Math.round(dz[d] * 1.3) * WIDE + Math.round(dx[d] * 1.3));
  REACH.forEach((r, s) => {
    const x = Math.round(dx[d] * r), z = Math.round(dz[d] * r);
    offs[d * STEPS + s] = z * WIDE + x; dist[d * STEPS + s] = Math.hypot(x, z) * CELL;
  });
  const k = Math.PI / DIRS;
  lobe.set([Math.max(dx[d], 0) * k, Math.max(-dx[d], 0) * k, Math.max(dz[d], 0) * k, Math.max(-dz[d], 0) * k], d * 4);
}
const band = (s: number) => 0.5 * (s < 0 ? -blockSide(-s) : blockSide(s));
const lum = (c: Float32Array, k: number) => 0.2126 * c[k * 3] + 0.7152 * c[k * 3 + 1] + 0.0722 * c[k * 3 + 2];
const reflect = (l: number) => 0.1 + 0.6 * Math.min(l, 0.45);

export type Heights = Pick<City, 'top' | 'floor' | 'solid' | 'owner'>;
export type Colours = Pick<Surfaces, 'floor' | 'wall'>;
export type Leaves = Pick<Canopy, 'dense'>;

export class Gather {
  readonly low = new Float32Array(SIZE * SIZE * 4);
  readonly high = new Float32Array(SIZE * SIZE * 4);
  readonly up = new Float32Array(SIZE * SIZE * 4);
  private lit = new Float32Array(WIDE * WIDE);
  private glow = new Float32Array(WIDE * WIDE);
  private face = new Float32Array(WIDE * WIDE);
  private alb = new Float32Array(WIDE * WIDE);
  private A = new Float32Array(M * M * 4);
  private B = new Float32Array(M * M * 4);
  private C = new Float32Array(M * M * 4);
  private tmp = new Float32Array(M * M * 4);
  private open = new Uint8Array(M * M);
  private city: Heights; private surf: Colours; private canopy: Leaves;

  constructor(city: Heights, surf: Colours, canopy: Leaves) { this.city = city; this.surf = surf; this.canopy = canopy; }

  read(city: Heights, surf: Colours, canopy: Leaves) { this.city = city; this.surf = surf; this.canopy = canopy; }

  *gather(L: readonly number[]) {
    const { top, floor, solid, owner } = this.city, F = this.surf.floor, Wl = this.surf.wall, { lit, glow, face, alb } = this;
    sweep(top, lit, L);
    yield;
    const sy = Math.max(L[1], 0), leaves = this.canopy.dense;
    const run = Math.min(24, 7 / Math.max(sy, 0.1)) / CELL, oi = Math.round(L[0] * run), oj = Math.round(L[2] * run);
    for (let j = 0, k = 0; j < WIDE; j++) {
      for (let i = 0; i < WIDE; i++, k++) {
        let w = top[k] > floor[k] + 1.5 && !solid[k] ? 0 : Math.min(1, Math.max(0, 1 - (lit[k] - top[k]) / 0.6)) * sy;
        if (w > 0 && !solid[k]) {
          const a = i + oi, b = j + oj;
          if (a >= 0 && b >= 0 && a < WIDE && b < WIDE) w *= 1 - 0.95 * leaves[b * WIDE + a];
        }
        glow[k] = w > 0 ? reflect(lum(F, k)) * w : 0;
        if (!owner[k]) { face[k] = 0; alb[k] = 0; continue; }
        alb[k] = reflect(lum(Wl, k)) * WALLS;
        let gx = 0, gz = 0;
        if (i > 1 && j > 1 && i < WIDE - 2 && j < WIDE - 2) {
          const edge = top[k] - 2;
          for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) if (top[k + v * WIDE + u] < edge) { gx += u; gz += v; }
        }
        const g = Math.hypot(gx, gz);
        face[k] = g > 2 ? alb[k] * Math.max(0, (gx * L[0] + gz * L[2]) / g) : -1;
      }
      if ((j & 63) === 63) yield;
    }
    for (let j = 0; j < M; j++) {
      for (let i = 0; i < M; i++) this.cell(i, j, L[0], L[2]);
      if ((j & 3) === 3) yield;
    }
    for (let r = 0; r < 3; r++) { this.reachIn(); yield; }
    for (const [src, dst] of [[this.A, this.low], [this.B, this.high], [this.C, this.up]]) {
      soften(src, this.tmp); yield;
      for (let j = 0; j < SIZE; j += 64) { expand(this.tmp, dst, j, j + 64); yield; }
    }
  }

  private cell(i: number, j: number, sx: number, sz: number) {
    const { top, floor, solid, owner } = this.city, { lit, glow, face, alb, A, B, C } = this;
    const k0 = (j * 2 + PAD) * WIDE + i * 2 + PAD;
    let k = k0;
    if (solid[k0]) for (const o of QUAD) if (!solid[k0 + o]) { k = k0 + o; break; }
    const base = floor[k], at = j * M + i, o4 = at * 4;
    this.open[at] = solid[k] ? 0 : 1;
    A.fill(0, o4, o4 + 4); B.fill(0, o4, o4 + 4);
    let up = 0;
    for (let d = 0; d < DIRS; d++) {
      const facing = Math.max(0, -(dx[d] * sx + dz[d] * sz)) * 0.9;
      let s0 = -1e3, s1 = -1e3, c0 = -0.5, c1 = -0.5, u0 = 0, e0 = 0, e1 = 0;
      for (let n = 0; n < STEPS; n++) {
        const o = d * STEPS + n, q = k + offs[o], r = dist[o], t = top[q] - base;
        const g = glow[q];
        const edge = n < STEPS - 1 ? (r + dist[o + 1]) / 2 : 1e4;
        if (t < 1) {
          const h0 = (t - LOW) / edge, h1 = (t - HIGH) / edge;
          if (h0 > s0) { const c = band(h0); e0 += ((2 * g) / (1 + (r * r) / (NEAR_LOW * NEAR_LOW))) * (c - c0); s0 = h0; c0 = c; }
          if (h1 > s1) { const c = band(h1); e1 += ((1.2 * g) / (1 + (r * r) / (NEAR_HIGH * NEAR_HIGH))) * (c - c1); s1 = h1; c1 = c; }
          continue;
        }
        const inv = 1 / Math.max(r - 0.6, 0.8), h0 = (t - LOW) * inv, h1 = (t - HIGH) * inv;
        if (h0 <= s0 && h1 <= s1) continue;
        let src = 0, line = 0;
        if (owner[q]) {
          src = face[q] < 0 ? alb[q] * facing : face[q];
          if (src > 0) {
            const bk = back[d];
            let f = q + bk;
            for (let w = 0; w < 3 && top[f] - base > t * 0.5; w++) f += bk;
            const f2 = f + bk;
            line = (top[f2] - base > t * 0.5 ? lit[f] : Math.min(lit[f], lit[f2])) - base;
            if (line <= floor[f] - base + 0.3) line = -1e3;
          }
        }
        if (h0 > s0) {
          const c = band(h0), u = h0 > 0 ? blockUp(h0) : 0;
          if (src > 0) {
            const l = (line - LOW) * inv;
            e0 += src * Math.max(0, c - (l > s0 ? band(l) : c0));
            if (u > u0) up += src * Math.max(0, u - (l > 0 ? Math.max(u0, blockUp(l)) : u0));
          }
          s0 = h0; c0 = c; if (u > u0) u0 = u;
        }
        if (h1 > s1) {
          const c = band(h1);
          if (src > 0) { const l = (line - HIGH) * inv; e1 += src * Math.max(0, c - (l > s1 ? band(l) : c1)); }
          s1 = h1; c1 = c;
        }
      }
      for (let c = 0; c < 4; c++) { const w = lobe[d * 4 + c]; A[o4 + c] += e0 * w; B[o4 + c] += e1 * w; }
    }
    C[o4] = C[o4 + 1] = C[o4 + 2] = (up / DIRS) * 1.6; C[o4 + 3] = 0;
  }

  private reachIn() {
    const K = this.open, all = [this.A, this.B, this.C];
    for (let j = 1; j < M - 1; j++) for (let i = 1; i < M - 1; i++) {
      const n = j * M + i;
      if (K[n]) continue;
      let count = 0;
      for (const d of NEAR) {
        if (K[n + d] !== 1) continue;
        const w = 1 / ++count;
        for (const a of all) for (let c = 0; c < 4; c++) a[n * 4 + c] += (a[(n + d) * 4 + c] - a[n * 4 + c]) * w;
      }
      if (count) K[n] = 2;
    }
    for (let n = 0; n < K.length; n++) if (K[n]) K[n] = 1;
  }
}

function soften(src: Float32Array, dst: Float32Array) {
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
    const o = (j * M + i) * 4, r = M * 4;
    const l = i ? -4 : 0, e = i < M - 1 ? 4 : 0, u = j ? -r : 0, d = j < M - 1 ? r : 0;
    for (let c = 0; c < 4; c++) dst[o + c] = (6 * src[o + c] + src[o + c + l] + src[o + c + e] + src[o + c + u] + src[o + c + d]) / 10;
  }
}

function expand(src: Float32Array, dst: Float32Array, from: number, to: number) {
  for (let j = from; j < to; j++) {
    const fj = Math.min(M - 1, Math.max(0, (j - 0.5) / 2)), j0 = Math.floor(fj), j1 = Math.min(M - 1, j0 + 1), v = fj - j0;
    for (let i = 0; i < SIZE; i++) {
      const fi = Math.min(M - 1, Math.max(0, (i - 0.5) / 2)), i0 = Math.floor(fi), i1 = Math.min(M - 1, i0 + 1), u = fi - i0;
      for (let c = 0; c < 4; c++) {
        const a = src[(j0 * M + i0) * 4 + c] * (1 - u) + src[(j0 * M + i1) * 4 + c] * u, b = src[(j1 * M + i0) * 4 + c] * (1 - u) + src[(j1 * M + i1) * 4 + c] * u;
        dst[(j * SIZE + i) * 4 + c] = a + (b - a) * v;
      }
    }
  }
}
