import * as THREE from 'three/webgpu';
import type { Part } from '../../../detail/bind.ts';
import { CHEST, HEAD, HIPS, JAW, NECK, SPINE, clav, fing, foot, fore, hand, shin, sx, thigh, toe, upper, type Rig } from '../../../rig.ts';

export const KNEE = 0, ELBOW = 2, HIP = 4, PIT = 6, BACK = 8, SEAT = 10, REGIONS = 12;
export const ATTR = 'aFold';
export const LOOSE_STEP = 16;
export const UNEVEN = 64;

const sm = (x: number, a: number, b: number) => { const t = (x - a) / (b - a); if (t <= 0) return 0; if (t >= 1) return 1; return t * t * (3 - 2 * t); };
const bell = (x: number, r: number) => { const q = x / r, e = q * q; return e > 750 ? 0 : Math.exp(-e); };
const GIVE = [1, 1, 0.85, 0.65, 0.95, 0, 1];
const GAIN = [1.15, 1, 0.85, 0.55, 0.85, 0.8];
export const clothOf = (k: number) => (k >= 0 && k <= 6 ? GIVE[Math.round(k)] : 0);

export function patchAt(R: THREE.Vector3[], k: number, x: number, y: number, z: number, out: number[]) {
  const s = k & 1, o = sx(s), kind = k >> 1;
  const T = R[thigh(s)], K = R[shin(s)], U = R[upper(s)], E = R[fore(s)], C = R[CHEST], Nk = R[NECK];
  let u = 0, v = 0;
  switch (kind) {
    case 0: u = Math.atan2((x - K.x) * o, z - K.z) / 4.6; v = (y - K.y) / 0.42; break;
    case 1: u = Math.atan2((x - E.x) * o, E.z - z) / 5.2; v = (y - (E.y - 0.03)) / 0.4; break;
    case 2: u = ((x - T.x) * o + 0.6 * (z - T.z)) / 0.36; v = (y - (T.y - 0.07)) / 0.4; break;
    case 3: u = (z - U.z) / 0.3; v = (y - (U.y - 0.1)) / 0.3; break;
    case 4: u = (x * o - 0.1 + 0.5 * (z - C.z)) / 0.36; v = (y - (C.y + Nk.y) / 2) / 0.4; break;
    default: u = ((x - T.x) * o + 0.6 * (z - T.z)) / 0.32; v = (y - (T.y - 0.1)) / 0.34;
  }
  out[0] = 0.5 + u; out[1] = 0.5 + v;
  return out;
}

