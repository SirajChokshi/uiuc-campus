import type { Canopy } from '../gi/canopy.ts';
import type { City } from '../gi/city.ts';
import { CELL, PAD, SIZE, WIDE } from '../gi/grid.ts';
import { blockSide, blockUp } from '../gi/rays.ts';
import type { Surfaces } from '../gi/surfaces.ts';

export const DAYBOLD_STRENGTH = 1;

export const STEP = 4;
export const N = WIDE / STEP, M = SIZE / STEP, EDGE = PAD / STEP;
const METRES = CELL * STEP, ALL = N * N;
const LOW = 1, HIGH = 9, WALLS = 1.6;

const G0 = 1, G1 = 0.96, W0 = 0.55, W1 = 0.67, WU = 0.67;
const HOLD = Math.cos((1 * Math.PI) / 180);

const DIRS = 8;
const REACH = [0.5, 1, 1.7, 2.6, 3.8, 5.5, 8];
const STEPS = REACH.length;
const dx = new Float64Array(DIRS), dz = new Float64Array(DIRS);
const offs = new Int32Array(DIRS * STEPS), dist = new Float64Array(STEPS);
const near0 = new Float64Array(STEPS), near1 = new Float64Array(STEPS);
const lobeA = new Int32Array(DIRS), lobeB = new Int32Array(DIRS), la = new Float64Array(DIRS), lb = new Float64Array(DIRS);
const band = (s: number) => (s < 0 ? -0.5 * blockSide(-s) : 0.5 * blockSide(s));
{
  let c0 = -0.5, c1 = -0.5;
  for (let s = 0; s < STEPS; s++) {
    const r = (dist[s] = REACH[s] * METRES), edge = s < STEPS - 1 ? ((REACH[s] + REACH[s + 1]) / 2) * METRES : 1e4;
    const a = band(-LOW / edge), b = band(-HIGH / edge);
    near0[s] = (2 * (a - c0)) / (1 + (r * r) / 81); near1[s] = (1.2 * (b - c1)) / (1 + (r * r) / 576);
    c0 = a; c1 = b;
  }
  for (let d = 0; d < DIRS; d++) {
    const a = ((d + 0.3) / DIRS) * Math.PI * 2;
    dx[d] = Math.cos(a); dz[d] = Math.sin(a);
    lobeA[d] = dx[d] > 0 ? 0 : 1; lobeB[d] = dz[d] > 0 ? 2 : 3;
    la[d] = (Math.abs(dx[d]) * Math.PI) / DIRS; lb[d] = (Math.abs(dz[d]) * Math.PI) / DIRS;
    for (let s = 0; s < STEPS; s++) offs[d * STEPS + s] = Math.round(dz[d] * REACH[s]) * N + Math.round(dx[d] * REACH[s]);
  }
}

const reflect = (c: Float32Array, k: number) => {
  const l = 0.2126 * c[k * 3] + 0.7152 * c[k * 3 + 1] + 0.0722 * c[k * 3 + 2];
  return 0.1 + 0.6 * (l < 0.45 ? l : 0.45);
};

const R0 = EDGE - 2, RN = M + 4;
const KEEP = 72;
const PER = 5;
const NEXT = [-1, 1, -N, N];

export class Coarse {
  readonly A = new Float32Array(ALL * 4);
  readonly B = new Float32Array(ALL * 4);
  readonly C = new Float32Array(ALL);
  private occ = new Float32Array(ALL);
  private base = new Float32Array(ALL);
  private top = new Float32Array(ALL);
  private lit = new Float32Array(ALL);
  private line = new Float32Array(ALL);
  private glow = new Float32Array(ALL);
  private alb = new Float32Array(ALL);
  private leaf = new Float32Array(ALL);
  private nx = new Float32Array(ALL);
  private nz = new Float32Array(ALL);
  private src = new Float32Array(ALL);
  private from = new Float32Array(ALL);
  private state = new Uint8Array(ALL);
  private acc = new Float64Array(8);
  private facing = new Float64Array(DIRS);

