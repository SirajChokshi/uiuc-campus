import type * as THREE from 'three/webgpu';
import { CHEST, HIPS, SPINE, foot, hand, shin, thigh, upper } from '../../../rig.ts';
import { SURF } from '../../../roles.ts';
import { control, hasControl } from '../../../spec.ts';
import { armOf, partOf, type Source } from '../outfit.ts';
import { LIN, flat, readable, texel, type Pixels } from '../read.ts';

export const SW = 384, SH = 768;
export const SECTIONS = 24;

export interface Sheet { rgb: Uint8Array; mask: Uint8Array; bump: Uint8Array; fill: number;   relief: number; sheen: number; detail: number;   body?: Body }
export interface Body { torso: [number, number, number] | null; sleeve: [number, number, number]; even: boolean }
export interface Maps { color: Pixels | null; normal: Pixels | null }

export interface LegFit {
  cover: number;
  rgb: [number, number, number]; mask: [number, number, number];
  fabric: number;
  kind: number;
  sec: Float32Array;
  hem: number;
  sheet: Sheet | null;
  matte?: boolean;
}
export interface Baked { arm: Sheet | null; leg: LegFit | null }

const TAU = Math.PI * 2;
const SRGB = Uint8Array.from({ length: 4096 }, (_, i) => { const c = i / 4095; return Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)); });
export const srgb = (c: number) => SRGB[c <= 0 ? 0 : c >= 1 ? 4095 : (c * 4095 + 0.5) | 0];
const b8 = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));

export const armTurn = (out: number, z: number) => { const a = Math.atan2(out, -z) / TAU; return a < 0 ? a + 1 : a; };

interface Tri {
  U: Float32Array | null; C: Float32Array | null; S: Float32Array | null; src: Source; tint: [number, number, number];
  col: Pixels | null; nrm: Pixels | null; nx: number; ny: number; ao: boolean; gain: boolean;
}