function sideOf(R: THREE.Vector3[], s: number) {
  return { s, o: sx(s), T: R[thigh(s)], K: R[shin(s)], F: R[foot(s)], U: R[upper(s)], E: R[fore(s)], W: R[hand(s)],
    upper: upper(s), fore: fore(s), hand: hand(s), fing: fing(s), thigh: thigh(s), shin: shin(s), foot: foot(s), toe: toe(s) };
}

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
const floats = (a: Attr) => (!(a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute && !a.normalized && a.array instanceof Float32Array ? a.array : null);

type Surface = Pick<Part, 'g' | 'P' | 'B' | 'W' | 'n'>;
export interface Laid { out: Float32Array; count: number }
const ahead = new WeakMap<THREE.BufferGeometry, Laid>();
export let laying = false;
export function layAhead(on: boolean) { laying = on; }
export function layAway(g: THREE.BufferGeometry, rig: Rig): Laid | undefined {
  if (g.userData.surf !== 'body') return undefined;
  const A = g.attributes, n = A.position.count, out = new Float32Array(n * 4);
  try {
    const count = lay({ g, P: A.position.array as Float32Array, B: A.aBones.array as Float32Array, W: A.aWeights.array as Float32Array, n }, rig, out);
    return { out, count };
  } catch { return undefined; }
}
export function keepLaid(g: THREE.BufferGeometry, l: Laid | undefined) { if (l) ahead.set(g, l); }

export function layFolds(p: Part, rig: Rig): number {
  const S = p.g.attributes.aSurf, N = p.g.attributes.normal, body = p.kind === 'body' && p.g.userData.surf === 'body' && !!S && !!N;
  const made = body ? ahead.get(p.g) : undefined;
  if (made) ahead.delete(p.g);
  const out = made?.out ?? new Float32Array(p.n * 4);
  p.g.setAttribute(ATTR, new THREE.BufferAttribute(out, 4));
  if (!body) return 0;
  return made ? made.count : lay(p, rig, out);
}

function lay(p: Surface, rig: Rig, out: Float32Array): number {
  const S = p.g.attributes.aSurf, N = p.g.attributes.normal;
  const R = rig.rest, share = new Float32Array(24), uv = [0, 0];
  const chest = R[CHEST], neck = R[NECK], sides = [sideOf(R, 0), sideOf(R, 1)];
  const { P, B, W: Wt } = p, Nf = floats(N), Sf = floats(S), ns = N.itemSize, ss = S.itemSize;
  const c0 = clav(0), c1 = clav(1), mid = (chest.y + neck.y) / 2 + 0.02;
  const fr = Math.fround;
  let count = 0;
  for (let i = 0; i < p.n; i++) {
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], c = i * 4;
    if (Wt[c] > 0) share[B[c]] += Wt[c];
    if (Wt[c + 1] > 0) share[B[c + 1]] += Wt[c + 1];
    if (Wt[c + 2] > 0) share[B[c + 2]] += Wt[c + 2];
    if (Wt[c + 3] > 0) share[B[c + 3]] += Wt[c + 3];
    const d = x < 0 ? sides[0] : sides[1], { s, o, T, K, F, U, E, W } = d;
    const up = share[d.upper];
    const torso = share[HIPS] + share[SPINE] + share[CHEST] + share[c0] + share[c1];
    const arm = up + share[d.fore], leg = share[d.thigh] + share[d.shin];
    const ends = share[HEAD] + share[JAW] + share[d.hand] + share[d.fing] + share[d.foot] + share[d.toe];
    share[B[c]] = 0; share[B[c + 1]] = 0; share[B[c + 2]] = 0; share[B[c + 3]] = 0;
    const nx = Nf ? Nf[i * ns] : N.getX(i), ny = Nf ? Nf[i * ns + 1] : N.getY(i), nz = Nf ? Nf[i * ns + 2] : N.getZ(i);
    const lx = (x - T.x) * o, lz = z - T.z, az = z - U.z, tx = x * o, tz = z - chest.z;

    let best = -1, most = 0, next = 0, v: number;
    if (leg > 0.3 && nz > -0.85 && lz > -0.09 && y > F.y + 0.1) {
      const ka = (y - K.y) / (T.y - K.y);
      v = fr(bell(ka, ka > 0 ? 0.55 : 0.6) * sm(nz, -0.85, -0.1) * sm(lz, -0.09, -0.02) * sm(leg, 0.3, 0.7) * sm(y, F.y + 0.1, F.y + 0.2));
      if (v > most) { next = most; most = v; best = KNEE + s; } else if (v > next) next = v;
    }
    if (arm > 0.3 && -nz > -1.0 && -az > -0.1 && y > W.y + 0.04) {
      const ea = (y - E.y) / (U.y - E.y);
      v = fr(bell(ea + 0.05, ea > 0 ? 0.6 : 0.8) * sm(-nz, -1.0, -0.3) * sm(-az, -0.1, -0.04) * sm(arm, 0.3, 0.7) * sm(y, W.y + 0.04, W.y + 0.1));
      if (v > most) { next = most; most = v; best = ELBOW + s; } else if (v > next) next = v;
    }
    const hip = leg > 0.15 && Math.abs(x) > 0;
    if (hip && -nz > -0.8 && -lz > -0.08) {
      const dy = y - (T.y - 0.07 + lx * 0.35);
      v = fr(bell(dy, 0.18) * sm(-nz, -0.8, 0.0) * sm(-lz, -0.08, -0.01) * bell(lx + 0.01, 0.16) * sm(leg, 0.15, 0.6) * sm(Math.abs(x), 0.0, 0.05));
      if (v > most) { next = most; most = v; best = HIP + s; } else if (v > next) next = v;
    }
    if (torso + up > 0.4) {
      const near = bell(tx - (U.x * o - 0.03), 0.07) * bell(y - (U.y - 0.1), 0.1) * bell(z - U.z, 0.11);
      const side = arm > torso ? sm(-nx * o, -0.3, 0.5) : sm(nx * o, -0.1, 0.6);
      v = fr(0.7 * near * (0.25 + 0.75 * side) * sm(torso + up, 0.4, 0.8));
      if (v > most) { next = most; most = v; best = PIT + s; } else if (v > next) next = v;
    }
    if (torso + up * 0.5 > 0.4) {
      const back = nz > -0.1 && tz > -0.02 ? sm(nz, -0.1, 0.5) * sm(tz, -0.02, 0.05) : 0;
      const top = ny > 0.3 && tx > 0.05 && y > U.y - 0.06 ? sm(ny, 0.3, 0.8) * sm(tx, 0.05, 0.1) * sm(y, U.y - 0.06, U.y) : 0;
      const face = Math.max(back, top * 0.7);
      if (face > 0) {
        const area = y < neck.y + 0.01 ? bell(tx - 0.1, 0.11) * bell(y - mid, 0.15) * sm(y, neck.y + 0.01, neck.y - 0.05) : 0;
        const low = back > 0 ? bell(tx - 0.09, 0.1) * bell(y - (chest.y - 0.06), 0.1) * 0.7 : 0;
        v = fr(Math.max(area * face, low * back) * sm(torso + up * 0.5, 0.4, 0.8));
        if (v > most) { next = most; most = v; best = BACK + s; } else if (v > next) next = v;
      }
    }
    if (hip && nz > -0.3 && lz > -0.03) {
      v = fr(bell(y - (T.y - 0.1), 0.12) * sm(nz, -0.3, 0.4) * sm(lz, -0.03, 0.03) * bell(lx, 0.14) * sm(leg, 0.15, 0.6) * sm(Math.abs(x), 0.0, 0.05));
      if (v > most) { next = most; most = v; best = SEAT + s; } else if (v > next) next = v;
    }
    const meet = most > 0 ? sm((most - next) / most, 0.0, 0.35) : 0;
    if (best < 0 || most < 0.01) {
      best = leg > torso && leg > arm ? (y > (T.y + K.y) / 2 ? (lz > 0 ? SEAT : HIP) : KNEE) + s : arm > torso ? (y > (U.y + E.y) / 2 ? PIT : ELBOW) + s : (y < T.y + 0.08 ? HIP : BACK) + s;
      most = 0;
    }
    patchAt(R, best, x, y, z, uv);
    const m = ends > 0.5 || most === 0 ? 0 : Math.min(1, most * 1.8) * clothOf(Sf ? Sf[i * ss] : S.getX(i)) * GAIN[best >> 1] * meet;
    out[c] = uv[0]; out[c + 1] = uv[1]; out[c + 2] = best; out[c + 3] = m > 0.02 ? m : 0;
    if (m > 0.02) count++;
  }
  smooth(p, out, R);
  return count;
}

