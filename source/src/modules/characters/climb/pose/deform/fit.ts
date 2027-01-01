
import { BufferAttribute, Quaternion, Vector3 } from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Part } from '../../../detail/bind.ts';
import { triangles } from '../../../detail/surfaces.ts';
import { CHEST, HIPS, NB, SPINE, clav, fore, sx, thigh, upper, type Rig } from '../../../rig.ts';
import type { N, Vertex } from '../lane.ts';
import { RANGE } from '../slots.ts';
import { read } from '../store.ts';

const T: N = TSL;
const { If, cos, floor, dot, float, max, min, mix, normalize, select, sin, smoothstep, vec3 } = T;

export const FIT = 'aFit';
export const SLOT = RANGE.deform[0] + 16;
export const HEM = 1, SLEEVE = 2 ** 21, SLOPE = 0.6;

export const FITTING = {
  ease: 0.7, easeMost: 0.025,
  snug: 0.17,
  idle: 0.35,
  hang: 1.0,
  tuck: 0.7,
  free: 0.006,
  gap: 0.005, room: 0.035,
};

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const sm = (x: number, a: number, b: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const TURN = Math.PI * 2;

interface Body { p: Part; A: Float32Array; kind: Uint8Array; arm: [Float32Array, Float32Array]; leg: Float32Array; top: boolean; mark?: Float32Array }

function survey(p: Part, top: boolean): Body {
  const n = p.n, kind = new Uint8Array(n), S = p.g.attributes.aSurf, arm: [Float32Array, Float32Array] = [new Float32Array(n), new Float32Array(n)], leg = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    kind[i] = S && S.count === n ? Math.round(S.getX(i)) : p.S[i];
    for (let c = i * 4; c < i * 4 + 4; c++) {
      const b = p.B[c], w = p.W[c];
      if (b >= thigh(0)) leg[i] += w;
      else if (b >= upper(1)) arm[1][i] += w;
      else if (b >= upper(0) && b < clav(1)) arm[0][i] += w;
    }
  }
  return { p, A: new Float32Array(n * 4), kind, arm, leg, top };
}
const put = (A: Float32Array, i: number, x: number, y: number, z: number, w: number) => { A[i * 4] = x; A[i * 4 + 1] = y; A[i * 4 + 2] = z; A[i * 4 + 3] = w; };
const isCloth = (k: number) => k <= 6 && k !== 5;

function samples(p: Part, lo: number, hi: number, use: (i: number) => boolean, f: (x: number, y: number, z: number) => void) {
  const P = p.P, I = triangles(p.g);
  for (let i = 0; i < p.n; i++) { const y = P[i * 3 + 1]; if (y > lo && y < hi && use(i)) f(P[i * 3], y, P[i * 3 + 2]); }
  for (let t = 0; t + 2 < I.length; t += 3) {
    const a = I[t] * 3, ya = P[a + 1];
    if (ya < lo - 0.08 || ya > hi + 0.08 || !use(I[t])) continue;
    const b = I[t + 1] * 3, c = I[t + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - ya, uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - ya, vz = P[c + 2] - P[a + 2];
    const k = Math.min(6, Math.ceil(Math.sqrt(Math.max(ux * ux + uy * uy + uz * uz, vx * vx + vy * vy + vz * vz)) / 0.012));
    if (k < 2) { f(P[a] + (ux + vx) / 3, ya + (uy + vy) / 3, P[a + 2] + (uz + vz) / 3); continue; }
    for (let i = 0; i < k; i++) for (let j = 0; j < k - i; j++) {
      const u = (i + 1 / 3) / k, v = (j + 1 / 3) / k;
      f(P[a] + ux * u + vx * v, ya + uy * u + vy * v, P[a + 2] + uz * u + vz * v);
    }
  }
}

function blur(G: Float32Array, rows: number, cols: number, passes: number, down = true) {
  const H = new Float32Array(G.length);
  for (let k = 0; k < passes; k++) {
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const o = r * cols;
      H[o + c] = 0.25 * G[o + ((c + cols - 1) % cols)] + 0.5 * G[o + c] + 0.25 * G[o + ((c + 1) % cols)];
    }
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      G[i] = down ? 0.25 * H[Math.max(0, r - 1) * cols + c] + 0.5 * H[i] + 0.25 * H[Math.min(rows - 1, r + 1) * cols + c] : H[i];
    }
  }
  return G;
}
function sample(G: Float32Array, rows: number, cols: number, u: number, v: number) {
  u = clamp(u, 0, rows - 1);
  const r0 = Math.floor(u), r1 = Math.min(rows - 1, r0 + 1), fu = u - r0, c = Math.floor(v), fv = v - c;
  const c0 = ((c % cols) + cols) % cols, c1 = (c0 + 1) % cols;
  const a = G[r0 * cols + c0] * (1 - fv) + G[r0 * cols + c1] * fv, b = G[r1 * cols + c0] * (1 - fv) + G[r1 * cols + c1] * fv;
  return a * (1 - fu) + b * fu;
}
const colOf = (a: number, cols: number) => (a + Math.PI) / TURN * cols;

