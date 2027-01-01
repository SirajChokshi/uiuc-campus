

import type { Polygon, XZ } from '../../../core/data.ts';
import { SURF } from '../mesh.ts';

const CELL = 1, STOREY = 1.6;
const MOST_COLUMNS = 360, MOST_CELLS = 2800;
const INSET = 0.4, UNDER = 0.4;
const SINK = 1;
const PROUD = 1;
const ENCLOSED = 0.4;


const U = 1, V = 2, U_AFTER = 16, U_BEFORE = 32, V_AFTER = 64, V_BEFORE = 128;
const OUT = 0, IN = 1, AIR = 2, CORE = 3;

export interface CoreMass { poly: Polygon; y0: number; y1: number; foot: number; grounded: boolean }
export interface CoreSeal { a: XZ; b: XZ; y0: number; y1: number }
export interface CoreVoid { bottom?: number; top: number; rings: readonly (readonly XZ[])[] }
export interface Core { pos: Float32Array; idx: Uint32Array }

const SKIP = new Uint8Array(256);
for (const s of [SURF.foliage, SURF.lamp]) SKIP[s] = 1;

let cell = new Uint8Array(0), wall = new Uint8Array(0), roof = new Float32Array(0), top = new Int32Array(0), ground = new Uint8Array(0), lid = new Float32Array(0);
let P = new Float32Array(3 * 1024), I = new Uint32Array(6 * 256);
let np = 0, ni = 0;
let nu = 0, nv = 0, nk = 0, ih = 1, ca = 1, sa = 0, ox = 0, oz = 0, gu = 0, gv = 0, h = 1, y0 = 0;
let low = 0, d0 = 1, d1 = 1, i0d = 1, i1d = 1, knee = 0;
const lay = (y: number) => { const z = y - y0; return z <= knee ? z * i0d : low + (z - knee) * i1d; };
const height = (k: number) => y0 + (k <= low ? k * d0 : knee + (k - low) * d1);

function sweep(start: number, step: number, n: number, bit: number, proud: number) {
  let air = true, since = 1e9;
  const back = step > 0 ? 0 : -step, G = cell, Wl = wall;
  for (let i = 0, q = start; i < n; i++, q += step) {
    if (i && Wl[q + back] & bit) { air = false; since = 0; }
    if (G[q] === OUT) { if (++since > proud) air = true; } else if (air) G[q] = AIR;
  }
}

const toU = (x: number, z: number) => ((x - ox) * ca + (z - oz) * sa - gu) * ih;
const toV = (x: number, z: number) => ((z - oz) * ca - (x - ox) * sa - gv) * ih;
let E = new Float64Array(1024);
const xs = new Float64Array(256);

function fillRings(rings: readonly (readonly XZ[])[], k0: number, k1: number, grounded: boolean, y1: number, open: boolean) {
  let n = 0, lo = Infinity, hi = -Infinity;
  for (const r of rings) {
    if (E.length < n + r.length * 4) { const G = new Float64Array((n + r.length * 4) * 2); G.set(E); E = G; }
    for (let i = 0, p = r.length - 1; i < r.length; p = i++) {
      const a = toV(r[p][0], r[p][1]), b = toV(r[i][0], r[i][1]);
      if (a < lo) lo = a; if (a > hi) hi = a;
      if (a === b) continue;
      E[n] = toU(r[p][0], r[p][1]); E[n + 1] = a; E[n + 2] = toU(r[i][0], r[i][1]); E[n + 3] = b; n += 4;
    }
  }
  const N = nu * nv, j1 = Math.min(nv - 1, Math.floor(hi));
  for (let j = Math.max(0, Math.floor(lo)); j <= j1; j++) {
    const v = j + 0.5;
    let c = 0;
    for (let e = 0; e < n && c < 256; e += 4) {
      const a = E[e + 1], b = E[e + 3];
      if ((a > v) === (b > v)) continue;
      const x = E[e] + ((v - a) / (b - a)) * (E[e + 2] - E[e]);
      let m = c++;
      while (m > 0 && xs[m - 1] > x) { xs[m] = xs[m - 1]; m--; }
      xs[m] = x;
    }
    for (let m = 0; m + 1 < c; m += 2) {
      const a = Math.max(0, open ? Math.floor(xs[m]) : Math.ceil(xs[m] - 0.5)), b = Math.min(nu, Math.ceil(open ? xs[m + 1] : xs[m + 1] - 0.5));
      if (b <= a) continue;
      const r0 = j * nu + a, r1 = j * nu + b;
      if (open) { for (let k = k0; k < k1; k++) for (let q = k * N + r0; q < k * N + r1; q++) if (cell[q] === IN) cell[q] = AIR; continue; }
      for (let k = k0; k < k1; k++) for (let q = k * N + r0; q < k * N + r1; q++) cell[q] = IN;
      for (let q = r0; q < r1; q++) { if (grounded) ground[q] = 1; if (y1 > lid[q]) lid[q] = y1; }
    }
  }
}

