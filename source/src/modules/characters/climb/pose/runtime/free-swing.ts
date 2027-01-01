

import { BufferAttribute, type Material } from 'three/webgpu';
import type { Part } from '../../../detail/bind.ts';
import { CHEST, HIPS, NB, NECK, fore, hand, shin, thigh, upper, type Rig } from '../../../rig.ts';
import { ATTR, FIRST_SLOT, LIMB } from './garment.ts';

export const NC = 12, NR = 4, NN = NC * NR;
const BASE = (NB + FIRST_SLOT) * 8;
export const SHARED_SLOT = FIRST_SLOT + NN / 4, SLEEVE_SLOT = SHARED_SLOT + 1, CUFF_SLOT = FIRST_SLOT + 17;
const SHARED = (NB + SHARED_SLOT) * 8, SLEEVES = (NB + SLEEVE_SLOT) * 8, CUFFS = (NB + FIRST_SLOT + 16) * 8;
export const SLEEVE = 20, CUFF = 40;
export const QMAX = 2047, SPAN = 0.4;
export const GUARD = 32, LMAX = QMAX - 2 * GUARD;
export const FOLD = { row: 0.12, col: 0.08, freq: 34, slant: 0.5, height: 0.008, bend: 0.4, shade: 0.7, dark: 0.2, lift: 0.14, sleeveFreq: 34, sleeve: 0.008, sleeveBend: 0.6 };

export const SWING = {
  grav: 5, inertia: 0.4, imax: 12, turn: 0.3, bob: 0.4,
  hold: 50, holdTop: 90, damp: 4.5, stiffBack: 0.6,
  drag: 0.4,
  follow: 0.5, followF: 0.2,
  part: 0.38, flare: 0.045, stream: 0.025, trail: 0.008, lift: 0.2, curve: 0.8, p0: 0.1, p1: 0.7,
  sweep: 0.16, kickOut: 0.03, kUp: 12, kDown: 8, flap: 0.025, flapRate: 20,
  sway: 0.05, twist: 0.04, wave: 0.022, tuck: 0.012, tug: 0.05, billow: 0.02,
  pend: 0.22, pendT: 0.5, pendW: 8, pendD: 0.3,
  most: 0.1, mostBack: 0.055, ahead: 0.02, aheadF: 0.015, aft: 0.03, aftEdge: 0.09, rise: 0.012, riseF: 0.025, frontOut: 0.09, backOut: 0.025,
  gap: 0.015, slid: 0.018,
  press: 0.5, bend: 0.7, shear: 0.2,
  smooth: 0.6, ease: 25, fbase: 0.4, rest: 1.1, calm: 0.45, settle: 0.85, drop: 0.6,
  lapOut: 0.065, lapDrop: 0.01, lapBack: -0.015, lapSide: 0.005, lapBunch: 0.006, lapFold: 0.5,
  sleeveKick: 0.3,
};

