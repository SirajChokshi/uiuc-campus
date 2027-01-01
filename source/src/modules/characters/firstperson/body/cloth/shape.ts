
import * as THREE from 'three/webgpu';
import type { Profile } from '../../arms/profile.ts';
import { CUFF } from '../dress.ts';
import { SECTIONS } from './bake.ts';
import { ARM_SPAN, LEG_SPAN, foldsOf, sample } from './relief.ts';

const TAU = Math.PI * 2;
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const sm = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const bell = (x: number, r: number) => Math.exp(-((x / r) ** 2));

export const LAP = 8;
export const STRIDE = 20;

export interface SleeveCut { end: number; upper: number; fore: number; cuff: number; loose: number; fabric: number; profile: Profile;   span: number;   folds?: number }
export interface LegCut { lower: number; upper: number;   end: number; sec: Float32Array | null; loose: number; fabric: number; female: boolean;   s0: number; s1: number; scale: number;   gap: number;   hip?: readonly number[] | null }

const GIVE = [1, 1.1, 0.8, 0.9, 1.1, 0.9, 1.1];
const BAND = [0.02, 0.042, 0.042, 0.03, 0.045];
const FULLER = 0.13;

export function cuffEnd(s: number, upper: number, fore: number) {
  const z = s >= 0.5 ? fore * (1 - (s - 0.5) * 2) : fore + upper * (1 - s * 2);
  return mix(z, -0.008, sm(0.8, 0.92, s));
}

class Tube {
  v: number[] = []; idx: number[] = []; n = 0; starts: number[] = [];
  soften(N: number) {
    const V = this.v, W = N + 1;
    for (const start of this.starts) for (let i = 0; i < 6; i++) for (let j = 0; j <= N; j++) {
      const q = start + (i * W + j) * STRIDE, out = start + (6 * W + j) * STRIDE, k = i < 3 ? 0.8 : 0.5;
      const x = mix(V[q + 3], V[out + 3], k), y = mix(V[q + 4], V[out + 4], k), z = mix(V[q + 5], V[out + 5], k), l = Math.hypot(x, y, z) || 1;
      V[q + 3] = x / l; V[q + 4] = y / l; V[q + 5] = z / l;
    }
  }
  grid(rows: number, N: number, limb: number, flip: boolean, at: (i: number, j: number, o: Float32Array) => void) {
    const base = this.n, W = N + 1, o = new Float32Array(STRIDE), start = this.v.length;
    this.starts.push(start);
    for (let i = 0; i < rows; i++) for (let j = 0; j <= N; j++) {
      o.fill(0); at(i, j, o);
      o[8] = limb;
      if (flip) o[0] = -o[0];
      for (let k = 0; k < STRIDE; k++) this.v.push(o[k]);
    }
    this.n += rows * W;
    const V = this.v, P = (i: number, j: number) => start + (clamp(i, 0, rows - 1) * W + ((j + N) % N)) * STRIDE;
    for (let i = 0; i < rows; i++) for (let j = 0; j <= N; j++) {
      const a = P(i, j - 1), b = P(i, j + 1), c = P(i - 1, j), d = P(i + 1, j), q = start + (i * W + j) * STRIDE;
      const ux = V[b] - V[a], uy = V[b + 1] - V[a + 1], uz = V[b + 2] - V[a + 2], vx = V[d] - V[c], vy = V[d + 1] - V[c + 1], vz = V[d + 2] - V[c + 2];
      let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      if (!flip) { x = -x; y = -y; z = -z; }
      const l = Math.hypot(x, y, z) || 1;
      V[q + 3] = x / l; V[q + 4] = y / l; V[q + 5] = z / l;
    }
    for (let i = 0; i < rows - 1; i++) for (let j = 0; j < N; j++) {
      const a = base + i * W + j, b = a + 1, c = a + W, e = c + 1;
      if (!flip) this.idx.push(a, c, b, b, c, e); else this.idx.push(a, b, c, b, e, c);
    }
  }
}

interface Row { s: number; inset: number; lining: number; open: number;   shut?: number }