const sample = (y: number) => Math.ceil(lay(y) * 2 - 0.5);

function stamp(k0: number, k1: number, au: number, av: number, bu: number, bv: number) {
  const W = nu, H = nv, N = W * H, G = wall, a = k0 >> 1, b = k1 >> 1, first = k0 & 1 ? 252 : 255, last = k1 & 1 ? 255 : 243, g = INSET * ih;
  if (av !== bv) {
    let j = Math.ceil((av < bv ? av : bv) - 0.5); const j1 = Math.min(H - 1, Math.ceil((av < bv ? bv : av) - 0.5) - 1);
    for (j = j < 0 ? 0 : j; j <= j1; j++) {
      const x = au + ((j + 0.5 - av) / (bv - av)) * (bu - au), i = Math.ceil(x - 0.5), bits = 5 | (x > i - g ? U_AFTER : 0) | (x < i + g ? U_BEFORE : 0);
      if (i > 0 && i < W) for (let k = a, o = a * N + j * W + i; k <= b; k++, o += N) G[o] |= bits & (k === a ? first : 255) & (k === b ? last : 255);
    }
  }
  if (au !== bu) {
    let i = Math.ceil((au < bu ? au : bu) - 0.5); const i1 = Math.min(W - 1, Math.ceil((au < bu ? bu : au) - 0.5) - 1);
    for (i = i < 0 ? 0 : i; i <= i1; i++) {
      const x = av + ((i + 0.5 - au) / (bu - au)) * (bv - av), j = Math.ceil(x - 0.5), bits = 10 | (x > j - g ? V_AFTER : 0) | (x < j + g ? V_BEFORE : 0);
      if (j > 0 && j < H) for (let k = a, o = a * N + j * W + i; k <= b; k++, o += N) G[o] |= bits & (k === a ? first : 255) & (k === b ? last : 255);
    }
  }
}

function lidOver(au: number, av: number, ay: number, bu: number, bv: number, by: number, cu: number, cv: number, cy: number) {
  const pu = bu - au, pv = bv - av, qu = cu - au, qv = cv - av, det = pu * qv - pv * qu;
  if (det > -0.05 && det < 0.05) return;
  let ja = Math.ceil(Math.min(av, bv, cv) - 0.5), jb = Math.floor(Math.max(av, bv, cv) - 0.5);
  if (jb < ja) return;
  let ia = Math.ceil(Math.min(au, bu, cu) - 0.5), ib = Math.floor(Math.max(au, bu, cu) - 0.5);
  if (ib < ia) return;
  const W = nu, R = roof, inv = 1 / det;
  if (ja < 0) ja = 0; if (jb >= nv) jb = nv - 1; if (ia < 0) ia = 0; if (ib >= W) ib = W - 1;
  for (let j = ja; j <= jb; j++) {
    const dv = j + 0.5 - av;
    for (let i = ia; i <= ib; i++) {
      const du = i + 0.5 - au, s = (du * qv - dv * qu) * inv;
      if (s < -1e-3) continue;
      const r = (pu * dv - pv * du) * inv;
      if (r < -1e-3 || s + r > 1.001) continue;
      const y = ay + s * (by - ay) + r * (cy - ay), o = j * W + i;
      if (y > R[o]) R[o] = y;
    }
  }
}