const len3 = (x: number, y: number, z: number) => Math.sqrt(x * x + y * y + z * z);
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const sm = (x: number, a: number, b: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const isArm = (b: number) => (b >= 7 && b <= 10) || (b >= 12 && b <= 15);
const isLeg = (b: number) => b >= 16;
const TAU = Math.PI * 2;

export function swingOf(m: Material | Material[] | undefined) {
  const x = (m as Material | undefined)?.userData?.free_swing;
  return typeof x === 'number' && Number.isFinite(x) && x > 0 ? Math.min(1.5, x) : 0;
}

class Cloud {
  p: Float64Array; b: Uint8Array; w: Float64Array;
  constructor(n: number) { this.p = new Float64Array(n * 3); this.b = new Uint8Array(n * 4); this.w = new Float64Array(n * 4); }
  set(i: number, acc: ArrayLike<number>) {
    const list: number[] = [];
    for (let b = 0; b < NB; b++) if (acc[b] > 1e-4) list.push(b);
    list.sort((a, c) => acc[c] - acc[a]);
    let sum = 0;
    for (let c = 0; c < 4; c++) { const b = list[c] ?? 0, w = c < list.length ? acc[b] : 0; this.b[i * 4 + c] = b; this.w[i * 4 + c] = w; sum += w; }
    if (sum <= 0) { this.b[i * 4] = HIPS; this.w[i * 4] = 1; return; }
    for (let c = 0; c < 4; c++) this.w[i * 4 + c] /= sum;
  }
}

const BM = new Float64Array(NB * 12), WM = new Float64Array(12);
function mat(T: Float32Array, i: number, M: Float64Array, o: number) {
  const x = T[i], y = T[i + 1], z = T[i + 2], w = T[i + 3];
  M[o] = 1 - 2 * (y * y + z * z); M[o + 1] = 2 * (x * y - z * w); M[o + 2] = 2 * (x * z + y * w); M[o + 3] = T[i + 4];
  M[o + 4] = 2 * (x * y + z * w); M[o + 5] = 1 - 2 * (x * x + z * z); M[o + 6] = 2 * (y * z - x * w); M[o + 7] = T[i + 5];
  M[o + 8] = 2 * (x * z - y * w); M[o + 9] = 2 * (y * z + x * w); M[o + 10] = 1 - 2 * (x * x + y * y); M[o + 11] = T[i + 6];
}
const HM = new Float64Array(12);
function bones(T: Float32Array, at: number, list: ArrayLike<number>) {
  for (let q = 0; q < list.length; q++) {
    const b = list[q], o = b * 12;
    mat(T, at + b * 8, WM, 0);
    const tx = WM[3] - HM[3], ty = WM[7] - HM[7], tz = WM[11] - HM[11];
    for (let r = 0; r < 3; r++) {
      const a = HM[r], c = HM[4 + r], d = HM[8 + r];
      BM[o + r * 4] = a * WM[0] + c * WM[4] + d * WM[8];
      BM[o + r * 4 + 1] = a * WM[1] + c * WM[5] + d * WM[9];
      BM[o + r * 4 + 2] = a * WM[2] + c * WM[6] + d * WM[10];
      BM[o + r * 4 + 3] = a * tx + c * ty + d * tz;
    }
  }
}
function skin(C: Cloud, i: number, out: Float64Array, o: number) {
  const x = C.p[i * 3], y = C.p[i * 3 + 1], z = C.p[i * 3 + 2];
  let X = 0, Y = 0, Z = 0;
  for (let c = i * 4; c < i * 4 + 4; c++) {
    const w = C.w[c];
    if (w <= 0) break;
    const m = C.b[c] * 12;
    X += w * (BM[m] * x + BM[m + 1] * y + BM[m + 2] * z + BM[m + 3]);
    Y += w * (BM[m + 4] * x + BM[m + 5] * y + BM[m + 6] * z + BM[m + 7]);
    Z += w * (BM[m + 8] * x + BM[m + 9] * y + BM[m + 10] * z + BM[m + 11]);
  }
  out[o] = X; out[o + 1] = Y; out[o + 2] = Z;
}
function turnBy(C: Cloud, i: number, x: number, y: number, z: number, out: Float64Array, o: number) {
  const m = C.b[i * 4] * 12;
  out[o] = BM[m] * x + BM[m + 1] * y + BM[m + 2] * z;
  out[o + 1] = BM[m + 4] * x + BM[m + 5] * y + BM[m + 6] * z;
  out[o + 2] = BM[m + 8] * x + BM[m + 9] * y + BM[m + 10] * z;
}
function joint(b: number, p: { x: number; y: number; z: number }, out: Float64Array, o: number) {
  const m = b * 12;
  out[o] = BM[m] * p.x + BM[m + 1] * p.y + BM[m + 2] * p.z + BM[m + 3];
  out[o + 1] = BM[m + 4] * p.x + BM[m + 5] * p.y + BM[m + 6] * p.z + BM[m + 7];
  out[o + 2] = BM[m + 8] * p.x + BM[m + 9] * p.y + BM[m + 10] * p.z + BM[m + 11];
}

const SA = 28, SY = 0.04;
const K_LOOSE = 0, K_FALL = 1, K_FRONT = 2, K_BACK = 3, K_PANEL = 4, K_HOLD = 5, K_WIDE = 6, K_AHEAD = 7, K_AFT = 8, K_RISE = 9, K_OUT = 10, K_FOLLOW = 11, K_TUCK = 12, K_SG = 13, K_DP = 14, K_PH = 15, KS = 16;

export interface Swing {
  gain: number; cz: number;
  grid: Cloud; hang: Cloud;
  out: Float64Array;
  K: Float64Array;
  links: Int16Array; linkK: Float64Array;
  shell: Cloud; shellN: Float64Array; rows: number;
  home: Int16Array; clear: Float64Array;
  used: number[];
  sleeves: boolean[]; cuffs: boolean[];
  src: { own: Part; members: number[][]; under: { p: Part; i: number }[] } | null;
}

function armOf(p: Part, i: number) { let a = 0; for (let c = i * 4; c < i * 4 + 4; c++) if (isArm(p.B[c])) a += p.W[c]; return a; }

export function laySwing(rig: Rig, own: Part, parts: Part[], gain: number, free?: (i: number) => number, within?: Float32Array): Swing | null {
  const R = rig.rest, P = own.P, mine = (i: number) => !within || within[i] > 0.75;
  const torso: number[] = [];
  for (let i = 0; i < own.n; i++) if (mine(i) && armOf(own, i) < 0.3) torso.push(i);
  if (torso.length < 100) return null;
  const ys = torso.map((i) => P[i * 3 + 1]).sort((a, b) => a - b), hem = ys[Math.floor(ys.length * 0.02)];
  let z0 = 9, z1 = -9;
  for (const i of torso) if (P[i * 3 + 1] < hem + 0.3) { z0 = Math.min(z0, P[i * 3 + 2]); z1 = Math.max(z1, P[i * 3 + 2]); }
  const cz = (z0 + z1) / 2;
  const ang = (x: number, z: number) => { const a = Math.atan2(x, -(z - cz)); return a < 0 ? a + TAU : a; };

  let top = Math.min(R[CHEST].y + 0.14, R[NECK].y - 0.16);
  if (free) {
    let t = -9;
    for (const i of torso) if (free(i) > 0.3) t = Math.max(t, P[i * 3 + 1]);
    if (t > hem + 0.2) top = Math.min(top, t + 0.03);
  }
  if (top - hem < 0.2) return null;

  const EB = 12, eR = new Float32Array(EB).fill(9), eL = new Float32Array(EB).fill(-9);
  const band = (y: number) => clamp(Math.floor(((y - hem) / (top - hem)) * EB), 0, EB - 1);
  const low = torso.filter((i) => P[i * 3 + 1] < top + 0.02);
  for (const i of low) {
    const a = ang(P[i * 3], P[i * 3 + 2]), k = band(P[i * 3 + 1]);
    if (a < Math.PI) eR[k] = Math.min(eR[k], a); else eL[k] = Math.max(eL[k], a);
  }
  const shut = (k: number) => eR[k] > 8 || eL[k] < -8 || eR[k] < 0.08 || eL[k] > TAU - 0.08;
  for (let k = 2; k < EB - 1; k++) if (shut(k)) return null;
  for (let k = 0; k < EB; k++) if (shut(k)) {
    let j = k; while (shut(j)) j += k < EB / 2 ? 1 : -1;
    eR[k] = eR[j]; eL[k] = eL[j];
  }
  const edge = (E: Float32Array, y: number) => {
    const f = clamp(((y - hem) / (top - hem)) * EB - 0.5, 0, EB - 1), k = Math.min(EB - 2, Math.floor(f));
    return E[k] + (E[k + 1] - E[k]) * (f - k);
  };
  const colOf = (u: number) => {
    const s = u < 0.5 ? u * 2 : (1 - u) * 2, c = (s ** 0.92) * (NC - 1) / 2;
    return u < 0.5 ? c : NC - 1 - c;
  };
  const place = (x: number, y: number, z: number) => {
    const a = edge(eR, y), b = edge(eL, y);
    return colOf(clamp((ang(x, z) - a) / (b - a), 0, 1));
  };
  const hemC = new Float32Array(NC).fill(9);
  const cols = low.map((i) => place(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]));
  low.forEach((i, j) => { const c = Math.round(cols[j]); hemC[c] = Math.min(hemC[c], P[i * 3 + 1]); });
  for (let c = 0; c < NC; c++) if (hemC[c] > 8) return null;
  const rise = Math.max(0, Math.min(0.1, R[upper(0)].y - 0.02 - top));
  const topC = (c: number) => { const d = Math.min(c, NC - 1 - c) / ((NC - 1) / 2); return top + rise * sm(d, 0.6, 0.9) - 0.05 * sm(d, 0.25, 0.45) * (1 - sm(d, 0.55, 0.75)); };
  const rowOf = (c: number, y: number) => {
    const k = Math.min(NC - 2, Math.floor(c)), f = c - k, h = hemC[k] + (hemC[k + 1] - hemC[k]) * f + 0.015, t = topC(c);
    const u = clamp((y - h) / (t - h), 0, 1);
    return NR * u;
  };

  const high = torso.filter((i) => P[i * 3 + 1] < top + rise + 0.02);
  const hcols = high.map((i) => place(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]));
  const grid = new Cloud(NN + NC), out = new Float64Array((NN + NC) * 3), members: number[][] = Array.from({ length: NN + NC }, () => []);
  const wsum = new Float32Array(NN + NC);
  high.forEach((i, j) => {
    const c = hcols[j], r = rowOf(c, P[i * 3 + 1]);
    for (let cc = Math.floor(c); cc <= Math.min(NC - 1, Math.floor(c) + 1); cc++) for (let rr = Math.floor(r); rr <= Math.min(NR, Math.floor(r) + 1); rr++) {
      const w = (1 - Math.abs(c - cc)) ** 3 * (1 - Math.abs(r - rr)) ** 3;
      if (w < 0.08) continue;
      const k = rr * NC + cc;
      members[k].push(i);
      for (let a = 0; a < 3; a++) grid.p[k * 3 + a] += P[i * 3 + a] * w;
      wsum[k] += w;
    }
  });
  for (let k = 0; k < NN + NC; k++) {
    if (wsum[k] <= 0) high.forEach((i, j) => {
      const c = hcols[j], r = rowOf(c, P[i * 3 + 1]), w = Math.max(0, 1 - Math.abs(c - (k % NC))) * Math.max(0, 1 - Math.abs(r - ((k / NC) | 0)));
      if (w <= 0.02) return;
      members[k].push(i);
      for (let a = 0; a < 3; a++) grid.p[k * 3 + a] += P[i * 3 + a] * w;
      wsum[k] += w;
    });
    if (wsum[k] <= 0) return null;
    for (let a = 0; a < 3; a++) grid.p[k * 3 + a] /= wsum[k];
    if (k >= NC) {
      const c = k % NC, h = hemC[c] + 0.015;
      grid.p[k * 3 + 1] = h + ((topC(c) - h) * ((k / NC) | 0)) / NR;
    }
  }
  for (let r = 0; r <= NR; r++) for (let c = 0; c < NC; c++) {
    const k = r * NC + c, a = r * NC + Math.max(0, c - 1), b = r * NC + Math.min(NC - 1, c + 1);
    const tx = grid.p[b * 3] - grid.p[a * 3], tz = grid.p[b * 3 + 2] - grid.p[a * 3 + 2], tl = Math.hypot(tx, tz) || 1;
    let rx = grid.p[k * 3], rz = grid.p[k * 3 + 2] - cz; const rl = Math.hypot(rx, rz) || 1; rx /= rl; rz /= rl;
    let nx = -tz / tl, nz = tx / tl;
    if (nx * rx + nz * rz < 0) { nx = -nx; nz = -nz; }
    nx = nx * 0.6 + rx * 0.4; nz = nz * 0.6 + rz * 0.4;
    const l = Math.hypot(nx, nz) || 1;
    out[k * 3] = nx / l; out[k * 3 + 2] = nz / l;
  }
  const depth = Float32Array.from({ length: NC }, (_, c) => Math.min(c, NC - 1 - c) / ((NC - 1) / 2));

  const A = new Float32Array(own.n * 4), was = own.g.attributes[ATTR]?.array as Float32Array | undefined;
  if (within && was) for (let i = 0; i < own.n; i++) if (!mine(i) && was[i * 4 + 2] > 0 && was[i * 4 + 3] > LIMB - 4 && was[i * 4] >= 2) {
    A.set(was.subarray(i * 4, i * 4 + 4), i * 4); A[i * 4 + 3] += CUFF - LIMB;
  }
  const S = own.g.attributes.aSurf;
  const soft = (i: number) => { const s = S ? Math.round(S.getX(i)) : 0; return s <= 6; };
  for (let i = 0; i < own.n; i++) {
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], arm = armOf(own, i);
    if (arm >= 0.38 || !soft(i) || !mine(i)) continue;
    const c = place(x, y, z), r = rowOf(c, y);
    if (r >= NR - 1e-3) continue;
    const dp = Math.min(c, NC - 1 - c) / ((NC - 1) / 2);
    let f = free ? clamp(free(i) * 1.5, 0, 1) : 1;
    if (y > top - 0.15) f = Math.max(f, sm(dp, 0.3, 0.6));
    const w = (1 - sm(arm, 0.02, 0.38)) * f;
    if (w < 0.01) continue;
    A[i * 4] = Math.min(c, NC - 1.001); A[i * 4 + 1] = r; A[i * 4 + 2] = w; A[i * 4 + 3] = Math.atan2(x, -(z - cz));
  }
  const seen = [0, 0];
  for (let i = 0; i < own.n; i++) {
    if (A[i * 4 + 2] > 0 || !soft(i) || !mine(i)) continue;
    const s = P[i * 3] < 0 ? 0 : 1;
    let on = 0, end = 0;
    for (let c = i * 4; c < i * 4 + 4; c++) { const b = own.B[c]; if (b === upper(s) || b === fore(s)) on += own.W[c]; else if (b === hand(s) || b === hand(s) + 1) end += own.W[c]; }
    if (on + end < 0.5) continue;
    const U = R[upper(s)], W = R[hand(s)], t = (U.y - P[i * 3 + 1]) / (U.y - W.y);
    const w = sm(t, 0.18, 0.45) * (1 - sm(t, 0.9, 1.02)) * sm(on + end, 0.6, 0.95) * (1 - sm(end, 0.2, 0.6));
    if (w < 0.01) continue;
    A[i * 4] = s; A[i * 4 + 1] = t; A[i * 4 + 2] = w; A[i * 4 + 3] = SLEEVE + Math.atan2(P[i * 3] - U.x, -(P[i * 3 + 2] - U.z));
    seen[s]++;
  }
  own.g.setAttribute(ATTR, new BufferAttribute(A, 4));


  const y0 = Math.max(R[shin(0)].y + 0.08, hem - 0.2), ytop = Math.min(top, R[thigh(0)].y + 0.22);
  const rows = Math.ceil((ytop - y0) / SY) + 1, cells = SA * rows;
  const best = new Float32Array(cells).fill(-1), pick: (Part | null)[] = new Array(cells).fill(null), pickI = new Int32Array(cells);
  const colA = (x: number, z: number) => Math.floor((ang(x, z) / TAU) * SA) % SA;
  for (const p of parts) {
    if ((p === own && !within) || p.kind !== 'body') continue;
    for (let i = 0; i < p.n; i++) {
      if (p === own && mine(i)) continue;
      const x = p.P[i * 3], y = p.P[i * 3 + 1], z = p.P[i * 3 + 2];
      if (y < y0 - SY / 2 || y > y0 + (rows - 0.5) * SY || armOf(p, i) > 0.3) continue;
      const r = Math.hypot(x, z - cz);
      if (r > 0.3 || r < 0.05) continue;
      const k = clamp(Math.round((y - y0) / SY), 0, rows - 1) * SA + colA(x, z);
      if (r > best[k]) { best[k] = r; pick[k] = p; pickI[k] = i; }
    }
  }
  if (!pick.some((p) => p)) return null;
  for (let pass = 0; pass < SA; pass++) {
    let left = 0;
    for (let k = 0; k < cells; k++) {
      if (pick[k]) continue;
      const r = (k / SA) | 0, c = k % SA;
      for (const j of [r * SA + ((c + 1) % SA), r * SA + ((c + SA - 1) % SA), k - SA, k + SA]) if (j >= 0 && j < cells && pick[j]) { pick[k] = pick[j]; pickI[k] = pickI[j]; best[k] = best[j]; break; }
      if (!pick[k]) left++;
    }
    if (!left) break;
  }
  const shell = new Cloud(cells), shellN = new Float64Array(cells * 3), under: { p: Part; i: number }[] = [];
  for (let k = 0; k < cells; k++) {
    const p = pick[k]!, i = pickI[k], N = p.g.attributes.normal;
    under.push({ p, i });
    const x = p.P[i * 3], y = p.P[i * 3 + 1], z = p.P[i * 3 + 2], r = best[k], rx = x / r, rz = (z - cz) / r;
    shell.p[k * 3] = x; shell.p[k * 3 + 1] = y; shell.p[k * 3 + 2] = z;
    let nx = N ? N.getX(i) : rx, ny = N ? N.getY(i) : 0, nz = N ? N.getZ(i) : rz;
    if (nx * rx + nz * rz < 0.2) { nx = rx; ny = 0; nz = rz; }
    nx += rx * 0.5; nz += rz * 0.5; ny = clamp(ny, -0.6, 0.6);
    const l = len3(nx, ny, nz) || 1;
    shellN[k * 3] = nx / l; shellN[k * 3 + 1] = ny / l; shellN[k * 3 + 2] = nz / l;
  }

  const home = new Int16Array(NN).fill(-1), clear = new Float64Array(NN);
  for (let k = 0; k < NN; k++) {
    const x = grid.p[k * 3], y = grid.p[k * 3 + 1], z = grid.p[k * 3 + 2], ox = out[k * 3], oz = out[k * 3 + 2];
    if (y > y0 + (rows - 2) * SY || k >= 3 * NC) continue;
    const ds = members[k].map((i) => -((P[i * 3] - x) * ox + (P[i * 3 + 2] - z) * oz)).sort((a, b) => a - b);
    const dip = clamp(ds[Math.floor(ds.length * 0.85)], 0, 0.012);
    let bj = 0, bd = 1e9;
    for (let j = 0; j < cells; j++) { const d = len3(x - shell.p[j * 3], y - shell.p[j * 3 + 1], z - shell.p[j * 3 + 2]); if (d < bd) { bd = d; bj = j; } }
    home[k] = bj;
    clear[k] = SWING.gap + dip;
  }

  const U = SWING, K = new Float64Array(NN * KS);
  for (let k = 0; k < NN; k++) {
    const c = k % NC, r = (k / NC) | 0, loose = 1 - r / NR, up = r / NR, dp = depth[c], o = k * KS, g = gain * (0.45 + 0.55 * loose);
    const front = 1 - sm(dp, 0.1, 0.65), side = sm(dp, 0.2, 0.5);
    K[o + K_LOOSE] = loose; K[o + K_FALL] = loose ** U.curve; K[o + K_FRONT] = front; K[o + K_BACK] = sm(dp, 0.45, 0.9);
    K[o + K_PANEL] = 1 - sm(dp, U.p0, U.p1);
    K[o + K_HOLD] = (U.hold + (U.holdTop - U.hold) * up) * (1 + U.stiffBack * (1 - front)) * (1 + 0.1 * Math.sin(c * 2.3 + 1));
    K[o + K_WIDE] = (U.most + (U.mostBack - U.most) * sm(dp, 0.15, 0.65)) * g;
    K[o + K_AHEAD] = (U.ahead + (1 - side) * U.aheadF) * g;
    K[o + K_AFT] = (U.aft + (U.aftEdge - U.aft) * (1 - sm(dp, 0.05, 0.5))) * g;
    K[o + K_RISE] = (U.rise + (1 - side) * U.riseF) * g;
    K[o + K_OUT] = (U.frontOut + (U.backOut - U.frontOut) * sm(dp, 0.1, 0.55)) * (0.6 + 0.4 * loose) * gain;
    K[o + K_FOLLOW] = U.follow * (1 - front) + U.followF * front;
    K[o + K_TUCK] = U.tuck * sm(dp, 0.3, 0.6) * loose;
    K[o + K_SG] = c < NC / 2 ? 1 : -1; K[o + K_DP] = dp; K[o + K_PH] = -loose * 2.6 - dp * 5 + (c < NC / 2 ? 2.1 : 0);
  }
  const L: number[] = [], LK: number[] = [];
  const add = (a: number, b: number, pull: number, press: number) => { L.push(a, b); LK.push(pull, press); };
  for (let r = NR - 1; r >= 0; r--) for (let c = 0; c < NC; c++) {
    const k = r * NC + c;
    add(k, k + NC, 1, 0.5);
    if (r + 2 <= NR) add(k, k + 2 * NC, U.bend, U.bend);
    if (c + 1 < NC) { add(k, k + 1, 0.8, U.press); add(k, k + NC + 1, U.shear, U.shear * 0.5); }
    if (c + 2 < NC) add(k, k + 2, U.bend, U.bend * 0.6);
  }
  const D: Swing = { gain, cz, grid, hang: new Cloud(NN + NC), out, K, links: Int16Array.from(L), linkK: Float64Array.from(LK), shell, shellN, rows, home, clear, used: [], sleeves: seen.map((n) => n > 20), cuffs: [false, false], src: { own, members, under } };
  settle(D);
  return D;
}

