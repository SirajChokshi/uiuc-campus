import type { Canopy } from './canopy.ts';
import type { City } from './city.ts';
import { CELL, PAD, SIZE, WIDE } from './grid.ts';
import { blockSide, blockUp } from './rays.ts';
import { sweep } from './sunlight.ts';
import type { Surfaces } from './surfaces.ts';

const M = SIZE / 2, DIRS = 12;
const REACH = [1, 2, 3.2, 4.8, 6.8, 9.5, 13, 17.5, 23, 30];
const STEPS = REACH.length, LOOK = 1.5;
const dx = new Float32Array(DIRS), dz = new Float32Array(DIRS);
const offs = new Int32Array(DIRS * STEPS), inv = new Float32Array(DIRS * STEPS);
const share = new Float32Array(STEPS);
const shared = new Float64Array(STEPS + 1), rise = new Float64Array(STEPS);
const back = new Int32Array(DIRS);
const QUAD = [1, WIDE, WIDE + 1];

{
  const below = (r: number) => { const s = LOOK / r; return 1 - (0.6 * blockSide(s) + 0.4 * blockUp(s)); };
  for (let d = 0; d < DIRS; d++) {
    const a = ((d + 0.3) / DIRS) * Math.PI * 2;
    dx[d] = Math.cos(a); dz[d] = Math.sin(a);
    back[d] = -(Math.round(dz[d] * 1.3) * WIDE + Math.round(dx[d] * 1.3));
    REACH.forEach((r, s) => {
      const x = Math.round(dx[d] * r), z = Math.round(dz[d] * r);
      offs[d * STEPS + s] = z * WIDE + x; inv[d * STEPS + s] = 1 / ((Math.hypot(x, z) - 0.4) * CELL);
    });
  }
  REACH.forEach((r, s) => { share[s] = (s === STEPS - 1 ? 1 : below(((r + REACH[s + 1]) / 2) * CELL)) - (s ? below(((r + REACH[s - 1]) / 2) * CELL) : 0); });
  for (let s = 0; s < STEPS; s++) { shared[s + 1] = shared[s] + share[s]; rise[s] = LOOK + (s > 5 ? 3 : 0); }
}

export class Bounce {
  readonly low = new Float32Array(SIZE * SIZE * 4);
  readonly high = new Float32Array(SIZE * SIZE * 4);
  private lit = new Float32Array(WIDE * WIDE);
  private glow = new Float32Array(WIDE * WIDE * 3);
  private coarseLow = new Float32Array(M * M * 4);
  private coarseHigh = new Float32Array(M * M * 4);
  private tmp = new Float32Array(M * M * 4);
  private open = new Uint8Array(M * M);
  private facingOf = new Float64Array(DIRS);
  private city: City;
  private surf: Surfaces;
  private canopy: Canopy;

  constructor(city: City, surf: Surfaces, canopy: Canopy) { this.city = city; this.surf = surf; this.canopy = canopy; }

  *gather(L: readonly number[]) {
    sweep(this.city.top, this.lit, L);
    yield;
    this.shine(L);
    yield;
    const hl = Math.hypot(L[0], L[2]) || 1, sx = (L[0] / hl) * hl, sz = (L[2] / hl) * hl;
    for (let d = 0; d < DIRS; d++) this.facingOf[d] = Math.max(0, -(dx[d] * sx + dz[d] * sz));
    for (let j = 0; j < M; j++) {
      for (let i = 0; i < M; i++) this.cell(i, j);
      if ((j & 3) === 3) yield;
    }
    for (let r = 0; r < 2; r++) { this.reachIn(); yield; }
    for (const [src, dst] of [[this.coarseLow, this.low], [this.coarseHigh, this.high]]) {
      soften(src, this.tmp); soften(this.tmp, src); yield;
      for (let j = 0; j < SIZE; j += 64) { expand(src, dst, j, j + 64); yield; }
    }
  }

  private shine(L: readonly number[]) {
    const { top, floor, solid } = this.city, F = this.surf.floor, lit = this.lit, glow = this.glow;
    const sy = Math.max(L[1], 0);
    const run = Math.min(24, 7 / Math.max(sy, 0.1)) / CELL, leaves = this.canopy.dense;
    const oi = Math.round(L[0] * run), oj = Math.round(L[2] * run);
    for (let j = 0, k = 0, o = 0; j < WIDE; j++) {
      const b = j + oj, inRow = b >= 0 && b < WIDE, row = (b - j) * WIDE + oi;
      for (let i = 0; i < WIDE; i++, k++, o += 3) {
        const t = top[k], up = !solid[k];
        let w = up && t > floor[k] + 1.5 ? 0 : Math.min(1, Math.max(0, 1 - (lit[k] - t) / 0.6)) * sy;
        if (w > 0 && up && inRow) {
          const a = i + oi;
          if (a >= 0 && a < WIDE) w *= 1 - 0.7 * leaves[k + row];
        }
        glow[o] = F[o] * w; glow[o + 1] = F[o + 1] * w; glow[o + 2] = F[o + 2] * w;
      }
    }
  }