function slice(k0: number, k1: number, au: number, av: number, ay: number, bu: number, bv: number, by: number, cu: number, cv: number, cy: number) {
  for (let k = k0; k <= k1; k++) {
    const y = height(k * 0.5 + 0.25), A1 = ay > y, B1 = by > y, C1 = cy > y;
    let su = 0, sv = 0, eu = 0, ev = 0, n = 0;
    if (A1 !== B1) { const s = (y - ay) / (by - ay); su = au + s * (bu - au); sv = av + s * (bv - av); n = 1; }
    if (A1 !== C1) { const s = (y - ay) / (cy - ay); if (n) { eu = au + s * (cu - au); ev = av + s * (cv - av); } else { su = au + s * (cu - au); sv = av + s * (cv - av); } n++; }
    if (B1 !== C1) { const s = (y - by) / (cy - by); eu = bu + s * (cu - bu); ev = bv + s * (cv - bv); n++; }
    if (n === 2) stamp(k, k, su, sv, eu, ev);
  }
}

function scan(f: Float32Array, c: Uint8Array, idx: Uint32Array, i0: number, i1: number, stop: number) {
  const L = nk * 2, X = ox, Z = oz, mu = ca * ih, mv = sa * ih, ou = -gu * ih, ov = -gv * ih, floor = y0 + 1, small = h * h * 0.25;
  let t = i0;
  for (; t < stop && t + 2 < i1; t += 3) {
    const ia = idx[t], A = ia * 10, ny = f[A + 4];
    if (ny < -0.8) continue;
    const ic = idx[t + 2], C = ic * 10, ay = f[A + 1], cy = f[C + 1];
    const quad = t + 5 < i1 && idx[t + 3] === ia && idx[t + 4] === ic;
    if (quad && ny > -0.02 && ny < 0.02 && ay !== cy) {
      const px = f[A] - X, pz = f[A + 2] - Z, qx = f[C] - X, qz = f[C + 2] - Z, ex = qx - px, ez = qz - pz;
      const by = f[idx[t + 1] * 10 + 1];
      if ((by === ay || by === cy) && ex * ex + ez * ez > 1e-4) {
        t += 3;
        let k0 = sample(ay < cy ? ay : cy), k1 = sample(ay < cy ? cy : ay) - 1;
        if (k0 < 0) k0 = 0; if (k1 >= L) k1 = L - 1;
        if (k1 < k0 || SKIP[c[ia * 4 + 3]]) continue;
        stamp(k0, k1, px * mu + pz * mv + ou, pz * mu - px * mv + ov, qx * mu + qz * mv + ou, qz * mu - qx * mv + ov);
        continue;
      }
    }
    if (ny >= 0.8) {
      const ex = f[C] - f[A], ez = f[C + 2] - f[A + 2];
      if ((ay < floor && cy < floor) || (quad && ex * ex + ez * ez < small)) { if (quad) t += 3; continue; }
    }
    const B = idx[t + 1] * 10, D = quad ? idx[t + 5] * 10 : C;
    if (quad) t += 3;
    const by = f[B + 1], ey = f[D + 1];
    let lo = ay, hi = ay;
    if (cy < lo) lo = cy; else hi = cy;
    if (by < lo) lo = by; else if (by > hi) hi = by;
    if (ey < lo) lo = ey; else if (ey > hi) hi = ey;
    const up = ny > 0.3 && hi > floor;
    let k0 = 0, k1 = -1;
    if (ny < 0.8) {
      k0 = sample(lo); k1 = sample(hi) - 1;
      if (k0 < 0) k0 = 0; if (k1 >= L) k1 = L - 1;
    }
    if ((k1 < k0 && !up) || SKIP[c[ia * 4 + 3]]) continue;
    const ax = f[A] - X, az = f[A + 2] - Z, bx = f[B] - X, bz = f[B + 2] - Z, cx = f[C] - X, cz = f[C + 2] - Z, dx = f[D] - X, dz = f[D + 2] - Z;
    const au = ax * mu + az * mv + ou, av = az * mu - ax * mv + ov;
    const bu = bx * mu + bz * mv + ou, bv = bz * mu - bx * mv + ov;
    const cu = cx * mu + cz * mv + ou, cv = cz * mu - cx * mv + ov;
    const du = dx * mu + dz * mv + ou, dv = dz * mu - dx * mv + ov;
    if (up) {
      const su = bu - au, sv = bv - av;
      if (quad && hi - lo < 0.01 && ((su < 0.01 && su > -0.01) || (sv < 0.01 && sv > -0.01)) && Math.abs(au + cu - bu - du) < 0.01 && Math.abs(av + cv - bv - dv) < 0.01) {
        const W = nu, R = roof, ja = Math.max(0, Math.ceil(Math.min(av, cv) - 0.5)), jb = Math.min(nv - 1, Math.floor(Math.max(av, cv) - 0.5));
        const l0 = Math.max(0, Math.ceil(Math.min(au, cu) - 0.5)), l1 = Math.min(W - 1, Math.floor(Math.max(au, cu) - 0.5));
        for (let j = ja; j <= jb; j++) for (let o = j * W + l0, e = j * W + l1; o <= e; o++) if (ay > R[o]) R[o] = ay;
      } else { lidOver(au, av, ay, bu, bv, by, cu, cv, cy); if (quad) lidOver(au, av, ay, cu, cv, cy, du, dv, ey); }
    }
    if (k1 < k0) continue;
    slice(k0, k1, au, av, ay, bu, bv, by, cu, cv, cy);
    if (quad) slice(k0, k1, au, av, ay, cu, cv, cy, du, dv, ey);
  }
  return t;
}