function settle(D: Swing) {
  const s = D.src;
  if (!s) return;
  const acc = new Float64Array(NB), o = s.own, used = new Set<number>([HIPS, 1, CHEST, thigh(0), thigh(1), shin(0), shin(1), upper(0), upper(1), fore(0), fore(1)]);
  D.hang.p.set(D.grid.p);
  s.members.forEach((m, k) => {
    acc.fill(0);
    for (const i of m) for (let c = i * 4; c < i * 4 + 4; c++) acc[o.B[c]] += o.W[c];
    D.grid.set(k, acc);
    for (let c = 0; c < 4; c++) { const b = D.grid.b[k * 4 + c]; D.hang.b[k * 4 + c] = isLeg(b) ? HIPS : b; D.hang.w[k * 4 + c] = D.grid.w[k * 4 + c]; used.add(b); }
  });
  s.under.forEach((u, k) => {
    acc.fill(0);
    for (let c = u.i * 4; c < u.i * 4 + 4; c++) acc[u.p.B[c]] += u.p.W[c];
    D.shell.set(k, acc);
    const w = D.shell.w, i = k * 4, sum = w[i] + w[i + 1];
    w[i] /= sum; w[i + 1] /= sum; w[i + 2] = w[i + 3] = 0;
    used.add(D.shell.b[i]); used.add(D.shell.b[i + 1]);
  });
  D.used = [...used];
}

