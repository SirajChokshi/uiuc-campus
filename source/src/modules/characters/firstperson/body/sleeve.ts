import { PER, armWeights, strongest } from '../arms/bones.ts';
import type { Profile } from '../arms/profile.ts';
import { CUFF, FABRIC, type Dress } from './dress.ts';

export interface Sleeve {
  count: number;
  pos: Float32Array; nrm: Float32Array;
  uv: Float32Array;
  info: Float32Array;
  bones: Uint8Array; weights: Float32Array;
  index: Uint32Array;
  end: number;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (lo: number, hi: number, v: number) => { const t = clamp01((v - lo) / (hi - lo)); return t * t * (3 - 2 * t); };
const TAU = 2 * Math.PI;

export function cuffAt(s: number, upper: number, fore: number) {
  const z = s >= 0.5 ? fore * (1 - (s - 0.5) * 2) : fore + upper * (1 - s * 2);
  return z + (OVER - z) * smooth(0.8, 0.92, s);
}
export const OVER = -0.012;
export const sleeved = (s: number) => s > 0.08;

const BAND = [0.018, 0.055, 0.05, 0.03, 0.05];

function hash(n: number) { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }

function folds(seed: number, len: number, elbow: number, loose: number, stiff: number) {
  const list: number[][] = [];
  const add = (at: number, amp: number, width: number, i: number) => {
    const r = (k: number) => hash(seed * 17 + i * 7.3 + k);
    list.push([at, amp * (0.7 + 0.6 * r(1)), width * (0.8 + 0.5 * r(2)), r(3) * TAU, 0.01 + r(4) * 0.025, r(5) * TAU, 0.9 + r(6) * 1.3]);
  };
  let i = 0;
  for (let k = 0; k < 4; k++) add(0.075 + k * 0.028 + hash(seed + k) * 0.01, 0.006 * (0.6 + loose), 0.011, i++);
  for (let k = -2; k <= 2; k++) add(elbow + k * 0.026, 0.0075 * (0.6 + loose * 0.7), 0.012, i++);
  for (let at = 0.2; at < len; at += 0.07 + hash(i) * 0.05) add(at, 0.0045 * (0.5 + loose), 0.018, i++);
  return (along: number, t: number) => {
    let h = 0;
    for (let i = 0; i < list.length; i++) {
      const F = list[i], w = F[2];
      if (Math.abs(along - F[0]) > w * 7 + 0.04) continue;
      const d = along - F[0] - F[4] * Math.sin(t + F[3]);
      if (d > w * 5 || d < -w * 5) continue;
      let da = Math.abs(((t - F[5]) % TAU + TAU) % TAU); if (da > Math.PI) da = TAU - da;
      const m = smooth(F[6] + 0.9, F[6] * 0.3, da);
      if (m <= 0) continue;
      const amp = F[1], q = d / (w * stiff);
      h += amp * m * (Math.exp(-q * q) - 0.55 * Math.exp(-((q - 1.7) * (q - 1.7))));
    }
    return h;
  };
}

export function buildSleeve(P: Profile, d: Dress, upper: number, fore: number, fine = true): Sleeve | null {
  if (!sleeved(d.sleeve)) return null;
  const end = cuffAt(d.sleeve, upper, fore), top = fore + upper + 0.03, len = top - end;
  if (len < 0.05) return null;
  const N = fine ? 36 : 24, cuff = d.cuff, band = Math.min(BAND[cuff] ?? 0.02, len * 0.4);
  const loose = d.loose, stiff = d.fabric === FABRIC.leather ? 1.25 : d.fabric === FABRIC.knit ? 1.3 : d.fabric === FABRIC.poplin ? 0.8 : 1;
  const ease = 0.005 + loose * 0.011;
  const thick = cuff === CUFF.hem ? 0.0025 : cuff === CUFF.rolled ? 0.008 : 0.004;
  const fold = folds(3 + cuff, len, fore - end, loose, stiff);
  const tight = cuff === CUFF.rib || cuff === CUFF.band;

  const M = 48, sec = new Float32Array((M + 1) * 4);
  for (let i = 0; i <= M; i++) for (let c = 0; c < 4; c++) sec[i * 4 + c] = P.at(end + (i / M) * len, c);
  for (let pass = 0; pass < 6; pass++) {
    const was = sec.slice();
    for (let i = 1; i < M; i++) for (let c = 0; c < 4; c++) {
      const o = i * 4 + c, v = (was[o - 4] + was[o] * 2 + was[o + 4]) / 4;
      sec[o] = c < 2 ? v : Math.max(v, P.at(end + (i / M) * len, c));
    }
  }
  const S = (along: number, c: number) => { const f = clamp01(along / len) * (M - 0.001), i = Math.floor(f), t = f - i; return sec[i * 4 + c] * (1 - t) + sec[i * 4 + 4 + c] * t; };
  const hang = sec.slice();
  for (let i = 0; i <= M; i++) for (let c = 2; c < 4; c++) for (let k = 1; k <= 4; k++) hang[i * 4 + c] = Math.max(hang[i * 4 + c], S((i / M) * len + k * 0.025, c) - k * 0.004);
  const girth = (along: number, c: number) => { const f = clamp01(along / len) * (M - 0.001), i = Math.floor(f), t = f - i; return hang[i * 4 + c] * (1 - t) + hang[i * 4 + 4 + c] * t; };

  const radius = (along: number, t: number) => {
    const z = end + along, cx = S(along, 0), cy = S(along, 1), ct = Math.cos(t), st = Math.sin(t);
    const rx = girth(along, 2), ry = girth(along, 3);
    const skin = P.reach(z, Math.atan2(cy + st * ry - P.at(z, 1), cx + ct * rx - P.at(z, 0)));
    const round = (a: number, b: number) => (a * b) / Math.hypot(b * ct, a * st);
    const mean = (rx + ry) / 2, k = 0.35 + loose * 0.4;
    let r = round(rx + (mean - rx) * k, ry + (mean - ry) * k) + ease;
    const skinR = round(P.at(z, 2), P.at(z, 3));
    if (tight) {
      const fit = Math.max(skinR, skin) + (cuff === CUFF.rib ? 0.0045 : 0.007);
      const gather = smooth(band * 0.85, band + 0.035, along);
      const puff = Math.exp(-(((along - band - 0.04) / 0.03) ** 2)) * (0.002 + loose * 0.005);
      r = fit + (r + puff - fit) * gather;
    } else if (cuff === CUFF.rolled) {
      const roll = along < band ? Math.sin((along / band) * Math.PI * 2) ** 2 * 0.004 + 0.006 * smooth(band + 0.01, band - 0.005, along) : 0.006 * smooth(band + 0.012, band, along);
      r += roll - 0.002;
    } else {
      r += (0.004 + loose * 0.006) * smooth(0.12, 0, along) + (cuff === CUFF.hem ? 0.0012 * smooth(band + 0.004, band, along) : 0.001);
    }
    const calm = tight ? smooth(band * 0.8, band + 0.02, along) : cuff === CUFF.rolled ? smooth(band, band + 0.02, along) : 0.6 + 0.4 * smooth(0, 0.04, along);
    r += fold(along, t) * calm * smooth(len, len - 0.08, along);
    r += 0.003 * Math.exp(-(((z - fore) / 0.04) ** 2)) * Math.max(0, st);
    return Math.max(r, skin + 0.004, skinR + 0.003);
  };

  const rows: { along: number; inset: number; open: number; lining: number }[] = [];
  const deep = Math.min(0.07, len * 0.5);
  rows.push({ along: deep, inset: 1, open: 0.25, lining: 1 }, { along: deep * 0.4, inset: 1, open: 0.4, lining: 1 }, { along: thick, inset: 1, open: 0.6, lining: 1 });
  for (let i = 1; i < 4; i++) { const a = (i / 4) * Math.PI; rows.push({ along: thick * (1 - Math.sin(a)), inset: 0.5 + 0.5 * Math.cos(a), open: 0.7 + 0.3 * (i / 4), lining: i < 2 ? 1 : 0 }); }
  const step = fine ? 0.01 : 0.016;
  const outer: number[] = [thick, thick + 0.004];
  for (const e of [band - 0.004, band, band + 0.004]) if (e > thick + 0.006) outer.push(e);
  for (let a = thick + step; a < len; a += a > len - 0.1 ? step * 2 : step) if (Math.abs(a - band) > 0.007) outer.push(a);
  outer.push(len);
  outer.sort((p, q) => p - q);
  for (const a of outer) rows.push({ along: a, inset: 0, open: 1, lining: 0 });

  const R = rows.length, W = N + 1, count = R * W;
  const pos = new Float32Array(count * 3), nrm = new Float32Array(count * 3), uv = new Float32Array(count * 2), info = new Float32Array(count * 4);
  const bones = new Uint8Array(count * 4), weights = new Float32Array(count * 4), acc = new Float32Array(PER);
  const around = TAU * 0.05;
  for (let i = 0; i < R; i++) {
    const row = rows[i], along = row.along, z = end + along, cx = S(along, 0), cy = S(along, 1);
    armWeights(z, fore, acc, 1, 0.075);
    strongest(acc, bones, weights, i * W * 4);
    for (let j = 0; j <= N; j++) {
      const t = -Math.PI / 2 - 0.6 + (j / N) * TAU, o = i * W + j;
      let r = radius(Math.max(along, thick), t);
      const shade = row.lining ? 1 : 0.86 + 0.14 * clamp01(0.6 + fold(along, t) * 90);
      if (row.inset > 0) {
        const inner = Math.max(P.reach(z, t) + 0.001, r - thick - (row.lining && along > thick ? 0.002 : 0));
        r += (Math.min(inner, r - 0.0015) - r) * row.inset;
      }
      pos[o * 3] = cx + Math.cos(t) * r; pos[o * 3 + 1] = cy + Math.sin(t) * r; pos[o * 3 + 2] = z;
      uv[o * 2] = (j / N) * around; uv[o * 2 + 1] = row.lining ? -along : along;
      info[o * 4] = 1 - clamp01(along / len); info[o * 4 + 1] = smooth(band + 0.003, band - 0.003, along); info[o * 4 + 2] = row.open * shade; info[o * 4 + 3] = row.lining;
      if (j) for (let c = 0; c < 4; c++) { bones[o * 4 + c] = bones[i * W * 4 + c]; weights[o * 4 + c] = weights[i * W * 4 + c]; }
    }
  }
  const index = new Uint32Array((R - 1) * N * 6);
  let q = 0;
  for (let i = 0; i < R - 1; i++) for (let j = 0; j < N; j++) {
    const a = i * W + j, b = a + 1, c = a + W, e = c + 1;
    index[q++] = a; index[q++] = b; index[q++] = c; index[q++] = b; index[q++] = e; index[q++] = c;
  }
  const at = (i: number, j: number) => (Math.min(R - 1, Math.max(0, i)) * W + ((j + N) % N)) * 3;
  for (let i = 0; i < R; i++) for (let j = 0; j <= N; j++) {
    const a = at(i, j - 1), b = at(i, j + 1), c = at(i - 1, j), e = at(i + 1, j);
    const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[e] - pos[c], vy = pos[e + 1] - pos[c + 1], vz = pos[e + 2] - pos[c + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, w = ux * vy - uy * vx, l = Math.hypot(x, y, w) || 1, o = (i * W + j) * 3;
    nrm[o] = x / l; nrm[o + 1] = y / l; nrm[o + 2] = w / l;
  }
  return { count, pos, nrm, uv, info, bones, weights, index, end };
}