export function shadowCore(masses: readonly CoreMass[], seals: readonly CoreSeal[], f: Float32Array, c: Uint8Array, idx: Uint32Array, i0: number, i1: number, voids: readonly CoreVoid[] = []): Core | null {
  return coreSteps(masses, seals, f, c, idx, i0, i1, voids, Infinity).next().value as Core | null;
}

const BATCH = 3000;

export function* coreSteps(masses: readonly CoreMass[], seals: readonly CoreSeal[], f: Float32Array, c: Uint8Array, idx: Uint32Array, i0: number, i1: number, voids: readonly CoreVoid[], ms: number): Generator<void, Core | null> {
  let since = ms < Infinity ? performance.now() : 0;
  if (!masses.length || i1 <= i0) return null;
  let best = 0;
  for (const q of masses) {
    const r = q.poly[0];
    for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.sqrt(dx * dx + dz * dz);
      if (l > best) { best = l; ca = dx / l; sa = dz / l; ox = a[0]; oz = a[1]; }
    }
  }
  if (best < 2) return null;
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  let y1 = -Infinity;
  y0 = Infinity;
  for (const q of masses) {
    for (const [x, z] of q.poly[0]) {
      const u = (x - ox) * ca + (z - oz) * sa, v = (z - oz) * ca - (x - ox) * sa;
      if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v;
    }
    y0 = Math.min(y0, q.grounded ? Math.min(q.y0, q.foot) : q.y0); y1 = Math.max(y1, q.y1);
  }
  y1 -= UNDER;
  if (!(y1 - y0 > 1)) return null;
  h = Math.max(CELL, Math.sqrt(((u1 - u0) * (v1 - v0)) / MOST_COLUMNS)); ih = 1 / h;
  const H = y1 - y0, most = Math.max(5, Math.min(10, Math.floor((MOST_CELLS * h * h) / ((u1 - u0) * (v1 - v0)))));
  const want = Math.max(1, Math.round(H / STOREY));
  if (want <= most) { nk = low = want; d0 = d1 = H / nk; }
  else { nk = most; low = 3; d0 = STOREY; d1 = (H - low * d0) / (nk - low); }
  knee = low * d0; i0d = 1 / d0; i1d = 1 / d1;
  const proud = Math.ceil(PROUD / h), pad = proud + 1;
  gu = u0 - h * (pad + 0.013); gv = v0 - h * (pad + 0.017);
  nu = Math.ceil((u1 - gu) / h) + pad; nv = Math.ceil((v1 - gv) / h) + pad;
  const N = nu * nv, T = N * nk;
  if (cell.length < T) { cell = new Uint8Array(T * 1.5); wall = new Uint8Array(T * 1.5); } else { cell.fill(0, 0, T); wall.fill(0, 0, T); }
  if (roof.length < N) { roof = new Float32Array(N * 1.5); top = new Int32Array(N * 1.5); ground = new Uint8Array(N * 1.5); lid = new Float32Array(N * 1.5); }
  roof.fill(-1e9, 0, N); lid.fill(-1e9, 0, N); ground.fill(0, 0, N);
  for (const q of masses) {
    const k0 = q.grounded ? 0 : Math.max(0, Math.ceil(lay(q.y0) - 0.5)), k1 = Math.min(nk, Math.ceil(lay(q.y1) - 0.5));
    if (k1 <= k0) continue;
    fillRings(q.poly, k0, k1, q.grounded, q.y1, false);
  }

  if (ms === Infinity) scan(f, c, idx, i0, i1, i1);
  else for (let t = i0; t < i1;) {
    t = scan(f, c, idx, t, i1, t + BATCH);
    if (performance.now() - since > ms) { yield; since = performance.now(); }
  }
  for (const s of seals) {
    const k0 = Math.max(0, sample(s.y0)), k1 = Math.min(nk * 2 - 1, sample(s.y1) - 1);
    if (k1 >= k0) stamp(k0, k1, toU(s.a[0], s.a[1]), toV(s.a[0], s.a[1]), toU(s.b[0], s.b[1]), toV(s.b[0], s.b[1]));
  }

  for (let q = 0; q < T; q++) { const w = wall[q]; if (w) wall[q] = (w & (w >> 2) & 3) | (w & 240); }
  for (let k = 0; k < nk; k++) {
    const o = k * N;
    for (let j = pad; j < nv - pad; j++) { sweep(o + j * nu, 1, nu, U, proud); sweep(o + j * nu + nu - 1, -1, nu, U, proud); }
    for (let i = pad; i < nu - pad; i++) { sweep(o + i, nu, nv, V, proud); sweep(o + (nv - 1) * nu + i, -nu, nv, V, proud); }
  }
  for (const hole of voids) {
    const k0 = Math.max(0, Math.floor(lay(hole.bottom ?? -1e9))), k1 = Math.min(nk, Math.ceil(lay(hole.top)));
    if (k1 <= k0) continue;
    for (const ring of hole.rings) fillRings([ring], k0, k1, false, 0, true);
  }
  for (let q = 0; q < N; q++) top[q] = roof[q] < -1e8 ? 0 : Math.max(0, Math.min(nk, Math.floor(lay(Math.min(roof[q] - UNDER, lid[q])) + 1e-3)));
  for (let k = 0; k < nk; k++) {
    const o = k * N;
    let all = 0, shut = 0;
    for (let q = o; q < o + N; q++) { const s = cell[q]; if (s !== OUT) { all++; if (s === IN) shut++; } }
    if (shut < all * ENCLOSED) for (let q = o; q < o + N; q++) if (cell[q] === IN) cell[q] = AIR;
  }
  const step = 1;
  for (let q = 0; q < N; q++) for (let k = top[q] + step; k < nk; k++) if (cell[k * N + q] === IN) cell[k * N + q] = AIR;

  let any = false;
  const G = cell, Wl = wall;
  for (let k = 0; k < nk; k++) {
    const o = k * N;
    for (let j = 1; j < nv - 1; j++) for (let i = 1; i < nu - 1; i++) {
      const p = j * nu + i, q = o + p;
      if (G[q] !== IN || k >= top[p]) continue;
      if (k ? G[q - N] === OUT : !ground[p]) continue;
      if ((G[q - 1] & G[q + 1] & G[q - nu] & G[q + nu] & G[q - nu - 1] & G[q - nu + 1] & G[q + nu - 1] & G[q + nu + 1] & 1) === 1) { G[q] = CORE; any = true; continue; }
      let w;
      if (!(G[q - 1] & 1) && ((w = Wl[q]) & (U | U_AFTER)) !== U) continue;
      if (!(G[q + 1] & 1) && ((w = Wl[q + 1]) & (U | U_BEFORE)) !== U) continue;
      if (!(G[q - nu] & 1) && ((w = Wl[q]) & (V | V_AFTER)) !== V) continue;
      if (!(G[q + nu] & 1) && ((w = Wl[q + nu]) & (V | V_BEFORE)) !== V) continue;
      if ((!(G[q - nu - 1] & 1) && G[q - 1] & 1 && G[q - nu] & 1) || (!(G[q - nu + 1] & 1) && G[q + 1] & 1 && G[q - nu] & 1)
        || (!(G[q + nu - 1] & 1) && G[q - 1] & 1 && G[q + nu] & 1) || (!(G[q + nu + 1] & 1) && G[q + 1] & 1 && G[q + nu] & 1)) continue;
      G[q] = CORE; any = true;
    }
  }
  if (any && ms < Infinity && performance.now() - since > ms) yield;
  return any ? mesh() : null;
}