class Canvas {
  n = SW * SH;
  rgb = new Uint8Array(this.n * 3); mask = new Uint8Array(this.n * 3); bump = new Uint8Array(this.n * 3);
  depth = new Float32Array(this.n).fill(-1);
  relief = 0; sheen = 0; detail = 0; weight = 0;
  tri(T: Tri, i: number, j: number, k: number, u: number[], v: number[], d: number[]) {
    let u1 = u[1], u2 = u[2];
    if (u1 - u[0] > 0.5) u1 -= 1; else if (u[0] - u1 > 0.5) u1 += 1;
    if (u2 - u[0] > 0.5) u2 -= 1; else if (u[0] - u2 > 0.5) u2 += 1;
    const ax = u[0] * SW, bx = u1 * SW, cx = u2 * SW, ay = v[0] * SH, by = v[1] * SH, cy = v[2] * SH;
    const det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(det) < 1e-6) return;
    const x0 = Math.floor(Math.min(ax, bx, cx)), x1 = Math.ceil(Math.max(ax, bx, cx)), y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(SH - 1, Math.ceil(Math.max(ay, by, cy)));
    if (x1 - x0 > SW / 2 || y1 - y0 > SH / 3) return;
    const { U, C, S, src, tint, col, nrm } = T, mask = src.mask, orm = src.orm;
    let s0 = 0, t0 = 0, s1 = 0, t1 = 0, s2 = 0, t2 = 0, m00 = 0, m01 = 0, m10 = 0, m11 = 0;
    if (U) {
      s0 = U[i * 2]; t0 = U[i * 2 + 1]; s1 = U[j * 2] - s0; t1 = U[j * 2 + 1] - t0; s2 = U[k * 2] - s0; t2 = U[k * 2 + 1] - t0;
      if (nrm) {
        const dsx = ((cy - ay) * s1 - (by - ay) * s2) / det, dsy = ((bx - ax) * s2 - (cx - ax) * s1) / det;
        const dtx = ((cy - ay) * t1 - (by - ay) * t2) / det, dty = ((bx - ax) * t2 - (cx - ax) * t1) / det;
        const ls = Math.hypot(dsx, dsy) || 1, lt = Math.hypot(dtx, dty) || 1;
        m00 = dsx / ls; m01 = dsy / ls; m10 = -dtx / lt; m11 = -dty / lt;
      }
    }
    const open = S ? S[i * 4 + 2] : 1;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5 - ax, py = y + 0.5 - ay;
      const p = (px * (cy - ay) - (cx - ax) * py) / det, q = ((bx - ax) * py - px * (by - ay)) / det;
      if (p < -0.06 || q < -0.06 || p + q > 1.06) continue;
      const o = y * SW + (((x % SW) + SW) % SW), dd = d[0] + p * (d[1] - d[0]) + q * (d[2] - d[0]);
      if (dd <= this.depth[o]) continue;
      this.depth[o] = dd;
      let r = tint[0], g = tint[1], b = tint[2], ex = 0, ey = 0, ao = open;
      const w = o * 3;
      this.mask[w] = this.mask[w + 1] = this.mask[w + 2] = 0;
      if (U) {
        const s = s0 + p * s1 + q * s2, t = t0 + p * t1 + q * t2;
        if (col) { const e = texel(col, s, t); r *= LIN[col.d[e]]; g *= LIN[col.d[e + 1]]; b *= LIN[col.d[e + 2]]; }
        if (mask) { const e = texel(mask, s, t); this.mask[w] = mask.d[e]; this.mask[w + 1] = mask.d[e + 1]; this.mask[w + 2] = mask.d[e + 2]; }
        if (orm && T.ao) ao *= orm.d[texel(orm, s, t)] / 255;
        if (nrm) { const e = texel(nrm, s, t), X = (nrm.d[e] / 127.5 - 1) * T.nx, Y = (nrm.d[e + 1] / 127.5 - 1) * T.ny; ex = X * m00 + Y * m10; ey = X * m01 + Y * m11; this.relief++; }
      }
      if (C) { r *= C[i * 3]; g *= C[i * 3 + 1]; b *= C[i * 3 + 2]; }
      this.rgb[w] = srgb(r); this.rgb[w + 1] = srgb(g); this.rgb[w + 2] = srgb(b);
      this.bump[w] = b8(127.5 + ex * 127.5); this.bump[w + 1] = b8(127.5 + ey * 127.5); this.bump[w + 2] = b8(ao * 255);
    }
  }
  done(): Sheet | null {
    const n = this.n, has = new Uint8Array(n), L = [this.rgb, this.mask, this.bump];
    let filled = 0;
    for (let o = 0; o < n; o++) if (this.depth[o] > -1) { has[o] = 1; filled++; }
    if (filled < n * 0.05) return null;
    const copy = (o: number, f: number) => { for (const A of L) for (let k = 0; k < 3; k++) A[o * 3 + k] = A[f * 3 + k]; };
    for (let y = 0; y < SH; y++) {
      let first = -1; for (let x = 0; x < SW; x++) if (has[y * SW + x]) { first = x; break; }
      if (first < 0) continue;
      let x = first;
      for (let c = 0; c < SW;) {
        const o = y * SW + ((x + 1) % SW);
        if (has[o]) { x++; c++; continue; }
        let g = 1; while (!has[y * SW + ((x + 1 + g) % SW)]) g++;
        for (let e = 1; e <= g; e++) { const t = y * SW + ((x + e) % SW); copy(t, y * SW + ((e <= g / 2 ? x : x + g + 1) % SW)); has[t] = 2; }
        x += g; c += g;
      }
    }
    let last = -1;
    for (let y = 0; y < SH; y++) { if (has[y * SW]) last = y; else if (last >= 0) { for (let x = 0; x < SW; x++) { copy(y * SW + x, last * SW + x); has[y * SW + x] = 2; } } }
    last = -1;
    for (let y = SH - 1; y >= 0; y--) { if (has[y * SW]) last = y; else for (let x = 0; x < SW; x++) copy(y * SW + x, last * SW + x); }
    const w = this.weight || 1;
    return { rgb: this.rgb, mask: this.mask, bump: this.bump, fill: filled / n, relief: Math.min(1, this.relief / filled), sheen: this.weight ? this.sheen / w : 1, detail: this.weight ? this.detail / w : 1 };
  }
}