  private keptX = new Int32Array(KEEP * KEEP).fill(0x7fffffff);
  private keptZ = new Int32Array(KEEP * KEEP);
  private open = new Uint8Array(KEEP * KEEP * DIRS);
  private walls = new Uint8Array(KEEP * KEEP * DIRS);
  private at = new Int16Array(KEEP * KEEP * DIRS * 2);
  private w = new Float32Array(KEEP * KEEP * DIRS * 2 * PER);
  private kept = new Float32Array(KEEP * KEEP * 9);
  private age = new Int32Array(KEEP * KEEP);
  private turn = 0;
  private held = [0, 0, 0];
  fresh = true;
  x = 0; z = 0;
  private city: City; private surf: Surfaces; private canopy: Canopy;

  constructor(city: City, surf: Surfaces, canopy: Canopy) { this.city = city; this.surf = surf; this.canopy = canopy; }

  *solve(L: readonly number[], exact = false): Generator<void, void, unknown> {
    const x = Math.round(this.city.g.x0 / METRES), z = Math.round(this.city.g.z0 / METRES), H = this.held;
    const agree = L[0] * H[0] + L[1] * H[1] + L[2] * H[2], still = x === this.x && z === this.z;
    this.fresh = this.turn === 0 || agree < HOLD || ((still || exact) && agree < 0.999999);
    this.x = x; this.z = z;
    if (this.fresh) { H[0] = L[0]; H[1] = L[1]; H[2] = L[2]; this.turn++; }
    this.sample();
    this.shine(H);
    yield;
    for (let j = R0; j < R0 + RN; j += 17) { this.light(H[0], H[2], j, Math.min(j + 17, R0 + RN)); yield; }
    this.fill();
  }