const ROWS = 14, COLS = 12, T0 = -0.3, STEP = 0.1;

function fitSleeve(R: Vector3[], bodies: Body[], s: number, U: typeof FITTING) {
  const C = R[upper(s)], L = C.y - R[fore(s)].y, o = sx(s), reach = L * 0.6;
  const G = new Float32Array(ROWS * COLS), skin = new Float32Array(ROWS * COLS);
  for (const b of bodies) for (const into of [G, skin]) samples(b.p, C.y - L * 1.2, C.y + L * 0.4, (i) => b.arm[s][i] >= 0.2 && (into === skin ? b.kind[i] === 7 : b.kind[i] < 7), (x, y, z) => {
    const ox = (x - C.x) * o, oz = z - C.z, t = (C.y - y) / L, r = Math.hypot(ox, oz);
    if (t < T0 || t >= T0 + ROWS * STEP || r > reach) return;
    const cell = Math.floor((t - T0) / STEP) * COLS + (Math.floor(colOf(Math.atan2(oz, ox), COLS)) % COLS);
    if (r > into[cell]) into[cell] = r;
  });
  const ref = new Float32Array(COLS);
  let seen = 0, mean = 0;
  for (let c = 0; c < COLS; c++) {
    let sum = 0, n = 0;
    for (let r = 9; r < 13; r++) if (G[r * COLS + c] > 0) { sum += G[r * COLS + c]; n++; }
    if (n >= 2) { ref[c] = sum / n; mean += ref[c]; seen++; }
  }
  if (seen < COLS * 0.6) return 0;
  mean /= seen;
  for (let c = 0; c < COLS; c++) if (!ref[c]) ref[c] = mean;
  blur(ref, 1, COLS, 2, false);
  const snug = U.snug * sm(mean / L, 0.17, 0.23);
  const D = new Float32Array(ROWS * COLS), most = new Float32Array(ROWS * COLS).fill(1);
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
    const i = r * COLS + c, t = T0 + (r + 0.5) * STEP, outer = Math.cos(((c + 0.5) / COLS) * TURN - Math.PI);
    D[i] = Math.min(U.easeMost, Math.max(0, G[i] - ref[c]) * U.ease) * sm(outer, -0.9, -0.3) * (1 - sm(t, 0.6, 1.0));
    if (skin[i] > 0) most[i] = Math.max(0, G[i] - skin[i] - 0.008);
  }
  blur(D, ROWS, COLS, 3);
  const lim = most.slice();
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    const j = clamp(r + dr, 0, ROWS - 1) * COLS + ((c + dc + COLS) % COLS);
    if (lim[j] < most[r * COLS + c]) most[r * COLS + c] = lim[j];
  }
  const dome = -0.15 * L;
  const at = (ox: number, oy: number, oz: number, out: number[]) => {
    const t = -oy / L, vy = Math.max(0, oy - dome), r = Math.hypot(ox, vy, oz) || 1e-4;
    const v = colOf(Math.atan2(oz, ox), COLS) - 0.5, u = (t - T0) / STEP - 0.5;
    const w = sm(ox / L, -0.36, 0) * (1 - sm(t, 0.3, 1.1)) * (1 - sm(r, reach * 0.8, reach * 1.1));
    const d = Math.min((snug * Math.min(r, mean * 1.3) + sample(D, ROWS, COLS, u, v)) * w, sample(most, ROWS, COLS, u, v), r * 0.4);
    out[0] = (-ox / r) * d * o; out[1] = (-vy / r) * d; out[2] = (-oz / r) * d;
    return d;
  };
  let count = 0;
  const off = [0, 0, 0], tmp = [0, 0, 0], h = L * 0.1;
  for (const b of bodies) {
    const P = b.p.P;
    let worn = 0;
    for (let i = 0; i < b.p.n && worn < 20; i++) if (b.arm[s][i] > 0.5) worn++;
    if (worn < 20) continue;
    for (let i = 0; i < b.p.n; i++) {
      if (b.kind[i] > 6) continue;
      const ox = (P[i * 3] - C.x) * o, oy = P[i * 3 + 1] - C.y, oz = P[i * 3 + 2] - C.z;
      if (ox < -0.36 * L || oy > 0.5 * L || oy < -1.1 * L || Math.abs(oz) > reach * 1.1) continue;
      if (at(ox, oy, oz, off) < 0.0003) continue;
      const slope = (at(ox, oy + h, oz, tmp) - at(ox, oy - h, oz, tmp)) / (2 * h);
      put(b.A, i, off[0], off[1], off[2], SLEEVE + s * 256 + Math.round((clamp(slope / SLOPE, -1, 1) * 0.5 + 0.5) * 255));
      count++;
    }
  }
  return count;
}