let mask = new Int8Array(0), used = new Uint8Array(0);

function corner(i: number, k: number, j: number) {
  const u = gu + i * h, v = gv + j * h;
  P[np] = ox + u * ca - v * sa; P[np + 1] = k === 0 ? y0 - SINK : height(k); P[np + 2] = oz + u * sa + v * ca;
  np += 3;
}

function emit(d: number, s: number, na: number, nb: number) {
  const M = mask;
  for (let j = 0; j < nb; j++) for (let i = 0; i < na;) {
    const m = M[j * na + i];
    if (!m) { i++; continue; }
    let w = 1, t = 1;
    while (i + w < na && M[j * na + i + w] === m) w++;
    grow: for (; j + t < nb; t++) for (let x = 0; x < w; x++) if (M[(j + t) * na + i + x] !== m) break grow;
    for (let y = 0; y < t; y++) for (let x = 0; x < w; x++) M[(j + y) * na + i + x] = 0;
    if (np + 12 > P.length) { const Q = new Float32Array(P.length * 2); Q.set(P); P = Q; }
    if (ni + 6 > I.length) { const J = new Uint32Array(I.length * 2); J.set(I); I = J; }
    const n = np / 3, i1 = i + w, j1 = j + t;
    if (d === 0) { corner(s, i, j); corner(s, i1, j); corner(s, i1, j1); corner(s, i, j1); }
    else if (d === 1) { corner(j, s, i); corner(j, s, i1); corner(j1, s, i1); corner(j1, s, i); }
    else { corner(i, j, s); corner(i1, j, s); corner(i1, j1, s); corner(i, j1, s); }
    const b = m < 0 ? n + 1 : n + 3, e = m < 0 ? n + 3 : n + 1;
    I[ni] = n; I[ni + 1] = b; I[ni + 2] = n + 2; I[ni + 3] = n; I[ni + 4] = n + 2; I[ni + 5] = e;
    ni += 6;
    i += w;
  }
}