const f3 = (n: number) => new Float64Array(n * 3);
const ALL = (NN + NC) * 3;

export class SwingState {
  x = f3(NN + NC); v = f3(NN + NC); prev = f3(NN + NC);
  g = f3(NN + NC); b = f3(NN + NC); f = f3(NN + NC); s = f3(NN + NC);
  e = f3(NN); fold = new Float64Array(NN);
  sh = new Float64Array(0); shn = new Float64Array(0); stamp = new Int32Array(0); frame = 0;
  cell = new Int16Array(NN); at = new Int16Array(NN);
  len = new Float64Array(0);
  root = new Float64Array(4); vel = new Float64Array(3); hip = new Float64Array(3); hv = new Float64Array(3);
  seen = false; idle = true; live = 0; act = 0; on = 0; phase = 0; spin = 0; lean = 0; wave = 0; calm = 0; stop = 0; room = 1; peak = 0; seat = 0; lap = new Float32Array(NN * 2 + 4); lapAt = new Float64Array(7);
  sw = [0, 0]; kick = [0, 0]; trail = new Float64Array(16); arm = [0, 0];
  pend = new Float64Array(6);
  sl = new Float64Array(48); sf = new Float64Array(4); knee = new Float64Array(3);
  cuff = new Float64Array(16);
  of: Swing | null = null;
}

export interface Stance { x: number; y: number; z: number; yaw: number; size: number; flip: number }

const J = new Float64Array(48), swing = [0, 0], PUSH = new Float64Array(3), OFF = f3(NN + NC), SM = f3(NN);

function posed(D: Swing, s: SwingState, j: number) {
  if (s.stamp[j] !== s.frame) {
    s.stamp[j] = s.frame;
    skin(D.shell, j, s.sh, j * 3);
    turnBy(D.shell, j, D.shellN[j * 3], D.shellN[j * 3 + 1], D.shellN[j * 3 + 2], s.shn, j * 3);
  }
  return j * 3;
}
const d2 = (A: Float64Array, o: number, x: number, y: number, z: number) => { const a = A[o] - x, b = A[o + 1] - y, c = A[o + 2] - z; return a * a + b * b + c * c; };
const nb = (D: Swing, j: number, dc: number, dr: number) => {
  const r = ((j / SA) | 0) + dr;
  if (r < 0 || r >= D.rows) return -1;
  let c = (j % SA) + dc; if (c < 0) c += SA; else if (c >= SA) c -= SA;
  return r * SA + c;
};
function seek(D: Swing, s: SwingState, j: number, x: number, y: number, z: number) {
  let best = d2(s.sh, posed(D, s, j), x, y, z);
  for (let it = 0; it < 6; it++) {
    let next = j;
    for (let e = 0; e < 4; e++) {
      const q = nb(D, j, e === 0 ? 1 : e === 1 ? -1 : 0, e === 2 ? 1 : e === 3 ? -1 : 0);
      if (q < 0) continue;
      const d = d2(s.sh, posed(D, s, q), x, y, z);
      if (d < best) { best = d; next = q; }
    }
    if (next === j) break;
    j = next;
  }
  return j;
}

function probe(D: Swing, s: SwingState, j: number, x: number, y: number, z: number, want: number, hx: number, hy: number, hz: number, extra: number) {
  const sh = s.sh, shn = s.shn;
  let px = 0, py = 0, pz = 0, wsum = 0, most = 0;
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    const q = nb(D, j, dc, dr);
    if (q < 0) continue;
    const o = posed(D, s, q), dx = x - sh[o], dy = y - sh[o + 1], dz = z - sh[o + 2];
    const nx = shn[o], ny = shn[o + 1], nz = shn[o + 2], h = dx * nx + dy * ny + dz * nz;
    const l2 = Math.max(0, dx * dx + dy * dy + dz * dz - h * h);
    if (l2 > 0.005) continue;
    let deep = want + extra - h - l2 * 6;
    if (deep <= 0) continue;
    const ex = hx - sh[o], ey = hy - sh[o + 1], ez = hz - sh[o + 2], eh = ex * nx + ey * ny + ez * nz, el2 = Math.max(0, ex * ex + ey * ey + ez * ez - eh * eh);
    if (el2 < 0.0064) { const room = eh + el2 * 6 + extra * 0.5 - h; if (room < deep) deep = room; if (deep <= 0) continue; }
    const w = deep * deep;
    px += nx * w; py += ny * w; pz += nz * w; wsum += w;
    if (deep > most) most = deep;
  }
  if (wsum <= 0) return 0;
  const l = len3(px, py, pz) || 1;
  if (most > 0.12) most = 0.12;
  PUSH[0] = (px / l) * most; PUSH[1] = (py / l) * most; PUSH[2] = (pz / l) * most;
  return most;
}

const soft = (x: number, cap: number) => { const u = x / cap; return x / Math.sqrt(Math.sqrt(1 + u * u * u * u)); };

function bound(D: Swing, s: SwingState, X: Float64Array, k: number, hard: boolean) {
  const o = k * 3, c = k * KS, K = D.K, B = s.b, m = s.room * (hard ? 1.3 : 1);
  let dx = X[o] - B[o], dy = X[o + 1] - B[o + 1], dz = X[o + 2] - B[o + 2];
  const cx = K[c + K_WIDE] * m, cy = (dy > 0 ? K[c + K_RISE] : 0.04 * (0.4 + 0.6 * K[c + K_LOOSE])) * m, cz = (dz > 0 ? K[c + K_AFT] : K[c + K_AHEAD]) * m, co = K[c + K_OUT] * m;
  if (!hard) { dx = soft(dx, cx); dy = soft(dy, cy); dz = soft(dz, cz); }
  else { dx = clamp(dx, -cx, cx); dy = clamp(dy, -cy, cy); dz = clamp(dz, -cz, cz); }
  const ox = D.out[o], oz = D.out[o + 2], aw = dx * ox + dz * oz;
  if (aw > 0) { const cut = aw - (hard ? Math.min(aw, co) : soft(aw, co)); dx -= ox * cut; dz -= oz * cut; }
  X[o] = B[o] + dx; X[o + 1] = B[o + 1] + dy; X[o + 2] = B[o + 2] + dz;
}

function links(D: Swing, s: SwingState, X: Float64Array, hang: boolean) {
  const L = D.links, LK = D.linkK;
  for (let i = 0, n = L.length >> 1; i < n; i++) {
    const a = L[i * 2], b = L[i * 2 + 1], p = a * 3, q = b * 3, rest = s.len[i];
    const dx = X[q] - X[p], dy = X[q + 1] - X[p + 1], dz = X[q + 2] - X[p + 2], l = len3(dx, dy, dz);
    if (l < 1e-6) continue;
    const k = ((l - rest) / l) * (l > rest ? LK[i * 2] : LK[i * 2 + 1]);
    const down = b - a >= NC - 1, wa = b >= NN || (hang && down) ? 1 : down ? 0.65 : 0.5, ka = k * wa, kb = k - ka;
    X[p] += dx * ka; X[p + 1] += dy * ka; X[p + 2] += dz * ka;
    if (kb) { X[q] -= dx * kb; X[q + 1] -= dy * kb; X[q + 2] -= dz * kb; }
  }
}