const AROUND = 16;
const STRIDE = [1.0, 0.5];
const STEPS = 32, LOSS = 0.002, THICK = 0.012;
const JOINED = 0.015;
const HUNG = 0.25, FINE_LOSS = JOINED / (STEPS - 1);
export interface Hem {   carry: number[]; length: number; count: number; joined?: boolean }
export type HipHold = (p: Part, i: number, s: number, out: number[]) => boolean;

const PT = 9;
function cloud(list: Body[], lo: number, hi: number, cz: number, use: (b: Body, i: number) => boolean, hold?: HipHold) {
  let C = new Float32Array(PT * 8192), len = 0;
  const h = [0, 0];
  for (const b of list) {
    const { P, B, W, n } = b.p, I = triangles(b.p.g), L = new Float32Array(n * 6).fill(-1);
    const legs = (i: number) => {
      if (L[i * 6] >= 0) return;
      for (let s = 0; s < 2; s++) {
        let f = 0;
        for (let c = i * 4; c < i * 4 + 4; c++) if (B[c] >= thigh(s) && B[c] < thigh(s) + 4) f += W[c];
        h[0] = f; h[1] = 0;
        hold?.(b.p, i, s, h);
        const o = i * 6 + s * 3;
        L[o] = f; L[o + 1] = h[0]; L[o + 2] = h[1];
      }
    };
    for (let t = 0; t + 2 < I.length; t += 3) {
      const i = I[t], a = i * 3, ya = P[a + 1];
      if (ya < lo - 0.1 || ya > hi + 0.1 || !use(b, i)) continue;
      const j = I[t + 1], k = I[t + 2], p = j * 3, q = k * 3;
      const e = Math.max(Math.abs(P[p] - P[a]) + Math.abs(P[p + 1] - ya) + Math.abs(P[p + 2] - P[a + 2]), Math.abs(P[q] - P[a]) + Math.abs(P[q + 1] - ya) + Math.abs(P[q + 2] - P[a + 2]));
      const m = Math.min(6, Math.max(1, Math.ceil(e / 0.022)));
      legs(i);
      for (let r = 0; r < m; r++) for (let c = 0; c < m - r; c++) {
        const u = (r + 1 / 3) / m, v = (c + 1 / 3) / m, w = 1 - u - v;
        const y = ya * w + P[p + 1] * u + P[q + 1] * v;
        if (y < lo || y > hi) continue;
        const x = P[a] * w + P[p] * u + P[q] * v, z = P[a + 2] * w + P[p + 2] * u + P[q + 2] * v;
        if (x * x + (z - cz) * (z - cz) > 0.16) continue;
        if (len + PT > C.length) { const G = new Float32Array(C.length * 2); G.set(C); C = G; }
        C[len] = x; C[len + 1] = y; C[len + 2] = z;
        for (let o = 0; o < 6; o++) C[len + 3 + o] = L[i * 6 + o];
        len += PT;
      }
    }
  }
  return C.subarray(0, len);
}

function taper(G: Float32Array, step: number) {
  const n = G.length;
  for (let pass = 0; pass < 2; pass++) {
    for (let c = 0; c < n; c++) G[(c + 1) % n] = Math.min(G[(c + 1) % n], G[c] + step);
    for (let c = n; c > 0; c--) G[c - 1] = Math.min(G[c - 1], G[c % n] + step);
  }
  return G;
}