function mesh(): Core {
  np = ni = 0;
  const W = nu, H = nv, L = nk, N = W * H, G = cell;
  const most = Math.max(N, W * L, H * L);
  if (mask.length < most) mask = new Int8Array(most * 2);
  const M = mask;
  if (used.length < W + H + L + 3) used = new Uint8Array((W + H + L + 3) * 2);
  const F = used, fj = W + 1, fk = W + H + 2;
  F.fill(0, 0, fk + L + 1);
  for (let k = 0, q = 0; k < L; k++) for (let j = 0; j < H; j++) for (let i = 0; i < W; i++, q++) {
    if (G[q] !== CORE) continue;
    if (G[q - 1] !== CORE) F[i] = 1;
    if (G[q + 1] !== CORE) F[i + 1] = 1;
    if (G[q - W] !== CORE) F[fj + j] = 1;
    if (G[q + W] !== CORE) F[fj + j + 1] = 1;
    if (k && G[q - N] !== CORE) F[fk + k] = 1;
    if (k === L - 1 || G[q + N] !== CORE) F[fk + k + 1] = 1;
  }
  for (let s = 1; s < W; s++) {
    if (!F[s]) continue;
    let any = 0;
    for (let j = 0, o = 0; j < H; j++) for (let k = 0, q = j * W + s; k < L; k++, q += N, o++) {
      const m = (G[q - 1] === CORE ? 1 : 0) - (G[q] === CORE ? 1 : 0); M[o] = m; any |= m;
    }
    if (any) emit(0, s, L, H);
  }
  for (let s = 1; s <= L; s++) {
    if (!F[fk + s]) continue;
    let any = 0;
    for (let i = 0, o = 0; i < W; i++) for (let j = 0, q = s * N + i; j < H; j++, q += W, o++) {
      const m = (G[q - N] === CORE ? 1 : 0) - (s < L && G[q] === CORE ? 1 : 0); M[o] = m; any |= m;
    }
    if (any) emit(1, s, H, W);
  }
  for (let s = 1; s < H; s++) {
    if (!F[fj + s]) continue;
    let any = 0;
    for (let k = 0, o = 0; k < L; k++) for (let i = 0, q = k * N + s * W; i < W; i++, q++, o++) {
      const m = (G[q - W] === CORE ? 1 : 0) - (G[q] === CORE ? 1 : 0); M[o] = m; any |= m;
    }
    if (any) emit(2, s, W, L);
  }
  return { pos: P.slice(0, np), idx: I.slice(0, ni) };
}