function lipRows(end: number, deep: number, thick: number): Row[] {
  const rows: Row[] = [{ s: end + deep, inset: 1, lining: 1, open: 0.2 }, { s: end + deep * 0.4, inset: 1, lining: 1, open: 0.35 }, { s: end + thick, inset: 1, lining: 1, open: 0.55 }];
  for (let i = 1; i < 4; i++) { const a = (i / 4) * Math.PI; rows.push({ s: end + thick * (1 - Math.sin(a)), inset: 0.5 + 0.5 * Math.cos(a), lining: i < 2 ? 1 : 0, open: 0.7 + 0.1 * i }); }
  return rows;
}

function cuffRows(end: number, thick: number): Row[] {
  const rows: Row[] = [{ s: end + 0.008, inset: 1, lining: 1, open: 0.85, shut: 0.85 }, { s: end + 0.004, inset: 1, lining: 0.8, open: 0.9, shut: 0.4 }, { s: end + thick, inset: 1, lining: 0.4, open: 0.95 }];
  for (let i = 1; i < 4; i++) { const a = (i / 4) * Math.PI; rows.push({ s: end + thick * (1 - Math.sin(a)), inset: 0.5 + 0.5 * Math.cos(a), lining: i < 2 ? 0.2 : 0, open: 0.97 }); }
  return rows;
}