export function legAxis(J: ArrayLike<number>, y: number, out: number[]) {
  const T = thigh(1) * 3, K = shin(1) * 3, F = foot(1) * 3, A = y > J[K + 1] ? K : F, B = y > J[K + 1] ? T : K;
  const t = Math.max(0, Math.min(1, (y - J[A + 1]) / (J[B + 1] - J[A + 1])));
  out[0] = J[A] + (J[B] - J[A]) * t; out[1] = J[A + 2] + (J[B + 2] - J[A + 2]) * t;
  return out;
}

export const legSpan = (J: ArrayLike<number>) => [J[foot(1) * 3 + 1] - 0.04, J[thigh(1) * 3 + 1] + 0.04];

function centre(pts: number[], y0: number, y1: number) {
  const M = 16, lo = new Float32Array(M * 2).fill(9), hi = new Float32Array(M * 2).fill(-9), c = new Float32Array(M * 2), ok: number[] = [];
  for (let i = 0; i < pts.length; i += 3) {
    const m = Math.max(0, Math.min(M - 1, Math.floor(((pts[i + 1] - y0) / (y1 - y0)) * M)));
    lo[m * 2] = Math.min(lo[m * 2], pts[i]); hi[m * 2] = Math.max(hi[m * 2], pts[i]); lo[m * 2 + 1] = Math.min(lo[m * 2 + 1], pts[i + 2]); hi[m * 2 + 1] = Math.max(hi[m * 2 + 1], pts[i + 2]);
  }
  for (let m = 0; m < M; m++) if (hi[m * 2] > lo[m * 2]) { ok.push(m); c[m * 2] = (lo[m * 2] + hi[m * 2]) / 2; c[m * 2 + 1] = (lo[m * 2 + 1] + hi[m * 2 + 1]) / 2; }
  if (ok.length) for (let m = 0; m < M; m++) { let b = ok[0]; for (const q of ok) if (Math.abs(q - m) < Math.abs(b - m)) b = q; c[m * 2] = c[b * 2]; c[m * 2 + 1] = c[b * 2 + 1]; }
  for (let pass = 0; pass < 6; pass++) { const w = c.slice(); for (let m = 1; m < M - 1; m++) for (let k = 0; k < 2; k++) c[m * 2 + k] = (w[m * 2 + k - 2] + 2 * w[m * 2 + k] + w[m * 2 + k + 2]) / 4; }
  return (y: number, out: number[]) => { const f = Math.max(0, Math.min(M - 1.001, ((y - y0) / (y1 - y0)) * M - 0.5)), m = Math.floor(f), t = f - m; out[0] = c[m * 2] * (1 - t) + c[m * 2 + 2] * t; out[1] = c[m * 2 + 1] * (1 - t) + c[m * 2 + 3] * t; return out; };
}

interface Part { T: Tri; P: Float32Array; idx: ArrayLike<number>; arm: number[]; leg: number[] }