function collide(D: Swing, s: SwingState, X: Float64Array, keep: number, mids: boolean) {
  for (let k = 0; k < NN; k++) {
    if (D.home[k] < 0) continue;
    const o = k * 3, c = k % NC;
    const S = s.s, want = D.clear[k], slid = SWING.slid * (0.4 + 0.6 * D.K[k * KS + K_FRONT]) * sm(Math.sqrt(d2(S, o, X[o], X[o + 1], X[o + 2])), 0.01, 0.06);
    let j = seek(D, s, s.cell[k], X[o], X[o + 1], X[o + 2]);
    if (s.at[k] !== j && k < 2 * NC) {
      const j2 = seek(D, s, s.at[k], X[o], X[o + 1], X[o + 2]);
      if (j2 !== j && d2(s.sh, j2 * 3, X[o], X[o + 1], X[o + 2]) < d2(s.sh, j * 3, X[o], X[o + 1], X[o + 2])) j = j2;
    }
    s.cell[k] = j;
    if (mids && k < 2 * NC && D.K[k * KS + K_FRONT] > 0.3) for (let e = 0; e < 2; e++) {
      const m = e ? k + NC : c < NC - 1 ? k + 1 : -1;
      if (m < 0) continue;
      const p = m * 3;
      if (probe(D, s, j, (X[o] + X[p]) / 2, (X[o + 1] + X[p + 1]) / 2, (X[o + 2] + X[p + 2]) / 2, want, (S[o] + S[p]) / 2, (S[o + 1] + S[p + 1]) / 2, (S[o + 2] + S[p + 2]) / 2, slid + 0.004) > 0) for (let a = 0; a < 3; a++) {
        X[o + a] += PUSH[a]; X[p + a] += PUSH[a]; s.prev[o + a] += PUSH[a] * keep; s.prev[p + a] += PUSH[a] * keep;
      }
    }
    if (probe(D, s, j, X[o], X[o + 1], X[o + 2], want, S[o], S[o + 1], S[o + 2], slid) > 0) for (let a = 0; a < 3; a++) { X[o + a] += PUSH[a]; s.prev[o + a] += PUSH[a] * keep; }
  }
}

function spread(D: Swing, amount: number, guard: number) {
  for (let k = 0; k < NN; k++) {
    const o = k * 3, c = k % NC, l = c > 0 ? o - 3 : o, r = c < NC - 1 ? o + 3 : o, u = o + NC * 3, d = k >= NC ? o - NC * 3 : o;
    for (let a = 0; a < 3; a++) SM[o + a] = ((OFF[l + a] + OFF[r + a]) * 0.4 + (OFF[u + a] + OFF[d + a]) * 0.1 - OFF[o + a]) * amount;
    const ox = D.out[o], oz = D.out[o + 2], n = SM[o] * ox + SM[o + 2] * oz;
    if (n < 0) { SM[o] -= ox * n * guard; SM[o + 2] -= oz * n * guard; }
  }
  for (let q = 0; q < NN * 3; q++) OFF[q] += SM[q];
}

function plumb(D: Swing, amount: number) {
  const W = NC * 3;
  for (let k = NC; k < NN; k++) {
    const o = k * 3;
    const lo = (k % NC) * 3, t = 1 - ((k / NC) | 0) / NR;
    for (let a = 0; a < 3; a++) SM[o + a] = ((OFF[o - W + a] + OFF[o + W + a]) * 0.25 + OFF[lo + a] * t * 0.5 - OFF[o + a]) * amount;
    const ox = D.out[o], oz = D.out[o + 2], n = SM[o] * ox + SM[o + 2] * oz;
    if (n < 0) { SM[o] -= ox * n; SM[o + 2] -= oz * n; }
  }
  for (let q = W; q < NN * 3; q++) OFF[q] += SM[q];
}

const rot = (A: Float64Array, o: number, c: number, sn: number) => { const x = A[o], z = A[o + 2]; A[o] = x * c + z * sn; A[o + 2] = -x * sn + z * c; };