function sleeve(T: Tube, c: SleeveCut, side: number, fine: boolean) {
  const P = c.profile, { end, fore, upper } = c, top = fore + upper + 0.02, len = top - end;
  const N = fine ? 48 : 28, step = fine ? 0.008 : 0.014, band = Math.min(BAND[c.cuff] ?? 0.02, len * 0.4);
  const tight = c.cuff === CUFF.rib || c.cuff === CUFF.band, rolled = c.cuff === CUFF.rolled;
  const long = end < 0.05, thick = c.cuff === CUFF.hem ? 0.002 : rolled ? 0.006 : long ? 0.0018 : 0.0025, give = (GIVE[c.fabric] ?? 1) * (c.folds ?? 1), loose = c.loose;
  const F = foldsOf(false, side);
  const M = 40, sec = new Float32Array((M + 1) * 4);
  for (let i = 0; i <= M; i++) for (let k = 0; k < 4; k++) sec[i * 4 + k] = P.at(Math.max(0, end + (i / M) * len), k);
  for (let pass = 0; pass < 8; pass++) { const w = sec.slice(); for (let i = 1; i < M; i++) for (let k = 0; k < 4; k++) { const o = i * 4 + k; sec[o] = (w[o - 4] + 2 * w[o] + w[o + 4]) / 4; } }
  const S = (s: number, k: number) => { const f = clamp((s - end) / len, 0, 1) * (M - 0.001), i = Math.floor(f), t = f - i; return sec[i * 4 + k] * (1 - t) + sec[i * 4 + 4 + k] * t; };
  const wrist = (P.at(0.015, 2) + P.at(0.015, 3)) / 2, belly = (P.at(fore * 0.75, 2) + P.at(fore * 0.75, 3)) / 2;
  const ease = 0.003 + loose * 0.005, snug = (P.at(0.02, 2) + P.at(0.02, 3)) / 2;
  const fuller = (s: number) => 1 + FULLER * sm(end, end + (long ? 0.05 : 0.09), s) * (1 - 0.6 * sm(fore * 0.9, fore + upper * 0.5, s));
  const shape = (s: number) => {
    const t = clamp(s / fore, 0, 1), up = clamp((s - fore) / upper, 0, 1);
    const f = wrist + (belly - wrist) * (long ? 0.3 + 0.7 * (0.3 * t + 0.7 * sm(0, 0.7, t)) : 0.25 * t + 0.75 * sm(0, 0.85, t));
    return (f + ease * (0.5 + 0.6 * t) - 0.003 * bell(s - fore, 0.045) + 0.003 * bell(s - fore * 0.68, 0.06) - (s > fore ? 0.002 * sm(0, 0.8, up) : 0)) * fuller(s);
  };
  const centred = (s: number) => (long ? mix(1, 0.5, sm(0.04, 0.12, s - end)) : 0.5);
  const E = 24, R = 16, env = new Float32Array((E + 1) * R), reach = Math.min(len, 0.12);
  for (let i = 0; i <= E; i++) for (let k = 0; k < R; k++) {
    const along = (i / E) * reach, s = end + along, a = (k / R) * TAU, dx = Math.sin(a), dy = Math.cos(a);
    const z = Math.max(s, 0), skin = P.reach(z, Math.atan2(dx, -dy));
    const m = centred(s), cx = S(s, 1) * m, cy = -S(s, 0) * m, off = (P.at(z, 1) - cx) * dx + (-P.at(z, 0) - cy) * dy;
    const drawn = snug * mix(0.95, 0.7, sm(0.03, 0.06, along)) - (cx * dx + cy * dy);
    const under = long ? mix(skin + off, Math.min(skin + off, drawn), sm(0.005, 0.035, along)) : skin * 0.95;
    env[i * R + k] = Math.min(under, wrist + 0.008 + Math.max(0, s) * 0.12) + (long ? 0.0016 + 0.001 * sm(0.03, 0.06, along) : 0.002);
  }
  {
    const w = env.slice();
    for (let i = 0; i <= E; i++) for (let k = 0; k < R; k++) {
      let m = 0;
      for (let q = Math.max(0, i - 1); q <= Math.min(E, i + 1); q++) for (let d = -1; d <= 1; d++) m = Math.max(m, w[q * R + ((k + d + R) % R)] - 0.004 * Math.abs(d));
      env[i * R + k] = m;
    }
    for (let i = 1; i <= E * 0.5; i++) for (let k = 0; k < R; k++) env[i * R + k] = Math.max(env[i * R + k], env[(i - 1) * R + k] - 0.001);
    for (let pass = 0; pass < 3; pass++) {
      w.set(env);
      for (let i = 0; i <= E; i++) for (let k = 0; k < R; k++) {
        const o = i * R, u = Math.max(0, i - 1) * R + k, d = Math.min(E, i + 1) * R + k;
        env[o + k] = (2 * w[o + k] + w[o + ((k + 1) % R)] + w[o + ((k + R - 1) % R)] + w[u] + w[d]) / 6;
      }
    }
  }
  const least = (along: number, u: number) => {
    const f = clamp(along / reach, 0, 0.9999) * E, i = Math.floor(f), t = f - i, g = (u % 1) * R, k = Math.floor(g) % R, k1 = (k + 1) % R, v = g - Math.floor(g);
    return mix(mix(env[i * R + k], env[i * R + k1], v), mix(env[(i + 1) * R + k], env[(i + 1) * R + k1], v), t);
  };
  const deep = Math.min(0.05, len * 0.4), rows = long ? cuffRows(end, thick) : lipRows(end, deep, thick);
  if (!long) rows.unshift({ s: end + deep + 0.005, inset: 1, lining: 1, open: 0.2, shut: 0.97 });
  rows.push({ s: end + thick, inset: 0, lining: 0, open: 1 });
  for (let s = end + thick + 0.004; s < top; s += s > fore + 0.12 ? step * 1.8 : step) rows.push({ s, inset: 0, lining: 0, open: 1 });
  rows.push({ s: top, inset: 0, lining: 0, open: 1 });
  for (let i = 1; i <= 5; i++) { const a = (i / 5) * (Math.PI / 2); rows.push({ s: top + 0.04 * Math.sin(a), inset: 0, lining: 0, open: 1, shut: Math.min(0.97, 1 - Math.cos(a)) }); }
  const fv = (s: number) => (s < fore ? (s / fore) * ARM_SPAN.joint : ARM_SPAN.joint + (s - fore)) / ARM_SPAN.long;
  T.grid(rows.length, N, side, !side, (i, j, o) => {
    const R = rows[i], s = R.s, along = s - end, u = j / N, a = u * TAU;
    const dx = Math.sin(a), dy = Math.cos(a);
    const rx = S(s, 3), ry = S(s, 2), mean = (rx + ry) / 2;
    const oval = (rx * ry) / Math.hypot(ry * dx, rx * dy) / mean;
    const round = mix(oval, 1, 0.35 + 0.4 * sm(0.02, 0.15, s));
    const skin = P.reach(Math.max(s, 0), Math.atan2(dx, -dy));
    let r = shape(s) * round;
    const cuff = sm(band + 0.004, band - 0.004, along);
    if (tight) {
      const fit = (mean + (c.cuff === CUFF.rib ? 0.001 : 0.0015) + 0.005 * sm(0, band * 0.7, along)) * mix(oval, 1, 0.35 * sm(0, band, along));
      const g = sm(band * 0.45, band + 0.025, along);
      r = mix(fit, r + bell(along - band - 0.04, 0.03) * (0.0015 + loose * 0.002), g);
    } else if (rolled) r += 0.005 * sm(band + 0.01, band - 0.004, along) + (along < band ? Math.sin((along / band) * Math.PI * 2) ** 2 * 0.003 : 0);
    else if (long) r = mix(r, (mean + 0.004 + loose * 0.003) * mix(oval, 1, 0.3), sm(0.045, 0, along));
    else r += (0.002 + loose * 0.004) * sm(0.1, 0, along);
    const calm = (tight ? sm(band * 0.9, band + 0.02, along) : rolled ? sm(band, band + 0.02, along) : long ? sm(0, 0.04, along) : 0.5 + 0.5 * sm(0, 0.03, along)) * sm(top, top - 0.1, s);
    const v = fv(s), h = sample(F.rest, u, v), hb = sample(F.bent, u, v);
    r *= 1 + calm * (0.045 * Math.sin(a * 2 + s * 9 + side * 2) + 0.03 * Math.sin(a * 3 - s * 13 + side));
    r += clamp(h, -1, 1.2) * (0.0045 + 0.002 * bell(s - fore, 0.08)) * give * calm;
    r += 0.004 * bell(s - fore, 0.035) * Math.max(0, -dy);
    const old = Math.min(skin, (wrist + 0.004) * round + Math.max(0, s) * 0.1) * 0.97 + 0.0015;
    const floor = along < reach ? mix(least(along, u), old, sm(reach * 0.7, reach, along)) : old;
    const gap = r - floor, e = long ? 0.002 : 0.004;
    r = floor + (gap > e ? gap : gap < -e ? 0 : ((gap + e) ** 2) / (4 * e));
    if (R.inset > 0) r = mix(r, long ? r - thick * 1.5 : Math.min(r - 0.0015, Math.max(skin * 0.9, r - thick - 0.003)), R.inset);
    const m = centred(s), cx = S(s, 1) * m, cy = -S(s, 0) * m, keep = 1 - (R.shut ?? 0);
    o[0] = (cx + dx * r) * keep; o[1] = (cy + dy * r) * keep; o[2] = s;
    o[6] = u * ARM_SPAN.round; o[7] = along + (R.shut ?? 0) * 0.03 * +(along > len);
    o[9] = u; o[10] = v; o[11] = clamp(along / ((fore + upper) * c.span), 0, 1);
    o[12] = cuff; o[13] = R.lining; o[14] = R.open; o[15] = Math.min(1, along / len);
    const near = bell(s - fore, 0.09), inside = Math.max(0, dy), out = Math.max(0, -dy);
    o[16] = (clamp(hb, -1, 1.2) * 0.006 * give - inside * 0.004 * bell(s - fore, 0.05) + out * 0.002 * near) * calm;
    o[17] = 0;
    o[18] = 0;
    o[19] = calm * give;
  });
}