export function bake(list: Source[], J: ArrayLike<number>, end: number, skin: [number, number, number] | null, skip?: (g: THREE.BufferGeometry) => boolean, maps?: Map<Source, Maps>): Baked {
  const top = J[upper(1) * 3 + 1], len = top - J[hand(1) * 3 + 1], ax = J[upper(1) * 3], az = J[upper(1) * 3 + 2];
  const [y0, y1] = legSpan(J), hipY = J[thigh(1) * 3 + 1], ankY = J[foot(1) * 3 + 1];
  const arm = end > 0.08 ? new Canvas() : null, leg = new Canvas();
  const u = [0, 0, 0], v = [0, 0, 0], d = [0, 0, 0], c = [0, 0], e = [0, 0];
  const pts: number[] = [], apts: number[] = [], votes = new Float32Array(10), bare = new Float32Array(SECTIONS), clad = new Float32Array(SECTIONS);
  const sum = [0, 0, 0, 0, 0, 0], parts: Part[] = []; let ns = 0, matte = false;
  const worn = new Float64Array(16), front = new Float64Array(16); let even = false;
  for (const src of list) {
    const g = src.geometry, A = g.attributes, I = g.index, mt = src.material;
    if (!readable(A.position) || !readable(A.aBones) || !readable(A.aWeights) || !readable(I)) continue;
    if (mt.map && !src.color) continue;
    const P = flat(A.position, 3), B = flat(A.aBones, 4), W = flat(A.aWeights, 4), U = readable(A.uv) ? flat(A.uv, 2) : null;
    const S = readable(A.aSurf) && g.userData.surf === 'body' ? flat(A.aSurf, 4) : null;
    const C = mt.vertexColors && readable(A.color) ? flat(A.color, 3) : null;
    const tc = mt.color, M = maps?.get(src), ctl = hasControl(mt.userData);
    const T: Tri = { U, C, S, src, tint: tc ? [tc.r, tc.g, tc.b] : [1, 1, 1], col: M?.color ?? src.color, nrm: M?.normal ?? null, nx: mt.normalScale?.x ?? 1, ny: (mt.normalScale?.y ?? 1) * (g.userData.flipNormal ? -1 : 1), ao: !!mt.aoMap && mt.aoMap === mt.roughnessMap, gain: ctl };
    const part: Part = { T, P, idx: I.array, arm: [], leg: [] }; parts.push(part);
    const idx = I.array, noLeg = skip?.(g) ?? false;
    for (let t = 0; t + 2 < idx.length; t += 3) {
      const i = idx[t], j = idx[t + 1], k = idx[t + 2];
      let bone = B[i * 4] | 0, best = W[i * 4];
      for (let q = 1; q < 4; q++) if (W[i * 4 + q] > best) { best = W[i * 4 + q]; bone = B[i * 4 + q] | 0; }
      const kind = S ? Math.round(S[i * 4]) : -1;
      if (kind === SURF.eye || kind === SURF.hair) continue;
      const mx = (P[i * 3] + P[j * 3] + P[k * 3]) / 3, my = (P[i * 3 + 1] + P[j * 3 + 1] + P[k * 3 + 1]) / 3, mz = (P[i * 3 + 2] + P[j * 3 + 2] + P[k * 3 + 2]) / 3;
      const side = armOf(bone);
      const isLeg = side < 0 && !noLeg && mx > 0.005 && my < y1 && my > y0 && (bone >= thigh(1) || bone === 0);
      const isFront = !!arm && (bone === CHEST || bone === SPINE) && (t / 3) % 3 === 0 && mz < J[CHEST * 3 + 2] - 0.03 && my > J[HIPS * 3 + 1] + 0.05 && Math.abs(mx) < 0.18;
      if (!(side === 1 && arm && partOf(bone) <= 3) && !isLeg && !isFront) continue;
      let r = T.tint[0], gg = T.tint[1], b = T.tint[2], m0 = 0, m1 = 0, m2 = 0, gain = 1;
      if (U) {
        const s = (U[i * 2] + U[j * 2] + U[k * 2]) / 3, w = (U[i * 2 + 1] + U[j * 2 + 1] + U[k * 2 + 1]) / 3;
        if (src.color) { const o = texel(src.color, s, w); r *= LIN[src.color.d[o]]; gg *= LIN[src.color.d[o + 1]]; b *= LIN[src.color.d[o + 2]]; }
        if (src.mask) { const o = texel(src.mask, s, w); m0 = src.mask.d[o]; m1 = src.mask.d[o + 1]; m2 = src.mask.d[o + 2]; }
        if (ctl && src.orm) gain = (src.orm.d[texel(src.orm, s, w) + 2] / 255) * 2;
      }
      if (C) { r *= C[i * 3]; gg *= C[i * 3 + 1]; b *= C[i * 3 + 2]; }
      let flesh = kind === SURF.skin;
      if (kind < 0 && skin && m0 + m1 + m2 < 80) { const a1 = r + gg + b + 1e-4, a2 = skin[0] + skin[1] + skin[2] + 1e-4; flesh = Math.hypot(r / a1 - skin[0] / a2, gg / a1 - skin[1] / a2) < 0.06 && a1 / a2 > 0.45 && a1 / a2 < 2; }
      const note = (K: Canvas) => { K.sheen += gain * control(mt.userData, 'sheen'); K.detail += control(mt.userData, 'detail') * (S ? 1 - 0.45 * S[i * 4 + 1] : 1); K.weight++; };
      const ch = m0 > 128 ? 0 : m1 > 128 ? 4 : m2 > 128 ? 8 : 12;
      if (isFront && !flesh && kind !== SURF.hard) { front[ch] += r; front[ch + 1] += gg; front[ch + 2] += b; front[ch + 3]++; }
      if (side !== 1 && !isLeg) continue;
      if (side === 1) {
        if (flesh || kind === SURF.hard) continue;
        const along = (top - my) / len;
        if (along > 0.2 * end && along < 0.85 * end) { worn[ch] += r; worn[ch + 1] += gg; worn[ch + 2] += b; worn[ch + 3]++; }
        if (g.userData.hero || (g.userData.spec && g.userData.player)) even = true;
        part.arm.push(t); note(arm!);
        if ((top - my) / len < end) apts.push(mx - ax, my, mz - az);
        continue;
      }
      const sec = Math.max(0, Math.min(SECTIONS - 1, Math.floor(((my - ankY) / (hipY - ankY)) * SECTIONS)));
      legAxis(J, my, c);
      const shod = bone >= foot(1) || (kind === SURF.leather && my < ankY + 0.12) || (kind === SURF.hard);
      if (flesh) { bare[sec]++; continue; }
      if (shod) continue;
      clad[sec]++;
      if (kind >= 0) votes[kind]++;
      pts.push(mx - c[0], my, mz - c[1]);
      if (my > ankY + 0.15 && my < hipY - 0.15) { sum[0] += r; sum[1] += gg; sum[2] += b; sum[3] += m0; sum[4] += m1; sum[5] += m2; ns++; }
      part.leg.push(t); note(leg);
      if (kind === SURF.denim && mt.userData?.denim > 0) matte = true;
    }
  }
  const ac = centre(apts, top - len * end, top), lc = centre(pts, y0, y1);
  for (const { T, P, idx, arm: A, leg: G } of parts) {
    for (const t of A) {
      for (let q = 0; q < 3; q++) { const o = idx[t + q] * 3; ac(P[o + 1], e); const ox = P[o] - ax - e[0], oz = P[o + 2] - az - e[1]; u[q] = armTurn(ox, oz); v[q] = 1 - (top - P[o + 1]) / len / end; d[q] = Math.hypot(ox, oz); }
      arm!.tri(T, idx[t], idx[t + 1], idx[t + 2], u, v, d);
    }
    for (const t of G) {
      for (let q = 0; q < 3; q++) { const o = idx[t + q] * 3; legAxis(J, P[o + 1], c); lc(P[o + 1], e); const ox = P[o] - c[0] - e[0], oz = P[o + 2] - c[1] - e[1]; u[q] = armTurn(ox, oz); v[q] = (P[o + 1] - y0) / (y1 - y0); d[q] = Math.hypot(ox, oz); }
      leg.tri(T, idx[t], idx[t + 1], idx[t + 2], u, v, d);
    }
  }
  const sheet = arm?.done() ?? null;
  if (sheet) {
    let ch = 0, all = 0;
    for (let k = 0; k < 16; k += 4) { all += worn[k + 3]; if (worn[k + 3] > worn[ch + 3]) ch = k; }
    const mean = (A: Float64Array): [number, number, number] => [A[ch] / A[ch + 3], A[ch + 1] / A[ch + 3], A[ch + 2] / A[ch + 3]];
    if (worn[ch + 3] > 0) sheet.body = { sleeve: mean(worn), torso: worn[ch + 3] > all * 0.7 && front[ch + 3] > 20 ? mean(front) : null, even };
  }
  const fit = fitLeg(pts, clad, bare, votes, sum, ns, leg, ankY, hipY);
  if (fit && matte) fit.matte = true;
  return { arm: sheet, leg: fit };
}