function weld(P: Float32Array, n: number) {
  const at = new Int32Array(n), q = new Int32Array(n * 3);
  let size = 16; while (size < n * 2) size *= 2;
  const table = new Int32Array(size).fill(-1), mask = size - 1;
  for (let i = 0; i < n; i++) {
    const k = i * 3, x = Math.round(P[k] * 1e4) | 0, y = Math.round(P[k + 1] * 1e4) | 0, z = Math.round(P[k + 2] * 1e4) | 0;
    q[k] = x; q[k + 1] = y; q[k + 2] = z;
    let h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791);
    h = (h ^ (h >>> 15)) & mask;
    for (;;) {
      const j = table[h];
      if (j < 0) { table[h] = i; at[i] = i; break; }
      const l = j * 3;
      if (q[l] === x && q[l + 1] === y && q[l + 2] === z) { at[i] = j; break; }
      h = (h + 1) & mask;
    }
  }
  return at;
}

function smooth(p: Surface, out: Float32Array, R: THREE.Vector3[]) {
  const I = p.g.index?.array;
  if (!I) return;
  const n = p.n, P = p.P, at = weld(P, n), uv = [0, 0];
  const m = new Float32Array(n), reg = new Uint8Array(n), best = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const j = at[i];
    if (j === i) { m[i] = out[i * 4 + 3]; reg[i] = out[i * 4 + 2]; }
    else m[j] = out[i * 4 + 2] === reg[j] ? Math.min(m[j], out[i * 4 + 3]) : 0;
  }
  const J = new Int32Array(I.length), sum = new Float32Array(n), cnt = new Uint32Array(n);
  let T = 0;
  for (let t = 0; t + 2 < I.length; t += 3) {
    const i0 = at[I[t]], i1 = at[I[t + 1]], i2 = at[I[t + 2]], m0 = m[i0], m1 = m[i1], m2 = m[i2];
    if (m0 === 0 && m1 === 0 && m2 === 0) continue;
    J[T++] = i0; J[T++] = i1; J[T++] = i2;
    if (m0 === 0 && m1 > best[i0]) { best[i0] = m1; reg[i0] = reg[i1]; }
    if (m1 === 0 && m0 > best[i1]) { best[i1] = m0; reg[i1] = reg[i0]; }
    if (m1 === 0 && m2 > best[i1]) { best[i1] = m2; reg[i1] = reg[i2]; }
    if (m2 === 0 && m1 > best[i2]) { best[i2] = m1; reg[i2] = reg[i1]; }
    if (m2 === 0 && m0 > best[i2]) { best[i2] = m0; reg[i2] = reg[i0]; }
    if (m0 === 0 && m2 > best[i0]) { best[i0] = m2; reg[i0] = reg[i2]; }
    cnt[i0] += 2; cnt[i1] += 2; cnt[i2] += 2;
  }
  for (let pass = 0; pass < 2; pass++) {
    if (pass) sum.fill(0);
    for (let t = 0; t < T; t += 3) {
      const i0 = J[t], i1 = J[t + 1], i2 = J[t + 2], m0 = m[i0], m1 = m[i1], m2 = m[i2], r0 = reg[i0], r1 = reg[i1], r2 = reg[i2];
      if (r0 === r1) { sum[i0] += m1; sum[i1] += m0; }
      if (r1 === r2) { sum[i1] += m2; sum[i2] += m1; }
      if (r2 === r0) { sum[i2] += m0; sum[i0] += m2; }
    }
    for (let i = 0; i < n; i++) if (cnt[i] && m[i] > 0) m[i] = 0.65 * m[i] + 0.35 * (sum[i] / cnt[i]);
  }
  for (let i = 0; i < n; i++) {
    const j = at[i];
    if (out[i * 4 + 3] > 0) out[i * 4 + 3] = m[j];
    else if (best[j] > 0 && out[i * 4 + 2] !== reg[j]) {
      patchAt(R, reg[j], P[i * 3], P[i * 3 + 1], P[i * 3 + 2], uv);
      out[i * 4] = uv[0]; out[i * 4 + 1] = uv[1]; out[i * 4 + 2] = reg[j];
    }
  }
}