  private sample() {
    const { ground, top, solid } = this.city, F = this.surf.floor, W = this.surf.wall, D = this.canopy.dense;
    const { occ, base, alb, glow, leaf, nx, nz } = this, T = this.top;
    for (let j = 0, c = 0; j < N; j++) for (let i = 0; i < N; i++, c++) {
      const k0 = j * STEP * WIDE + i * STEP;
      let s = 0, h = 0, a = 0, w = 0, l = 0;
      for (let v = 0; v < STEP; v += 2) {
        for (let k = k0 + v * WIDE + (v >> 1), e = k0 + v * WIDE + STEP; k < e; k += 2) {
          if (solid[k] !== 0) { if (s === 0) w = reflect(W, k); s++; h += top[k]; }
          else { if (top[k] <= ground[k] + 1.5) a += reflect(F, k); l += D[k]; }
        }
      }
      const o = 4 - s, g = ground[k0 + WIDE + 1];
      base[c] = g; occ[c] = s * 0.25; T[c] = s > 0 ? h / s : g;
      alb[c] = w * WALLS;
      glow[c] = o > 0 ? a / o : reflect(F, k0); leaf[c] = o > 0 ? l / o : 0;
    }
    nx.fill(0); nz.fill(0);
    for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
      const k = j * N + i;
      if (occ[k] === 0) continue;
      const edge = T[k] - 2;
      let gx = 0, gz = 0;
      for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) {
        const q = k + v * N + u, e = T[q] > edge ? 1 - occ[q] : 1;
        gx += u * e; gz += v * e;
      }
      const len = Math.sqrt(gx * gx + gz * gz);
      if (len > 0.3) { nx[k] = gx / len; nz[k] = gz / len; }
    }
  }

  private ray(r: number, k: number, d: number) {
    const { occ, base, top, nx, nz, at, w } = this, onRoof = occ[k] >= 1, y = onRoof ? top[k] : base[k];
    let s0 = -1e3, s1 = -1e3, c0 = -0.5, c1 = -0.5, u0 = 0, prev = k, found = 0, open = STEPS;
    for (let n = 0; n < STEPS; n++) {
      const o = offs[d * STEPS + n], q = k + o, t = top[q] - y;
      const wall = occ[q] > 0 && t > 1 && (onRoof || (q !== k ? occ[q] >= 0.5 || (occ[q] > occ[prev] && occ[q] > 0.2) : nx[k] * dx[d] + nz[k] * dz[d] < -0.3));
      if (!wall) {
        const gq = occ[q] >= 1 ? top[q] : base[q];
        const edge = n < STEPS - 1 ? (dist[n] + dist[n + 1]) / 2 : 1e4, h0 = (gq - y - LOW) / edge, h1 = (gq - y - HIGH) / edge;
        if (h0 > s0) { s0 = h0; c0 = band(h0); }
        if (h1 > s1) { s1 = h1; c1 = band(h1); }
        prev = q; continue;
      }
      if (open === STEPS) open = n;
      const inv = 1 / Math.max(dist[n] - 1.5, 1.5), h0 = (t - LOW) * inv, h1 = (t - HIGH) * inv;
      if (h0 <= s0 && h1 <= s1) continue;
      let a = 0, b = 0, u = 0;
      const hide = Math.max(0, s0 / inv + LOW);
      if (h0 > s0) { const c = band(h0), v = h0 > 0 ? blockUp(h0) : 0; a = c - c0; u = Math.max(0, v - u0); s0 = h0; c0 = c; if (v > u0) u0 = v; }
      if (h1 > s1) { const c = band(h1); b = c - c1; s1 = h1; c1 = c; }
      prev = q;
      let slot = found;
      if (found === 2) {
        const e0 = r * 2 * PER, p = w[e0] + w[e0 + 1], p2 = w[e0 + PER] + w[e0 + PER + 1];
        slot = p < p2 ? 0 : 1;
        if (a + b <= Math.min(p, p2)) continue;
      } else found++;
      const e = (r * 2 + slot) * PER;
      at[r * 2 + slot] = o; w[e] = a; w[e + 1] = b; w[e + 2] = u; w[e + 3] = y + hide; w[e + 4] = 1 / Math.max(t - hide, 0.5);
    }
    this.open[r] = open; this.walls[r] = found;
  }

  private shine(L: readonly number[]) {
    const { top, base, lit, line, glow, leaf, occ, alb, nx, nz, src, from } = this;
    const alongX = Math.abs(L[0]) >= Math.abs(L[2]);
    const major = Math.max(Math.abs(alongX ? L[0] : L[2]), 1e-4), minor = alongX ? L[2] : L[0];
    const sign = (alongX ? L[0] : L[2]) >= 0 ? 1 : -1;
    const drift = minor / major, drop = (METRES * Math.max(L[1], 0.05)) / major;
    const A = alongX ? 1 : N, B = alongX ? N : 1, whole = Math.floor(drift), part = drift - whole;
    for (let s = 0; s < N; s++) {
      const a = sign > 0 ? N - 1 - s : s, prev = (a + sign) * A;
      for (let b = 0; b < N; b++) {
        const k = a * A + b * B;
        let y = base[k];
        if (s > 0) {
          let b0 = b + whole, b1 = b0 + 1;
          if (b0 < 0) b0 = 0; else if (b0 >= N) b0 = N - 1;
          if (b1 < 0) b1 = 0; else if (b1 >= N) b1 = N - 1;
          const f = lit[prev + b0 * B] * (1 - part) + lit[prev + b1 * B] * part - drop;
          if (f > y) y = f;
        }
        line[k] = y; lit[k] = occ[k] >= 0.5 && top[k] > y ? top[k] : y;
      }
    }
    const sy = Math.max(L[1], 0), run = Math.min(24, 7 / Math.max(sy, 0.1)) / METRES;
    const fx = L[0] * run, fz = L[2] * run, oi = Math.floor(fx), oj = Math.floor(fz), tx = fx - oi, tz = fz - oj;
    const hl = Math.hypot(L[0], L[2]) || 1, ux = L[0] / hl, uz = L[2] / hl;
    for (let j = 0, k = 0; j < N; j++) for (let i = 0; i < N; i++, k++) {
      let w = 1 - (line[k] - (occ[k] >= 1 ? top[k] : base[k])) * 0.5;
      if (w > 0 && glow[k] > 0) {
        w = (w > 1 ? 1 : w) * sy;
        const a = i + oi, b = j + oj;
        if (a >= 0 && b >= 0 && a < N - 1 && b < N - 1) {
          const q = b * N + a, l0 = leaf[q] + (leaf[q + 1] - leaf[q]) * tx, l1 = leaf[q + N] + (leaf[q + N + 1] - leaf[q + N]) * tx;
          w *= 1 - 0.95 * (l0 + (l1 - l0) * tz);
        }
        glow[k] *= w;
      } else glow[k] = 0;
      if (alb[k] === 0) { src[k] = 0; continue; }
      const known = nx[k] !== 0 || nz[k] !== 0;
      const f = nx[k] * L[0] + nz[k] * L[2];
      src[k] = known ? (f > 0 ? alb[k] * f : 0) : -alb[k];
      let q = k + Math.round(known ? nz[k] : uz) * N + Math.round(known ? nx[k] : ux);
      if (q < 0 || q >= ALL) q = k;
      const l = occ[k] < 0.5 ? line[k] : line[q];
      from[k] = l > base[k] + 0.5 ? l : -1e4;
    }
  }

  private light(sx: number, sz: number, j0: number, j1: number) {
    const { A, B, C, glow, src, from, occ, open, walls, at, w, acc, facing, keptX, keptZ } = this;
    if (j0 === R0) { A.fill(0); B.fill(0); C.fill(0); }
    const S = DAYBOLD_STRENGTH, g0 = G0 * S, g1 = G1 * S, w0 = W0 * S, w1 = W1 * S, wu = ((WU * 1.6) / DIRS) * S;
    for (let d = 0; d < DIRS; d++) facing[d] = -0.9 * Math.max(0, -(dx[d] * sx + dz[d] * sz));
    const x0 = this.x, z0 = this.z, { kept, age, turn } = this;
    for (let j = j0; j < j1; j++) {
      const wz = z0 + j, row = (((wz % KEEP) + KEEP) % KEEP) * KEEP;
      for (let i = R0; i < R0 + RN; i++) {
        const k = j * N + i;
        const wx = x0 + i, slot = row + (((wx % KEEP) + KEEP) % KEEP);
        if (keptX[slot] !== wx || keptZ[slot] !== wz) {
          keptX[slot] = wx; keptZ[slot] = wz; age[slot] = 0;
          for (let d = 0; d < DIRS; d++) this.ray(slot * DIRS + d, k, d);
        }
        const m9 = slot * 9, k4 = k * 4;
        if (age[slot] === turn) {
          for (let c = 0; c < 4; c++) { A[k4 + c] = kept[m9 + c]; B[k4 + c] = kept[m9 + 4 + c]; }
          C[k] = kept[m9 + 8];
          continue;
        }
        age[slot] = turn;
        acc.fill(0);
        let up = 0;
        for (let d = 0, r = slot * DIRS; d < DIRS; d++, r++) {
          let e0 = 0, e1 = 0, f0 = 0, f1 = 0;
          const n = open[r], o = d * STEPS;
          for (let s = 0; s < n; s++) { const g = glow[k + offs[o + s]]; e0 += g * near0[s]; e1 += g * near1[s]; }
          for (let m = r * 2, end = m + walls[r]; m < end; m++) {
            const q = k + at[m];
            let s = src[q];
            if (s === 0) continue;
            if (s < 0) { s *= facing[d]; if (s <= 0) continue; }
            const e = m * PER, cut = (from[q] - w[e + 3]) * w[e + 4];
            if (cut > 0) { if (cut >= 1) continue; s *= 1 - cut; }
            f0 += s * w[e]; f1 += s * w[e + 1]; up += s * w[e + 2];
          }
          const v0 = e0 * g0 + f0 * w0, v1 = e1 * g1 + f1 * w1, a = lobeA[d], b = lobeB[d];
          acc[a] += v0 * la[d]; acc[b] += v0 * lb[d]; acc[a + 4] += v1 * la[d]; acc[b + 4] += v1 * lb[d];
        }
        for (let c = 0; c < 4; c++) { kept[m9 + c] = A[k4 + c] = acc[c]; kept[m9 + 4 + c] = B[k4 + c] = acc[c + 4]; }
        kept[m9 + 8] = C[k] = up * wu;
      }
    }
  }

  private fill() {
    const { occ, A, B, C, state } = this;
    state.fill(0);
    for (let j = R0; j < R0 + RN; j++) for (let i = R0; i < R0 + RN; i++) if (occ[j * N + i] < 1) state[j * N + i] = 1;
    for (let r = 0; r < 2; r++) {
      for (let j = R0; j < R0 + RN; j++) for (let i = R0; i < R0 + RN; i++) {
        const k = j * N + i;
        if (state[k] !== 0) continue;
        let n = 0;
        for (let d = 0; d < 4; d++) {
          const q = k + NEXT[d];
          if (state[q] !== 1) continue;
          const w = 1 / ++n;
          for (let c = 0; c < 4; c++) { A[k * 4 + c] += (A[q * 4 + c] - A[k * 4 + c]) * w; B[k * 4 + c] += (B[q * 4 + c] - B[k * 4 + c]) * w; }
          C[k] += (C[q] - C[k]) * w;
        }
        if (n > 0) state[k] = 2;
      }
      for (let k = 0; k < ALL; k++) if (state[k] === 2) state[k] = 1;
    }
  }
}