export function poseSwing(D: Swing, s: SwingState, rig: Rig, T: Float32Array, at: number, st: Stance, dt: number, jump: boolean, w: number, seatedClip = false, sits = true) {
  if (D.src) { settle(D); D.src = null; }
  const U = SWING, R = rig.rest, K = D.K;
  if (s.of !== D) { s.of = D; s.seen = false; const n = D.rows * SA; s.sh = f3(n); s.shn = f3(n); s.stamp = new Int32Array(n); s.len = new Float64Array(D.links.length / 2); }
  dt = dt > 0 ? Math.min(dt, 0.1) : 0;
  mat(T, at + HIPS * 8, HM, 0);
  let fresh = jump || !s.seen;
  if (!fresh && !dt) { bones(T, at, KNEE); joint(shin(0), R[shin(0)], J, 3); if (len3(J[3] - s.knee[0], J[4] - s.knee[1], J[5] - s.knee[2]) > 1e-3) fresh = true; }
  bones(T, at, D.used);
  for (let i = 0; i < 2; i++) {
    joint(thigh(i), R[thigh(i)], J, i * 6); joint(shin(i), R[shin(i)], J, i * 6 + 3);
    swing[i] = Math.atan2(-(J[i * 6 + 5] - J[i * 6 + 2]), -(J[i * 6 + 4] - J[i * 6 + 1]));
  }
  s.knee[0] = J[3]; s.knee[1] = J[4]; s.knee[2] = J[5];
  const h = R[HIPS], hx0 = HM[0] * h.x + HM[1] * h.y + HM[2] * h.z + HM[3], hy0 = HM[4] * h.x + HM[5] * h.y + HM[6] * h.z + HM[7], hz0 = HM[8] * h.x + HM[9] * h.y + HM[10] * h.z + HM[11];
  const lap = sm(Math.min(swing[0], swing[1]), 0.95, 1.35), upright = sm(HM[5], 0.55, 0.8);
  const seated = Math.max(seatedClip ? 1 : 0, lap);
  const want = (1 - seated) * upright, sit = seatedClip || !sits ? 0 : lap * upright;
  s.seat = fresh ? sit : s.seat + (sit - s.seat) * (1 - Math.exp(-8 * dt));
  s.on = fresh ? want : s.on + (want - s.on) * (1 - Math.exp(-8 * dt));

  let ix = 0, iy = 0, iz = 0, dyaw = 0;
  const P = s.pend;
  if (fresh) { s.vel.fill(0); s.hv.fill(0); s.spin = 0; s.live = 0; s.act = 0; s.calm = 0; s.stop = 0; s.peak = 0; s.fold.fill(0); s.lean = 0; s.sw[0] = swing[0]; s.sw[1] = swing[1]; s.kick[0] = s.kick[1] = 0; s.trail.fill(0); P.fill(0); s.arm[0] = s.arm[1] = 0; }
  else if (dt > 0) {
    const size = st.size || 1, cs = Math.cos(st.yaw), sn = Math.sin(st.yaw);
    const wx = st.x - s.root[0], wz = st.z - s.root[2];
    let vx = ((wx * cs - wz * sn) * st.flip) / size / dt, vz = (wx * sn + wz * cs) / size / dt, vy = (st.y - s.root[1]) / size / dt;
    dyaw = st.yaw - s.root[3]; dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw)) * st.flip;
    if (len3(vx, vy, vz) > 14 || Math.abs(dyaw) > 0.8) { vx = vy = vz = dyaw = 0; s.vel.fill(0); }
    const c = Math.cos(-dyaw), n = Math.sin(-dyaw);
    rot(s.vel, 0, c, n); rot(s.hv, 0, c, n);
    for (let q = 0; q < 6; q += 3) { const x = P[q], z = P[q + 1]; P[q] = x * c + z * n; P[q + 1] = -x * n + z * c; }
    const k = 1 - Math.exp(-12 * dt);
    const ax = (vx - s.vel[0]) * k, ay = (vy - s.vel[1]) * k, az = (vz - s.vel[2]) * k;
    s.vel[0] += ax; s.vel[1] += ay; s.vel[2] += az;
    const cap = Math.min(1, (U.imax * dt) / (len3(ax, ay, az) || 1)), lim = cap * U.inertia;
    ix = -ax * lim; iy = -ay * lim * 0.5; iz = -az * lim;
    let hx = (hx0 - s.hip[0]) / dt, hy = (hy0 - s.hip[1]) / dt, hz = (hz0 - s.hip[2]) / dt;
    if (len3(hx, hy, hz) > 2.5) hx = hy = hz = 0;
    const kb = 1 - Math.exp(-15 * dt), bx = (hx - s.hv[0]) * kb, by = (hy - s.hv[1]) * kb, bz = (hz - s.hv[2]) * kb;
    s.hv[0] += bx; s.hv[1] += by; s.hv[2] += bz;
    ix -= bx * U.bob; iy -= by * U.bob; iz -= bz * U.bob;
    const was = s.spin;
    s.spin += (clamp(dyaw / dt, -10, 10) - s.spin) * k;
    P[3] -= ax * cap * U.pend; P[4] -= az * cap * U.pend; P[5] -= (s.spin - was) * U.pendT;
    const n2 = Math.ceil(dt * 60), h2 = dt / n2, om = U.pendW;
    for (let q = 0; q < n2; q++) for (let a = 0; a < 3; a++) { P[a + 3] += (-P[a] * om * om - 2 * U.pendD * om * P[a + 3]) * h2; P[a] += P[a + 3] * h2; }
  }
  if (fresh || dt > 0) { s.root[0] = st.x; s.root[1] = st.y; s.root[2] = st.z; s.root[3] = st.yaw; s.hip[0] = hx0; s.hip[1] = hy0; s.hip[2] = hz0; }
  const speed = Math.hypot(s.vel[0], s.vel[2]), pace = sm(speed, 0.4, 4);
  const busy = Math.max(sm(speed, 0.2, 1.2), sm(Math.abs(s.spin), 0.8, 2.5));
  if (fresh) s.act = busy;
  else if (dt > 0) {
    s.live += (pace - s.live) * (1 - Math.exp(-(pace > s.live ? 5 : 3) * dt));
    s.act += (busy - s.act) * (1 - Math.exp(-(busy > s.act ? 8 : U.rest) * dt));
    const rough = sm(Math.abs(s.spin), 2, 4.5);
    s.calm += (rough - s.calm) * (1 - Math.exp(-(rough > s.calm ? 8 : 3) * dt));
    s.peak = Math.max(speed, s.peak - dt * 1.5);
    const slow = sm(s.peak - speed, 0.6, 2.0) * (1 - sm(speed, 1.5, 3.0)) * (1 - sm(Math.abs(s.spin), 1.5, 3));
    s.stop += (slow - s.stop) * (1 - Math.exp(-(slow > s.stop ? 8 : 4) * dt));
    s.phase = (s.phase + dt * (1.5 + 5 * s.live)) % (TAU * 10);
    s.wave = (s.wave + dt * (4 + 6 * s.live)) % (TAU * 10);
    for (let i = 0; i < 2; i++) {
      s.sw[i] += (swing[i] - s.sw[i]) * (1 - Math.exp(-10 * dt));
      const goal = sm(swing[i], 0.35, 1.0) * (0.3 + 0.7 * Math.max(pace, s.live * 0.3));
      s.kick[i] += (goal - s.kick[i]) * (1 - Math.exp(-(goal > s.kick[i] ? U.kUp : U.kDown) * dt));
      const tr = s.trail, b0 = i * 8, kt = 1 - Math.exp(-U.flapRate * dt);
      tr[b0] += (s.kick[i] - tr[b0]) * kt;
      for (let q = 1; q < 8; q++) tr[b0 + q] += (tr[b0 + q - 1] - tr[b0 + q]) * kt;
      const m = upper(i) * 12, fw = clamp(BM[m + 9], -1, 1);
      s.arm[i] += (fw - s.arm[i]) * (1 - Math.exp(-10 * dt));
    }
  }
  const on = s.on * w * sm(s.act, 0, 0.5);
  cuffs(D, s, T, at, dt, fresh, w);
  if (on <= 1e-3) {
    s.seen = true; s.idle = true; s.fold.fill(0);
    T.fill(0, at + SHARED, at + SHARED + 24);
    if (s.seat * w > 1e-3) {
      const moved = len3(J[3] - s.lapAt[0], J[4] - s.lapAt[1], J[5] - s.lapAt[2]) + len3(J[9] - s.lapAt[3], J[10] - s.lapAt[4], J[11] - s.lapAt[5]);
      if (fresh || !(moved < 0.002) || Math.abs(s.lapAt[6] - s.seat * w) > 0.01) {
        lapShape(D, s, rig, T, at, s.seat * w);
        for (let i = 0; i < (NN * 2 + 4); i++) s.lap[i] = T[at + (i < NN * 2 ? BASE + i : SHARED + i - NN * 2)];
        s.lapAt[0] = J[3]; s.lapAt[1] = J[4]; s.lapAt[2] = J[5]; s.lapAt[3] = J[9]; s.lapAt[4] = J[10]; s.lapAt[5] = J[11]; s.lapAt[6] = s.seat * w;
      } else {
        T.set(s.lap.subarray(0, NN * 2), at + BASE); T.set(s.lap.subarray(NN * 2), at + SHARED);
        T[at + SHARED + 4] = 1;
      }
    } else s.lapAt[6] = -1;
    return;
  }
  sleeves(D, s, rig, T, at, dt, fresh || s.idle, on);

  const vx = toX(s.vel[0], s.vel[1], s.vel[2]), vz = toZ(s.vel[0], s.vel[1], s.vel[2]);
  const jx = toX(ix, iy, iz), jy = toY(ix, iy, iz), jz = toZ(ix, iy, iz);
  const pl = Math.hypot(P[0], P[1]), pk = pl > 1e-6 ? soft(pl, 0.05) / pl : 0;
  const pX = toX(P[0], 0, P[1]) * pk, pZ = toZ(P[0], 0, P[1]) * pk;

  s.frame++;
  const start = fresh || s.idle;
  for (let k = 0; k < NN + NC; k++) { skin(D.hang, k, s.f, k * 3); skin(D.grid, k, s.s, k * 3); }
  if (start) { s.x.set(s.s); s.v.fill(0); for (let q = 0; q < NN * 3; q++) s.e[q] = s.s[q] - s.f[q]; s.cell.set(D.home); s.at.set(D.home); s.seen = true; s.idle = false; }

  const free = sm(s.act, 0.2, 0.9), gain = D.gain * (1 - U.calm * s.calm);
  s.room = (1 - 0.5 * s.stop) * (1 - 0.25 * s.calm);
  for (let q = NN * 3; q < ALL; q++) { s.b[q] = s.f[q]; OFF[q] = 0; }
  for (let k = 0; k < NN; k++) {
    const o = k * 3, c = k * KS, keep = K[c + K_FOLLOW] + (U.settle - K[c + K_FOLLOW]) * s.stop * K[c + K_FRONT], follow = 1 - (1 - keep) * free;
    let x = s.f[o] + (s.s[o] - s.f[o]) * follow, y = s.f[o + 1] + (s.s[o + 1] - s.f[o + 1]) * follow, z = s.f[o + 2] + (s.s[o + 2] - s.f[o + 2]) * follow;
    if (D.home[k] >= 0) {
      const j = (s.at[k] = seek(D, s, s.at[k], s.s[o], s.s[o + 1], s.s[o + 2]));
      if (probe(D, s, j, x, y, z, D.clear[k], s.s[o], s.s[o + 1], s.s[o + 2], 0) > 0) { x += PUSH[0]; y += PUSH[1]; z += PUSH[2]; }
    }
    OFF[o] = x - s.f[o]; OFF[o + 1] = y - s.f[o + 1]; OFF[o + 2] = z - s.f[o + 2];
  }
  spread(D, 0.6, 1); spread(D, 0.6, 1);
  for (let q = 0; q < NN * 3; q++) s.b[q] = s.f[q] + OFF[q];
  for (let i = 0; i < s.len.length; i++) { const a = D.links[i * 2] * 3, b = D.links[i * 2 + 1] * 3; s.len[i] = Math.sqrt(d2(s.b, a, s.b[b], s.b[b + 1], s.b[b + 2])); }

  const fwd = Math.max(0, -vz), ahead = (0.35 * sm(fwd, 0.4, 1.6) + 0.65 * sm(fwd, 1.4, 4.2)) * gain;
  const strideX = clamp(s.sw[1] - s.sw[0], -1.2, 1.2) * U.sway * free * gain;
  const twist = soft(s.spin * U.twist - P[2], 0.3) * D.gain;
  const waveA = U.wave * (0.3 + 0.7 * s.live) * free * D.gain;
  s.g.set(s.b);
  for (let k = 0; k < NN; k++) {
    const o = k * 3, c = k * KS, sg = K[c + K_SG], side = sg > 0 ? 1 : 0, fall = K[c + K_FALL], front = K[c + K_FRONT], back = K[c + K_BACK], panel = K[c + K_PANEL], loose = K[c + K_LOOSE];
    const lx = s.b[o], lz = s.b[o + 2] - D.cz, rad = Math.sqrt(lx * lx + lz * lz) || 0.1;
    const kick = s.kick[side] * (1 - 0.6 * sm(len3(OFF[o], OFF[o + 1], OFF[o + 2]), 0.04, 0.12)) * (1 - 0.5 * s.calm);
    const flap = s.trail[side * 8 + Math.min(7, (K[c + K_DP] * 8) | 0)] * (1 - 0.5 * s.calm);
    const around = (ahead * U.part + kick * U.sweep) * panel * fall;
    const ang = sg * around + twist * (0.3 + 0.7 * loose);
    const outw = (ahead * U.flare + kick * U.kickOut) * panel * fall + ahead * U.trail * back * fall + flap * U.flap * (1 - 0.6 * K[c + K_DP]) * fall * gain;
    const grow = (rad + outw - K[c + K_TUCK] * free) / rad, ca = Math.cos(ang), sa = Math.sin(ang);
    const nx = (lx * ca - lz * sa) * grow, nz = (lx * sa + lz * ca) * grow;
    const ph = s.wave + K[c + K_PH], wv = waveA * (0.4 + 0.6 * front) * (0.6 + 0.4 * loose), ws = Math.sin(ph) * wv / rad;
    const tug = Math.max(0, 1 - Math.abs(K[c + K_DP] - 0.5) * 1.8) * s.arm[side] * U.tug * free * (0.4 + 0.6 * loose);
    const body = 0.35 + 0.65 * loose, pw = body * (0.6 + 0.4 * front) * gain;
    const shift = body * free * D.gain, billow = (0.5 + 0.5 * Math.sin(s.wave * 0.7 + K[c + K_PH])) * U.billow * s.live * body * (0.5 + 0.5 * back);
    s.g[o] += nx - lx + strideX * (0.5 + 0.5 * back) * body + nx * ws + pX * pw + D.out[o] * billow + s.arm[side] * 0.3 * U.tug * shift * sg * back;
    s.g[o + 1] += (outw + around * rad * 0.5) * U.lift + flap * U.flap * 0.4 * fall + Math.cos(ph) * wv * 0.4;
    s.g[o + 2] += nz - lz + nz * ws + D.out[o + 2] * billow + ahead * U.stream * (1 - 0.7 * back) * fall + pZ * pw - tug;
  }
  for (let k = 0; k < NN; k++) bound(D, s, s.g, k, false);
  links(D, s, s.g, true);

  const lagA = -dyaw * U.turn, ca = Math.cos(lagA), sa = Math.sin(lagA);
  if (!start && dt > 0) for (let k = 0; k < NN; k++) {
    const o = k * 3;
    rot(s.x, o, ca, sa); rot(s.v, o, ca, sa);
    s.v[o] += jx; s.v[o + 1] += jy; s.v[o + 2] += jz;
  }
  for (let q = NN * 3; q < ALL; q++) s.x[q] = s.f[q];
  if (fresh) {
    s.x.set(s.g);
    for (let it = 0; it < 3; it++) { links(D, s, s.x, false); collide(D, s, s.x, 0, it === 2); }
  } else if (dt > 0) {
    const steps = dt > 0.04 ? 2 : 1, hh = dt / steps;
    const gx = -HM[4] * U.grav, gy = (1 - HM[5]) * U.grav, gz = -HM[6] * U.grav;
    const settleK = 1 + 2 * (1 - free) + 1.5 * s.stop, dm = Math.exp(-U.damp * settleK * hh), dm2 = Math.exp(-U.damp * 1.6 * settleK * hh);
    for (let it = 0; it < steps; it++) {
      for (let k = 0; k < NN; k++) {
        const o = k * 3, c = k * KS, kk = K[c + K_HOLD] * settleK, d = k < 2 * NC ? dm : dm2;
        const ox = D.out[o], oz = D.out[o + 2];
        const wx = -vx - s.v[o], wz = -vz - s.v[o + 2], wn = wx * ox + wz * oz, dr = U.drag * gain * (0.4 + 0.6 * K[c + K_FRONT]);
        const ax = (s.g[o] - s.x[o]) * kk + gx + (wx * 0.5 + ox * wn) * dr;
        const ay = (s.g[o + 1] - s.x[o + 1]) * kk + gy;
        const az = (s.g[o + 2] - s.x[o + 2]) * kk + gz + (wz * 0.5 + oz * wn) * dr;
        s.v[o] = (s.v[o] + ax * hh) * d; s.v[o + 1] = (s.v[o + 1] + ay * hh) * d; s.v[o + 2] = (s.v[o + 2] + az * hh) * d;
        for (let a = o; a < o + 3; a++) { s.prev[a] = s.x[a]; s.x[a] += s.v[a] * hh; }
      }
      links(D, s, s.x, false);
      for (let k = 0; k < NN; k++) bound(D, s, s.x, k, true);
      collide(D, s, s.x, 0.6, it === steps - 1);
      for (let k = 0; k < NN; k++) {
        const o = k * 3, ux = (s.x[o] - s.prev[o]) / hh, uy = (s.x[o + 1] - s.prev[o + 1]) / hh, uz = (s.x[o + 2] - s.prev[o + 2]) / hh;
        const l = len3(ux, uy, uz), m = l > 2.5 ? 2.5 / l : 1;
        s.v[o] = ux * m; s.v[o + 1] = uy * m; s.v[o + 2] = uz * m;
      }
    }
  }

  for (let q = 0; q < NN * 3; q++) OFF[q] = s.x[q] - s.f[q];
  if (s.stop > 0.01) for (let k = 0; k < NN; k++) {
    const o = k * 3, t = s.stop * U.drop * K[k * KS + K_FRONT];
    for (let a = o; a < o + 3; a++) OFF[a] += (s.s[a] - s.f[a] - OFF[a]) * t;
  }
  spread(D, U.smooth, 0.8); spread(D, U.smooth, 0.8);
  plumb(D, 0.5); plumb(D, 0.5);
  const ease = fresh ? 1 : 1 - Math.exp(-U.ease * dt), fk = fresh ? 1 : 1 - Math.exp(-10 * dt);
  let lean = 0;
  for (let k = 0; k < NN; k++) {
    const o = k * 3, c = k % NC, dx = OFF[o], dy = OFF[o + 1], dz = OFF[o + 2], ox = D.out[o], oz = D.out[o + 2];
    if (k < NC) lean += (dz * ox - dx * oz) / NC;
    let bunch = 0;
    if (c < NC - 1) { const a = Math.sqrt(d2(s.f, o, s.f[o + 3], s.f[o + 4], s.f[o + 5])), b = Math.sqrt(d2(s.x, o, s.x[o + 3], s.x[o + 4], s.x[o + 5])); bunch = Math.max(0, 1 - b / a) * 2; }
    const fw = clamp(bunch * 3 + len3(dx, dy, dz) * 4 + s.live * U.fbase, 0, 1) * (0.6 + 0.4 * K[k * KS + K_LOOSE]);
    s.fold[k] += (fw - s.fold[k]) * fk;
    const E = s.e;
    let mx = dx - E[o], mz = dz - E[o + 2];
    const away = mx * ox + mz * oz;
    if (away > 0) { mx -= ox * away; mz -= oz * away; E[o] += ox * away; E[o + 2] += oz * away; }
    E[o] += mx * ease; E[o + 1] += (dy - E[o + 1]) * ease; E[o + 2] += mz * ease;
    const ex = E[o] * on, ey = E[o + 1] * on, ez = E[o + 2] * on, i = at + BASE + k * 2;
    T[i] = q11(HM[0] * ex + HM[1] * ey + HM[2] * ez) * 2048 + GUARD + low(HM[4] * ex + HM[5] * ey + HM[6] * ez);
    T[i + 1] = q11(HM[8] * ex + HM[9] * ey + HM[10] * ez) * 2048 + GUARD + Math.round(clamp(s.fold[k] * on, 0, 1) * LMAX);
  }
  s.lean += (clamp(lean * 6, -0.5, 0.5) - s.lean) * (fresh ? 1 : 1 - Math.exp(-6 * dt));
  const i = at + SHARED;
  T[i] = on; T[i + 1] = s.phase; T[i + 2] = s.lean; T[i + 3] = 0; T[i + 4] = 1;
}
function lapShape(D: Swing, s: SwingState, rig: Rig, T: Float32Array, at: number, on: number) {
  const U = SWING, K = D.K, R = rig.rest;
  s.frame++;
  for (let k = 0; k < NN + NC; k++) { skin(D.hang, k, s.f, k * 3); skin(D.grid, k, s.s, k * 3); }
  for (let i = 0; i < 2; i++) joint(fore(i), R[hand(i)], J, 36 + i * 3);
  OFF.fill(0);
  for (let k = 0; k < NN; k++) {
    const o = k * 3, c = k * KS, sg = K[c + K_SG], dp = K[c + K_DP], loose = K[c + K_LOOSE], r = (k / NC) | 0;
    const panel = 1 - sm(dp, 0.0, 0.75), back = sm(dp, 0.5, 0.9), side = 1 - Math.abs(dp - 0.45) * 2.5;
    const fall = loose * loose * (3 - 2 * loose) * 0.5 + loose * 0.5;
    OFF[o] = sg * U.lapOut * panel * fall + sg * U.lapSide * Math.max(0, side) * fall;
    OFF[o + 1] = -U.lapDrop * panel * fall * sm(dp, 0.0, 0.3);
    OFF[o + 2] = U.lapBack * panel * fall;
    if (r === 1 || r === 2) { const b = U.lapBunch * (r === 1 ? 1 : 0.6) * (1 - back * 0.5); OFF[o] += D.out[o] * b; OFF[o + 2] += D.out[o + 2] * b; }
  }
  spread(D, 0.5, 0);
  for (let k = 0; k < NN; k++) {
    const o = k * 3;
    let x = s.s[o] + OFF[o], y = s.s[o + 1] + OFF[o + 1], z = s.s[o + 2] + OFF[o + 2];
    for (let i = 0; i < 2; i++) {
      const h = 36 + i * 3, near = 1 - sm(len3(x - J[h], y - J[h + 1], z - J[h + 2]), 0.05, 0.13);
      if (near > 0) y -= Math.min(0.02, Math.max(0, y - (J[h + 1] - 0.035))) * near;
    }
    if (D.home[k] >= 0) {
      const j = seek(D, s, D.home[k], x, y, z);
      for (let it = 0; it < 2; it++) if (probe(D, s, j, x, y, z, D.clear[k], s.s[o], s.s[o + 1], s.s[o + 2], 0.004) > 0) { x += PUSH[0]; y += PUSH[1]; z += PUSH[2]; }
    }
    OFF[o] = x - s.s[o]; OFF[o + 1] = y - s.s[o + 1]; OFF[o + 2] = z - s.s[o + 2];
  }
  spread(D, 0.6, 0.7); spread(D, 0.6, 0.7); plumb(D, 0.5);
  for (let k = 0; k < NN; k++) {
    const o = k * 3, c = k * KS, loose = K[c + K_LOOSE];
    const ex = (s.s[o] - s.f[o] + OFF[o]) * on, ey = (s.s[o + 1] - s.f[o + 1] + OFF[o + 1]) * on, ez = (s.s[o + 2] - s.f[o + 2] + OFF[o + 2]) * on;
    const fold = U.lapFold * (0.5 + 0.5 * Math.sin(loose * 2.6)) * on, i = at + BASE + k * 2;
    T[i] = q11(HM[0] * ex + HM[1] * ey + HM[2] * ez) * 2048 + GUARD + low(HM[4] * ex + HM[5] * ey + HM[6] * ez);
    T[i + 1] = q11(HM[8] * ex + HM[9] * ey + HM[10] * ez) * 2048 + GUARD + Math.round(clamp(fold, 0, 1) * LMAX);
  }
  const i = at + SHARED;
  T[i] = on; T[i + 1] = 1.3; T[i + 2] = 0; T[i + 3] = on; T[i + 4] = 1;
}