function ideal(t: number, loose: number, female: boolean, out: number[]) {
  const k = female ? 0.95 : 1, e = 0.004 + loose * 0.01;
  const K = [[0, 0.047, 0.052], [0.12, 0.048, 0.053], [0.32, 0.052, 0.056], [0.5, 0.054, 0.057], [0.65, 0.061, 0.063], [0.85, 0.069, 0.071], [1, 0.075, 0.078]];
  let i = 0; while (i < K.length - 2 && t > K[i + 1][0]) i++;
  const f = clamp((t - K[i][0]) / (K[i + 1][0] - K[i][0]), 0, 1);
  const hang = e * (1.2 - 0.6 * t);
  out[0] = mix(K[i][1], K[i + 1][1], f) * k + hang; out[1] = mix(K[i][2], K[i + 1][2], f) * k + hang;
  return out;
}

function trouser(T: Tube, c: LegCut, side: number, fine: boolean) {
  const { lower, upper, end } = c, full = lower + upper, waist = c.hip && c.hip.length >= 11 ? c.hip : null, top = full + (waist ? waist[4] + 0.01 : 0.02), len = top - end;
  const N = fine ? 64 : 32, step = fine ? 0.012 : 0.02, thick = 0.004, give = GIVE[c.fabric] ?? 1, F = foldsOf(true, side);
  const id = [0, 0], tOf = (s: number) => (s < lower ? (0.5 * s) / lower : 0.5 + (0.5 * (s - lower)) / upper);
  const sec = (s: number, k: number) => { const f = clamp((s / full) * SECTIONS - 0.5, 0, SECTIONS - 1.001), i = Math.floor(f), t = f - i; return c.sec![i * 4 + k] * (1 - t) + c.sec![i * 4 + 4 + k] * t; };
  const rows = lipRows(end, 0.08, thick);
  rows.unshift({ s: end + 0.1, inset: 2, lining: 1, open: 0.1 });
  rows.push({ s: end + thick, inset: 0, lining: 0, open: 1 });
  for (let s = end + thick + 0.006; s < top; s += Math.abs(s - lower) < 0.1 ? step * 0.6 : step) rows.push({ s, inset: 0, lining: 0, open: 1 });
  rows.push({ s: top, inset: 0, lining: 0, open: 1 });
  for (let i = 1; i <= 3; i++) { const a = (i / 3) * (Math.PI / 2); rows.push({ s: top + (waist ? 0.015 : 0.03) * Math.sin(a), inset: 0, lining: 0, open: 1, shut: Math.min(0.97, 1 - Math.cos(a)) }); }
  const fv = (s: number) => (s < lower ? (Math.max(0, s) / lower) * LEG_SPAN.joint : LEG_SPAN.joint + ((s - lower) / upper) * (LEG_SPAN.long - LEG_SPAN.joint)) / LEG_SPAN.long;
  const long = end < 0.1;
  T.grid(rows.length, N, 2 + side, !side, (i, j, o) => {
    const R = rows[i], s = R.s, along = s - end, u = j / N, a = u * TAU, dx = Math.sin(a), dy = Math.cos(a), t = clamp(tOf(s), 0, 1);
    ideal(t, c.loose, c.female, id);
    let w = id[0], d = id[1], cx = 0, cy = 0;
    if (c.sec) {
      const mw = sec(s, 2) * c.scale, md = sec(s, 3) * c.scale;
      w = clamp(mix(w, mw * 0.9, 0.3), w * 0.92, w * 1.08); d = clamp(mix(d, md * 0.9, 0.3), d * 0.92, d * 1.08);
    }
    cy += -0.006 * bell(t - 0.33, 0.1) + 0.005 * bell(t - 0.72, 0.15);
    const tuck = sm(full - 0.1, full + 0.02, s), seat = sm(full - 0.24, full - 0.06, s);
    if (dx < 0) w = mix(w, Math.max(w, c.gap + 0.01), seat);
    d += 0.006 * seat;
    w *= 1 - 0.08 * tuck; d *= 1 - 0.2 * tuck;
    if (waist) {
      const up = clamp((s - full) / waist[4], 0, 1), down = clamp((s - full + 0.07) / 0.07, 0, 1), meet = sm(full - 0.25, full - 0.07, s);
      const at = (k: number) => (s > full ? mix(waist[5 + k], waist[8 + k], up) : mix(waist[1 + k], waist[5 + k], down));
      const outer = clamp(Math.max(at(0), waist[2]), 0.065, 0.09), depth = clamp(at(2), 0.06, 0.08), inside = 1.02 - 0.05 * sm(top - 0.01, top, s) + (side ? 0.012 * sm(full - 0.08, full, s) : 0);
      const mid = mix(0, (outer - c.gap) / 2, sm(full - 0.12, full, s));
      cx = mix(cx, mid, meet); cy = mix(cy, clamp(at(1), -0.02, 0.015), meet);
      w = mix(w, (dx < 0 ? c.gap + mid + 0.015 : outer - mid) * inside, meet);
      d = mix(d, depth * inside, meet);
    } else if (c.hip) {
      const meet = sm(full - 0.25, full - 0.07, s), inside = 1.02 - 0.12 * sm(full - 0.07, top, s);
      cx = mix(cx, clamp(c.hip[0], -0.015, 0.005), meet); cy = mix(cy, clamp(c.hip[1], 0, 0.015), meet);
      w = mix(w, clamp((dx < 0 ? Math.max(c.hip[2], c.gap + c.hip[0] + 0.005) : c.hip[2]) * inside, w * 0.8, w), meet);
      d = mix(d, clamp(c.hip[3] * inside, d * 0.8, d * 1.03), meet);
    }
    const q = dx < 0 ? mix(2.2, waist ? 3.4 : 2.8, seat) : 2.2, e = (Math.abs(dx / w) ** q + Math.abs(dy / d) ** q) ** (-1 / q);
    const v = fv(s), h = sample(F.rest, u, v), hb = sample(F.bent, u, v), hh = sample(F.hip!, u, v);
    const calm = (1 - tuck) * (long ? 1 : 0.6);
    let r = e + h * 0.004 * give * calm * sm(0, 0.02, along);
    r += 0.003 * bell(s - lower, 0.05) * Math.max(0, dy);
    if (R.inset > 1) r = 0.002; else if (R.inset > 0) r = mix(r, r - 0.01, R.inset);
    const drop = long ? -0.012 * Math.max(0, -dy) * sm(0.08, 0, along) + 0.004 * Math.max(0, dy) * sm(0.06, 0, along) : 0;
    const keep = 1 - (R.shut ?? 0);
    o[0] = cx + dx * r * keep; o[1] = cy + dy * r * keep; o[2] = s + drop;
    o[6] = u * LEG_SPAN.round; o[7] = along;
    o[9] = u; o[10] = v; o[11] = clamp((s - c.s0) / (c.s1 - c.s0), 0, 1);
    o[12] = sm(0.025, 0.018, along); o[13] = R.lining; o[14] = R.open * mix(1, 0.55, seat * Math.max(0, -dx) * (waist ? sm(full - 0.04, full - 0.12, s) : 1)); o[15] = Math.min(1, along / len);
    const back = Math.max(0, -dy);
    o[16] = (hb * 0.004 * give - back * 0.01 * bell(s - lower, 0.05)) * calm;
    o[17] = hh * 0.003 * give * (1 - tuck);
    o[18] = waist ? sm(full - 0.12, full + 0.05, s) * mix(0.85, 1, sm(full, full + 0.04, s)) : sm(full - 0.14, full, s) * mix(0.3, 0.6, Math.max(0, -dx));
    o[19] = calm * give;
  });
}