function fitHem(R: Vector3[], bodies: Body[], U: typeof FITTING, hold?: HipHold): Hem | null {
  const hip = R[thigh(0)].y, chest = R[CHEST].y, cz = R[HIPS].z * 0.8;
  const armOf = (b: Body, i: number) => b.arm[0][i] + b.arm[1][i];
  let outer: Body | null = null, widest = 0, low = 0;
  const info = new Set<Body>();
  for (const b of bodies) {
    if (!b.top && !b.mark) continue;
    const P = b.p.P, ys: number[] = [];
    let r = 0, n = 0, cloth = 0, x0 = 9, x1 = -9;
    for (let i = 0; i < b.p.n; i++) {
      if (armOf(b, i) > 0.3 || (b.mark && b.mark[i] <= 0.75)) continue;
      const x = P[i * 3], y = P[i * 3 + 1];
      ys.push(y); x0 = Math.min(x0, x); x1 = Math.max(x1, x);
      if (isCloth(b.kind[i])) cloth++;
      if (y < chest && y > hip - 0.15) { r += Math.hypot(x, P[i * 3 + 2] - cz); n++; }
    }
    if (n < 30 || cloth < ys.length * 0.7 || x0 > -0.05 || x1 < 0.05) continue;
    const lo = Float32Array.from(ys).sort()[Math.floor(ys.length * 0.01)];
    info.add(b);
    if (lo < chest && r / n > widest) { outer = b; widest = r / n; low = lo; }
  }
  if (!outer) return null;
  const O = outer, length = clamp(chest - low + 0.05, 0.22, 0.42), topY = low + length;
  const fall = (y: number) => { const k = Math.min(1, ((topY - y) / length) * 1.15); return k <= 0 ? 0 : k * k * (3 - 2 * k); };

  const SUB = 6, FINE = AROUND * SUB, LAYER = 0.015, band0 = low - 0.03;
  const LAYERS = Math.ceil((length * 0.6 + 0.03) / LAYER), band1 = band0 + LAYERS * LAYER, CELLS = FINE * LAYERS;
  const colAt = (x: number, z: number) => Math.floor(colOf(Math.atan2(x, z), FINE)) % FINE;
  const use = (b: Body, i: number) => armOf(b, i) <= 0.3 && b.kind[i] <= 7;
  const out = new Float32Array(CELLS), inner = new Float32Array(CELLS), under = new Float32Array(CELLS);
  const lay = (C: Float32Array, s: number, th: number, into: Float32Array, least?: Float32Array) => {
    into.fill(0); least?.fill(9);
    const J = R[thigh(s)], cs = Math.cos(th), sn = Math.sin(th);
    const o = 3 + s * 3 + (th > 0 ? 1 : 0);
    for (let i = 0; i < C.length; i += PT) {
      const x = C[i], f = th ? C[i + o] : 0;
      let y = C[i + 1], z = C[i + 2] - cz;
      if (f > 0) {
        const oy = y - J.y, oz = C[i + 2] - J.z, k = C[i + 5 + s * 3];
        let c = 1 - f + f * cs, q = f * sn;
        if (k > 0) { c += (Math.cos(f * th) - c) * k; q += (Math.sin(f * th) - q) * k; }
        y = J.y + oy * c - oz * q; z = J.z - cz + oy * q + oz * c;
      }
      const l = Math.floor((y - band0) / LAYER);
      if (l < 0 || l >= LAYERS) continue;
      const cell = l * FINE + colAt(x, z), r = Math.sqrt(x * x + z * z);
      if (r > into[cell]) into[cell] = r;
      if (least && r < least[cell]) least[cell] = r;
    }
  };
  const M = O.mark;
  const hemCloud = cloud([O], band0 - 0.04, band1 + 0.04, cz, M ? (b, i) => use(b, i) && M[i] > 0.75 : use, hold);
  lay(hemCloud, 0, 0, out, inner);
  const riders = new Set<Body>([O]);
  const rim = new Float32Array(FINE);
  for (let i = 0; i < 8 * FINE; i++) rim[i % FINE] = Math.max(rim[i % FINE], out[i]);
  for (const b of bodies) {
    if (b === O || info.has(b)) continue;
    let n = 0, on = 0;
    const P = b.p.P;
    for (let i = 0; i < b.p.n; i++) {
      const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2] - cz;
      if (y < band0 || y > topY) continue;
      n++;
      const c = colAt(x, z);
      if (b.kind[i] <= 6 && armOf(b, i) < 0.3 && b.leg[i] < 0.4 && rim[c] > 0 && Math.hypot(x, z) > rim[c] - 0.015) on++;
    }
    if (n > 0 && n > b.p.n * 0.8 && on > n * 0.7) riders.add(b);
  }
  const below = cloud(bodies.filter((b) => !riders.has(b)), band0 - 0.14, band1 + 0.03, cz, use, hold);

  const seen: number[] = [];
  const measure = (s: number, th: number) => {
    lay(hemCloud, s, th, out, inner); lay(below, s, th, under);
    const G = new Float32Array(AROUND).fill(NaN);
    for (let c = 0; c < AROUND; c++) {
      seen.length = 0;
      for (let l = 0; l < LAYERS; l++) {
        const w = Math.max(0.4, fall(band0 + (l + 0.5) * LAYER));
        for (let q = 0; q < SUB; q++) {
          const i = l * FINE + c * SUB + q;
          if (out[i] > 0 && under[i] > 0) seen.push((Math.max(inner[i], out[i] - THICK) - under[i] - U.gap) / w);
        }
      }
      if (seen.length < 3) continue;
      seen.sort((a, b) => a - b);
      G[c] = clamp(seen[Math.floor(seen.length / 16)], -0.05, 0.08);
    }
    return G;
  };
  const rest = M ? new Float32Array(AROUND).fill(JOINED) : measure(0, 0);
  let known = 0, sum = 0;
  for (const v of rest) if (!Number.isNaN(v)) { sum += clamp(v, 0, U.room); known++; }
  const base = rest.map((v) => (Number.isNaN(v) ? (known ? Math.min(sum / known, 0.015) : 0.006) : v));
  const shape = (G: Float32Array) => taper(G.map((v) => Math.min(v, U.room)), 0.006);
  const room = shape(base).map((v) => Math.max(0, v));
  const loss = [0, 1, 2, 3].map((j) => {
    if (M) {
      const o = sx(j >> 1), d = j & 1 ? 1 : -1;
      return room.map((v, c) => {
        const a = ((c + 0.5) / AROUND) * TURN - Math.PI;
        return v * sm(Math.sin(a) * o, -0.6, 0.6) * sm(Math.cos(a) * d, -0.5, 0.7);
      });
    }
    const G = shape(measure(j >> 1, j & 1 ? -STRIDE[1] : STRIDE[0]).map((v, c) => (Number.isNaN(v) ? base[c] : v)));
    return G.map((v, c) => Math.max(0, room[c] - v));
  });

  let gapL = 0, gapR = 0;
  if (M) for (let i = 0; i < O.p.n; i++) {
    const y = O.p.P[i * 3 + 1];
    if (M[i] < 0.25 || M[i] > 0.75 || y < low || y > topY) continue;
    const x = O.p.P[i * 3];
    if (x < 0) gapL = Math.max(gapL, -x); else gapR = Math.max(gapR, x);
  }
  const joined = (x: number, y: number, z: number) => {
    if (!M) return 1;
    let k = sm(y, low - 0.12, low + 0.01) * sm(Math.hypot(x, z), 0.04, 0.12);
    if (gapL > 0 && gapR > 0) {
      const across = sm(Math.abs(x), 0, (x < 0 ? gapL : gapR) + 0.04);
      k *= 1 - (1 - across) * sm(-z, 0, 0.08);
    }
    return k;
  };
  const carry = new Float64Array(3);
  let count = 0, total = 0;
  for (const b of riders) {
    const { P, B, W, n } = b.p;
    for (let i = 0; i < n; i++) {
      const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2] - cz;
      if (y >= topY || b.kind[i] > 6 || b.A[i * 4 + 3] > 0) continue;
      const u = Math.min(1.1, (topY - y) / length), w = fall(y) * (1 - sm(armOf(b, i), 0.05, 0.3)) * (b === O ? joined(x, y, z) : 1);
      if (w < 0.005) continue;
      const a = Math.atan2(x, z), v = colOf(a, AROUND) - 0.5;
      let code = 0;
      if (M) {
        for (let j = 3; j >= 0; j--) code = code * STEPS + Math.min(STEPS - 1, Math.round((sample(loss[j], 1, AROUND, 0, v) * w) / FINE_LOSS));
      } else for (let j = 3; j >= 0; j--) code = code * STEPS + Math.min(STEPS - 1, Math.ceil((sample(loss[j], 1, AROUND, 0, v) * w) / LOSS - 0.05));
      put(b.A, i, length * w, sample(room, 1, AROUND, 0, v) * w, a, HEM + code);
      count++;
      if (u > 0.6) for (let c = i * 4; c < i * 4 + 4; c++) { const j = B[c] <= CHEST ? B[c] : HIPS; carry[j] += W[c]; total += W[c]; }
    }
  }
  if (!count || !total) return null;
  return { carry: Array.from(carry, (v) => v / total), length, count, ...(M ? { joined: true } : {}) };
}