  private cell(i: number, j: number) {
    const { top, floor, solid, owner } = this.city, W = this.surf.wall, lit = this.lit, glow = this.glow, facingOf = this.facingOf;
    const k0 = (j * 2 + PAD) * WIDE + i * 2 + PAD;
    let k = k0;
    if (solid[k0]) for (const o of QUAD) if (!solid[k0 + o]) { k = k0 + o; break; }
    const base = floor[k];
    this.open[j * M + i] = solid[k] ? 0 : 1;
    let lr = 0, lg = 0, lb = 0, lw = 0, hr = 0, hg = 0, hb = 0, sum = 0, hx = 0, hz = 0;
    for (let d = 0; d < DIRS; d++) {
      const facing = facingOf[d], o0 = d * STEPS;
      if (facing <= 0) {
        let n = 0;
        for (; n < STEPS; n++) {
          const q = k + offs[o0 + n];
          if (floor[q] - base > rise[n]) break;
          const w = share[n], g = q * 3;
          lr += glow[g] * w; lg += glow[g + 1] * w; lb += glow[g + 2] * w;
        }
        lw += shared[n];
        continue;
      }
      let s = 0, cov = 0, got = 0, seen = STEPS;
      for (let n = 0; n < STEPS; n++) {
        const o = o0 + n, q = k + offs[o];
        if (seen === STEPS) {
          if (floor[q] - base > rise[n]) seen = n;
          else {
            const w = share[n], g = q * 3;
            lr += glow[g] * w; lg += glow[g + 1] * w; lb += glow[g + 2] * w;
          }
        }
        const t = top[q] - base;
        if (t < 1) continue;
        const v = inv[o];
        if (t * v <= s) continue;
        const c = blockSide(t * v);
        if (owner[q]) {
          const bk = back[d], half = t * 0.5;
          let f = q + bk;
          for (let w = 0; w < 3 && top[f] - base > half; w++) f += bk;
          const f2 = f + bk, line = (top[f2] - base > half ? lit[f] : Math.min(lit[f], lit[f2])) - base;
          const from = Math.max(cov, line > 0 ? blockSide(line * v) : 0);
          if (from < c) {
            const e = (c - from) * facing * MIX, r = W[q * 3] * e, g = W[q * 3 + 1] * e, b = W[q * 3 + 2] * e;
            hr += r; hg += g; hb += b; got += r + g + b;
          }
        }
        s = t * v; cov = c;
      }
      lw += shared[seen];
      sum += got; hx += got * dx[d]; hz += got * dz[d];
    }
    const nl = 1 / Math.max(lw, DIRS * 0.4), nh = 1 / DIRS, o = (j * M + i) * 4, A = this.coarseLow, B = this.coarseHigh;
    A[o] = lr * nl; A[o + 1] = lg * nl; A[o + 2] = lb * nl;
    B[o] = hr * nh; B[o + 1] = hg * nh; B[o + 2] = hb * nh;
    const lean = sum > 1e-4 ? (Math.PI / 2) / sum : 0;
    A[o + 3] = hx * lean * (sum / (sum + 0.01)); B[o + 3] = hz * lean * (sum / (sum + 0.01));
  }

  private reachIn() {
    const K = this.open, A = this.coarseLow, B = this.coarseHigh;
    for (let j = 1; j < M - 1; j++) for (let i = 1; i < M - 1; i++) {
      const n = j * M + i;
      if (K[n]) continue;
      let count = 0;
      for (const d of NEAR) {
        if (K[n + d] !== 1) continue;
        const w = 1 / ++count;
        const o = n * 4, p = (n + d) * 4;
        for (let c = 0; c < 4; c++) { A[o + c] += (A[p + c] - A[o + c]) * w; B[o + c] += (B[p + c] - B[o + c]) * w; }
      }
      if (count) K[n] = 2;
    }
    for (let n = 0; n < K.length; n++) if (K[n]) K[n] = 1;
  }
}

const NEAR = [-1, 1, -M, M];
const MIX = 0.9;

function soften(src: Float32Array, dst: Float32Array) {
  const r = M * 4;
  for (let j = 0; j < M; j++) {
    const u = j ? -r : 0, d = j < M - 1 ? r : 0;
    for (let i = 0; i < M; i++) {
      const l = i ? -4 : 0, e = i < M - 1 ? 4 : 0;
      for (let o = (j * M + i) * 4, end = o + 4; o < end; o++) dst[o] = (4 * src[o] + src[o + l] + src[o + e] + src[o + u] + src[o + d]) / 8;
    }
  }
}

const row0 = new Int32Array(SIZE), row1 = new Int32Array(SIZE), part = new Float64Array(SIZE);
for (let j = 0; j < SIZE; j++) {
  const f = Math.min(M - 1, Math.max(0, (j - 0.5) / 2)), a = Math.floor(f);
  row0[j] = a * M * 4; row1[j] = Math.min(M - 1, a + 1) * M * 4; part[j] = f - a;
}
const mixed = new Float64Array(M * 4);

function expand(src: Float32Array, dst: Float32Array, from: number, to: number) {
  const last = (M - 1) * 4;
  for (let j = from; j < to; j++) {
    const r0 = row0[j], r1 = row1[j], v = part[j];
    for (let c = 0; c < M * 4; c++) mixed[c] = src[r0 + c] + (src[r1 + c] - src[r0 + c]) * v;
    let o = j * SIZE * 4;
    for (let c = 0; c < 4; c++) dst[o + c] = mixed[c];
    o += 4;
    for (let p = 0; p < last; p += 4, o += 8) {
      for (let c = 0; c < 4; c++) {
        const x = mixed[p + c], y = mixed[p + 4 + c] - x;
        dst[o + c] = x + y * 0.25; dst[o + 4 + c] = x + y * 0.75;
      }
    }
    for (let c = 0; c < 4; c++) dst[o + c] = mixed[last + c];
  }
}