export function pantsOf(src: Source, leg: LegFit, J: ArrayLike<number>): Uint8Array | null {
  const g = src.geometry, A = g.attributes;
  if (!readable(A.position) || !readable(A.aBones) || !readable(A.aWeights)) return null;
  const ch = leg.mask.indexOf(Math.max(...leg.mask)), dyed = !!src.mask && leg.mask[ch] > 0.5 && readable(A.uv);
  const S = readable(A.aSurf) && g.userData.surf === 'body' ? flat(A.aSurf, 4) : null;
  if (!dyed && (!S || leg.kind !== SURF.denim)) return null;
  const P = flat(A.position, 3), B = flat(A.aBones, 4), W = flat(A.aWeights, 4), U = dyed ? flat(A.uv, 2) : null, n = P.length / 3, out = new Uint8Array(n);
  const hip = J[thigh(1) * 3 + 1];
  for (let i = 0; i < n; i++) {
    const y = P[i * 3 + 1];
    if (y < hip - 0.3 || y > hip + 0.25) continue;
    const kind = S ? Math.round(S[i * 4]) : -1;
    if (kind === SURF.skin || kind === SURF.hair) continue;
    let arm = 0;
    for (let c = 0; c < 4; c++) if (armOf(B[i * 4 + c] | 0) >= 0) arm += W[i * 4 + c];
    if (arm > 0.3) continue;
    if (U) out[i] = src.mask!.d[texel(src.mask!, U[i * 2], U[i * 2 + 1]) + ch] > 100 || (kind === leg.kind && kind === SURF.denim) ? 1 : 0;
    else if (kind === SURF.leather || kind === SURF.hard) continue;
    else out[i] = kind === leg.kind ? 1 : 0;
  }
  return out;
}