export interface Fit { hem: Hem | null; count: number }

export function layFit(rig: Rig, parts: Part[], hangs: (R: Vector3[], p: Part) => boolean, U = FITTING, hold?: HipHold, marks?: Map<Part, Float32Array>): Fit {
  const bodies = parts.filter((p) => p.kind === 'body').map((p) => survey(p, hangs(rig.rest, p)));
  if (marks) for (const b of bodies) if (!b.top) b.mark = marks.get(b.p);
  let count = fitSleeve(rig.rest, bodies, 0, U) + fitSleeve(rig.rest, bodies, 1, U);
  const hem = fitHem(rig.rest, bodies, U, hold);
  count += hem?.count ?? 0;
  for (const b of bodies) b.p.g.setAttribute(FIT, new BufferAttribute(b.A, 4));
  return { hem, count };
}

const qa = new Quaternion(), qb = new Quaternion(), d = new Vector3(), g = new Vector3(), swing = [0, 0];
const rel = (t: Float32Array, at: number, from: number, to: number) =>
  d.set(0, -1, 0).applyQuaternion(qa.fromArray(t, at + from * 8).invert().multiply(qb.fromArray(t, at + to * 8)));

export function driveFit(t: Float32Array, at: number, F: Fit, gain: number, U = FITTING) {
  const i = at + (NB + SLOT) * 8, k = Math.min(gain, 1.2);
  for (let s = 0; s < 2; s++) {
    rel(t, at, clav(s), upper(s));
    const bend = Math.acos(clamp(-d.y, -1, 1)), fwd = Math.abs(Math.atan2(-d.z, -d.y));
    const on = Math.max(sm(fwd, 0.1, 0.45), sm(bend, 0.3, 0.7));
    t[i + s] = (U.idle + (1 - U.idle) * on) * (1 - 0.6 * sm(bend, 1.3, 2.2)) * k;
    rel(t, at, HIPS, thigh(s));
    swing[s] = Math.atan2(-d.z, -d.y);
  }
  t[i + 2] = t[i + 3] = 0;
  t.fill(0, i + 4, i + 16);
  if (!F.hem) return;
  g.set(0, 0, 0);
  for (let b = HIPS; b <= CHEST; b++) if (F.hem.carry[b] > 0) g.addScaledVector(d.set(0, -1, 0).applyQuaternion(qa.fromArray(t, at + b * 8).invert()), F.hem.carry[b]);
  g.normalize();
  const lean = Math.hypot(g.x, g.z), seated = sm(Math.min(swing[0], swing[1]), 0.7, 1.2);
  const live = (1 - seated) * (1 - sm(lean, 0.6, 0.9)) * k;
  const pull = (U.hang * sm(lean, 0.06, 0.16) * live) / Math.max(-g.y, 0.6);
  t[i + 2] = g.x * pull; t[i + 3] = g.z * pull;
  const stride = Math.max(sm(Math.max(Math.abs(swing[0]), Math.abs(swing[1])), 0.15, 0.6), sm(lean, 0.08, 0.25));
  t[i + 4] = U.tuck * stride * live;
  t[i + 5] = U.free;
  t[i + 6] = 1 / F.hem.length;
  if (F.hem.joined) {
    t[i + 2] *= HUNG; t[i + 3] *= HUNG;
  }
  const step = F.hem.joined ? FINE_LOSS : LOSS;
  for (let s = 0; s < 2; s++) {
    t[i + 8 + s * 2] = step * clamp(swing[s] / STRIDE[0], 0, 1.5);
    t[i + 9 + s * 2] = step * clamp(-swing[s] / STRIDE[1], 0, 1.5);
    t[i + 12 + s] = 0.008 * sm(swing[s], 0.2, 0.8) * live;
  }
}