export interface Built { geometry: THREE.BufferGeometry; sleeves: number; all: number; bytes: number;   lap: Float32Array | null }

export function build(arm: SleeveCut | null, leg: LegCut | null, fine: boolean): Built | null {
  const T = new Tube();
  if (arm) for (const s of [0, 1]) sleeve(T, arm, s, fine);
  if (arm && arm.end < 0.05) T.soften(fine ? 48 : 28);
  const sleeves = T.idx.length, from = T.v.length;
  if (leg) for (const s of [0, 1]) trouser(T, leg, s, fine);
  let lap: Float32Array | null = null;
  if (leg) {
    lap = new Float32Array(LAP);
    for (let o = from; o < T.v.length; o += STRIDE) {
      if (T.v[o + 8] !== 3 || T.v[o + 13] > 0) continue;
      const k = Math.round(((T.v[o + 2] - leg.lower) / leg.upper) * (LAP - 1));
      if (k >= 0 && k < LAP) lap[k] = Math.max(lap[k], T.v[o + 1]);
    }
    for (let k = 1; k < LAP; k++) if (!lap[k]) lap[k] = lap[k - 1];
    for (let k = LAP - 2; k >= 0; k--) if (!lap[k]) lap[k] = lap[k + 1];
  }
  if (!T.n) return null;
  const data = new Float32Array(T.v), buf = new THREE.InterleavedBuffer(data, STRIDE), g = new THREE.BufferGeometry();
  const at = (k: string, n: number, o: number) => g.setAttribute(k, new THREE.InterleavedBufferAttribute(buf, n, o));
  at('position', 3, 0); at('normal', 3, 3); at('uv', 2, 6); at('aBones', 4, 8); at('aInfo', 4, 12); at('aBend', 4, 16);
  const index = T.n < 65536 ? Uint16Array.from(T.idx) : Uint32Array.from(T.idx);
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 3);
  return { geometry: g, sleeves, all: index.length, bytes: data.byteLength + index.byteLength, lap };
}