const KNEE = [shin(0)];
const toX = (x: number, y: number, z: number) => HM[0] * x + HM[4] * y + HM[8] * z;
const toY = (x: number, y: number, z: number) => HM[1] * x + HM[5] * y + HM[9] * z;
const toZ = (x: number, y: number, z: number) => HM[2] * x + HM[6] * y + HM[10] * z;

const q11 = (v: number) => Math.round((clamp(v / SPAN, -1, 1) * 0.5 + 0.5) * QMAX);
const low = (v: number) => Math.round((clamp(v / SPAN, -1, 1) * 0.5 + 0.5) * LMAX);
export function unpack(T: Float32Array, at: number, k: number, out: number[]) {
  const keep = T[at + SHARED + 4] || 1, i = at + BASE + k * 2, a = T[i] / keep, b = T[i + 1] / keep, x = Math.floor(a / 2048), z = Math.floor(b / 2048), un = (q: number) => ((q * 2) / QMAX - 1) * SPAN;
  out[0] = un(x) * keep; out[1] = (((a - x * 2048 - GUARD) * 2) / LMAX - 1) * SPAN * keep; out[2] = un(z) * keep; out[3] = ((b - z * 2048 - GUARD) / LMAX) * keep;
  return out;
}
export const swingOn = (T: Float32Array, at: number) => T[at + SHARED];