const ease = (x: number, cap: number) => { const c = Math.max(cap, 1e-4), u = clamp(x / c, -20, 20); return (c * u) / Math.sqrt(Math.sqrt(1 + u ** 4)); };
const SLIDE = 0.8;

export function fitOffset(t: Float32Array, at: number, A: ArrayLike<number>, c: number, p: Vector3, out: Vector3) {
  const i = at + (NB + SLOT) * 8, w = A[c + 3];
  if (w < 0.5) return out.set(0, 0, 0);
  if (w > SLEEVE - 0.5) return out.set(A[c], A[c + 1], A[c + 2]).multiplyScalar(t[i + (w > SLEEVE + 255.5 ? 1 : 0)]);
  const ox = Math.sin(A[c + 2]), oz = Math.cos(A[c + 2]), dx = t[i + 2] * A[c], dz = t[i + 3] * A[c];
  const right = sm(p.x, -0.08, 0.08), front = sm(-oz, -0.2, 0.6);
  let code = w - HEM, room = A[c + 1];
  for (let j = 0; j < 4; j++) { const q = code % STEPS; room -= q * t[i + 8 + j]; code = (code - q) / STEPS; }
  room = Math.max(0, room);
  const more = t[i + 12] + (t[i + 13] - t[i + 12]) * right;
  const away = dx * ox + dz * oz - room * t[i + 4], along = dz * ox - dx * oz;
  const r = away < 0 ? -ease(-away, room) : ease(away, (t[i + 5] + more * front) * Math.min(1, A[c] * t[i + 6]));
  const s = ease(along, room * SLIDE);
  return out.set(ox * r - oz * s, 0, oz * r + ox * s);
}