function fitLeg(pts: number[], clad: Float32Array, bare: Float32Array, votes: Float32Array, sum: number[], ns: number, leg: Canvas, ankY: number, hipY: number): LegFit | null {
  if (ns < 20) return null;
  let low = SECTIONS;
  for (let s = SECTIONS - 3; s >= 0; s--) { if (clad[s] > 2 && clad[s] > bare[s] * 0.5) low = s; else if (bare[s] > clad[s]) break; }
  const cover = Math.min(1, (SECTIONS - low) / SECTIONS);
  if (cover < 0.3) return null;
  const sec = new Float32Array(SECTIONS * 4), ok = new Uint8Array(SECTIONS), h = (hipY - ankY) / SECTIONS;
  const xs: number[][] = Array.from({ length: SECTIONS }, () => []), zs: number[][] = Array.from({ length: SECTIONS }, () => []);
  let hem = 9;
  for (let i = 0; i < pts.length; i += 3) {
    const s = Math.floor((pts[i + 1] - ankY) / h);
    if (s < low - 1) continue;
    hem = Math.min(hem, pts[i + 1]);
    if (s < 0 || s >= SECTIONS) continue;
    xs[s].push(pts[i]); zs[s].push(pts[i + 2]);
  }
  for (let s = 0; s < SECTIONS; s++) {
    if (xs[s].length < 8) continue;
    xs[s].sort((a, b) => a - b); zs[s].sort((a, b) => a - b);
    const lo = Math.floor(xs[s].length * 0.04), hi = Math.floor(xs[s].length * 0.96);
    sec.set([(xs[s][lo] + xs[s][hi]) / 2, (zs[s][lo] + zs[s][hi]) / 2, (xs[s][hi] - xs[s][lo]) / 2, (zs[s][hi] - zs[s][lo]) / 2], s * 4); ok[s] = 1;
  }
  let last = ok.indexOf(1); if (last < 0) return null;
  for (let s = 0; s < SECTIONS; s++) { if (ok[s]) last = s; else sec.copyWithin(s * 4, last * 4, last * 4 + 4); }
  for (let pass = 0; pass < 3; pass++) { const w = sec.slice(); for (let s = 1; s < SECTIONS - 1; s++) for (let k = 0; k < 4; k++) sec[s * 4 + k] = (w[s * 4 + k - 4] + 2 * w[s * 4 + k] + w[s * 4 + k + 4]) / 4; }
  let fabric = 0; for (let k = 1; k < 7; k++) if (votes[k] > votes[fabric]) fabric = k;
  const kind = fabric;
  const r = sum[0] / ns, g = sum[1] / ns, b = sum[2] / ns;
  if (fabric === 0 && b > r * 1.5 && b > g * 1.15) fabric = SURF.denim;
  return { cover, rgb: [r, g, b], mask: [sum[3] / ns / 255, sum[4] / ns / 255, sum[5] / ns / 255], fabric, kind, sec, hem: Math.max(hem, ankY - 0.04), sheet: leg.done() };
}