function sleeves(D: Swing, s: SwingState, rig: Rig, T: Float32Array, at: number, dt: number, fresh: boolean, w: number) {
  const R = rig.rest, L = s.sl;
  for (let side = 0; side < 2; side++) {
    const i = at + SLEEVES + side * 8;
    if (!D.sleeves[side]) { T.fill(0, i, i + 8); continue; }
    for (let seg = 0; seg < 2; seg++) {
      const b = seg ? upper(side) : fore(side), o = (side * 2 + seg) * 12, m = b * 12;
      joint(b, R[b + 1], J, 30);
      if (fresh) { L.fill(0, o, o + 12); L[o + 6] = J[30]; L[o + 7] = J[31]; L[o + 8] = J[32]; }
      else if (dt > 0) {
        let vx = (J[30] - L[o + 6]) / dt, vy = (J[31] - L[o + 7]) / dt, vz = (J[32] - L[o + 8]) / dt;
        if (len3(vx, vy, vz) > 12) vx = vy = vz = 0;
        L[o + 6] = J[30]; L[o + 7] = J[31]; L[o + 8] = J[32];
        const k = 1 - Math.exp(-20 * dt), ax = (vx - L[o + 9]) * k, ay = (vy - L[o + 10]) * k, az = (vz - L[o + 11]) * k, kick = SWING.sleeveKick;
        L[o + 9] += ax; L[o + 10] += ay; L[o + 11] += az;
        L[o + 3] -= ax * kick; L[o + 4] -= ay * kick; L[o + 5] -= az * kick;
        const gx = -L[o + 9] * 0.005 - HM[4] * 0.008, gy = -L[o + 10] * 0.005 - HM[5] * 0.008, gz = -L[o + 11] * 0.005 - HM[6] * 0.008;
        const n = Math.ceil(dt * 60), h = dt / n, om = seg ? 16 : 13, K = om * om, C = 0.6 * om;
        for (let q = 0; q < n; q++) {
          L[o + 3] += ((gx - L[o]) * K - C * L[o + 3]) * h; L[o + 4] += ((gy - L[o + 1]) * K - C * L[o + 4]) * h; L[o + 5] += ((gz - L[o + 2]) * K - C * L[o + 5]) * h;
          L[o] += L[o + 3] * h; L[o + 1] += L[o + 4] * h; L[o + 2] += L[o + 5] * h;
        }
      }
      const x = L[o], y = L[o + 1], z = L[o + 2], cap = (seg ? 0.014 : 0.024) * D.gain;
      T[i + seg * 4] = cap * Math.tanh((BM[m] * x + BM[m + 4] * y + BM[m + 8] * z) / cap) * w;
      T[i + seg * 4 + 1] = cap * 0.6 * Math.tanh((BM[m + 1] * x + BM[m + 5] * y + BM[m + 9] * z) / (cap * 0.6)) * w;
      T[i + seg * 4 + 2] = cap * Math.tanh((BM[m + 2] * x + BM[m + 6] * y + BM[m + 10] * z) / cap) * w;
    }
    const o = side * 24, sp = len3(L[o + 9], L[o + 10], L[o + 11]) + len3(L[o + 3], L[o + 4], L[o + 5]) * 3, f = side * 2;
    s.sf[f] = fresh ? 0 : s.sf[f] + (clamp(sp * 0.3 + s.live * 0.3, 0, 1) - s.sf[f]) * (1 - Math.exp(-8 * dt));
    s.sf[f + 1] = (s.sf[f + 1] + dt * (2 + 10 * s.sf[f])) % (TAU * 10);
    T[i + 3] = s.sf[f] * w * Math.min(1, D.gain); T[i + 7] = s.sf[f + 1];
  }
}

function cuffs(D: Swing, s: SwingState, T: Float32Array, at: number, dt: number, fresh: boolean, w: number) {
  const C = s.cuff;
  for (let side = 0; side < 2; side++) {
    if (!D.cuffs[side]) continue;
    const o = side * 8, m = shin(side) * 12, i = at + CUFFS + 8 + side * 4;
    const ax = J[side * 6 + 3] - BM[m + 1] * 0.4, az = J[side * 6 + 5] - BM[m + 9] * 0.4;
    if (fresh) { C.fill(0, o, o + 8); C[o + 4] = ax; C[o + 5] = az; }
    else if (dt > 0) {
      const vz = clamp((az - C[o + 5]) / dt, -6, 6), vx = clamp((ax - C[o + 4]) / dt, -6, 6);
      C[o + 4] = ax; C[o + 5] = az;
      const k = 1 - Math.exp(-10 * dt);
      C[o] += (-vx * 0.006 - C[o]) * k; C[o + 1] += (-vz * 0.006 - C[o + 1]) * k;
      C[o + 2] += (C[o] - C[o + 2]) * k * 0.7; C[o + 3] += (C[o + 1] - C[o + 3]) * k * 0.7;
    }
    const gx = -HM[4] * 0.018, gy = -HM[5] * 0.018, gz = -HM[6] * 0.018;
    for (let e = 0; e < 2; e++) {
      const x = C[o + e * 2] + gx, z = C[o + e * 2 + 1] + gz;
      T[i + e * 2] = 0.05 * Math.tanh((BM[m] * x + BM[m + 4] * gy + BM[m + 8] * z) / 0.05) * w;
      T[i + e * 2 + 1] = 0.05 * Math.tanh((BM[m + 2] * x + BM[m + 6] * gy + BM[m + 10] * z) / 0.05) * w;
    }
  }
}