const easeN = (x: N, cap: N) => {
  const c = max(cap, 1e-4).toVar(), u = min(max(x.div(c), -20), 20).toVar(), q = u.mul(u).toVar();
  return c.mul(u).div(T.sqrt(T.sqrt(q.mul(q).add(1))));
};

export function fitVertex(v: Vertex) {
  const a = read(FIT).toVar();
  If(a.w.greaterThan(0.5), () => {
    const [s0, s1] = v.slot(SLOT), A0 = s0.toVar();
    If(a.w.greaterThan(SLEEVE - 0.5), () => {
      const code = a.w.sub(SLEEVE).toVar(), side = floor(code.add(0.5).div(256)).toVar();
      const slope = code.sub(side.mul(256)).div(255).mul(2).sub(1).mul(SLOPE);
      const k = select(side.greaterThan(0.5), A0.y, A0.x).toVar();
      v.p.addAssign(a.xyz.mul(k));
      const face = dot(v.n, a.xyz).div(max(T.length(a.xyz), 1e-5)).negate();
      v.n.assign(normalize(v.n.add(vec3(0, slope.mul(k).mul(face), 0))));
    }).Else(() => {
      const A1 = s1.toVar(), [s2, s3] = v.slot(SLOT + 1), A2 = s2.toVar(), A3 = s3.toVar();
      const o = vec3(sin(a.z), 0, cos(a.z)).toVar(), side = vec3(o.z.negate(), 0, o.x).toVar();
      const dd = vec3(A0.z, 0, A0.w).mul(a.x).toVar();
      const right = smoothstep(-0.08, 0.08, T.positionGeometry.x).toVar(), front = smoothstep(-0.2, 0.6, o.z.negate());
      const code = floor(a.w.sub(HEM - 0.5)).toVar();
      const q1 = floor(code.div(STEPS)).toVar(), q2 = floor(q1.div(STEPS)).toVar(), q3 = floor(q2.div(STEPS)).toVar();
      const lost = T.vec4(code.sub(q1.mul(STEPS)), q1.sub(q2.mul(STEPS)), q2.sub(q3.mul(STEPS)), q3);
      const room = max(a.y.sub(dot(lost, A2)), 0).toVar();
      const away = dot(dd, o).sub(room.mul(A1.x)).toVar(), along = dot(dd, side);
      const share = min(a.x.mul(A1.z), 1).toVar();
      const cap = select(away.lessThan(0), room, A1.y.add(mix(A3.x, A3.y, right).mul(front)).mul(share));
      const r = easeN(away, cap).toVar();
      v.p.addAssign(o.mul(r).add(side.mul(easeN(along, room.mul(SLIDE)))));
      v.n.assign(normalize(v.n.add(vec3(0, r.mul(A1.z).mul(1.5).mul(dot(v.n, o)), 0))));
    });
  });
}
