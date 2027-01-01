
import { L, SLAB } from '../../surfaces.ts';
import { Line, clamp, dist, inRing, lerp, miters, offsetLine, rng, smooth } from '../../util.ts';
import { FINISH, RIM, surface, type BankAt, type Bridge, type Copy, type Creek, type Finish, type Kit, type Profile, type Run, type Segment, type Side, type Sink, type V3, type XZ } from '../kit/index.ts';

type R = () => number;
type P3 = number[];

const STONE = 'rockface';
const STONE_FAR = 'stone', FAR_TINT = 0xe4e0d0;
const STONE_TINTS = [0xf2f0e6, 0xe8e4d6, 0xdcdcd4, 0xf6eedc, 0xd2d0c6, 0xe4e2d2, 0xeeeae0, 0xd8d4c4];
const RAIL = 0x6c7266, BAND = 0x4e544b;
const COPPER = 0x6e8c80;

function quadN(k: Kit, p: P3[], n: P3[], uv: number[][], tint: number, b: number[]) {
  const i0 = k.n;
  for (let i = 0; i < 4; i++) { k.shade(tint, b[i]); k.v(p[i][0], p[i][1], p[i][2], n[i][0], n[i][1], n[i][2], uv[i][0], uv[i][1]); }
  const ux = p[2][0] - p[0][0], uy = p[2][1] - p[0][1], uz = p[2][2] - p[0][2], vx = p[3][0] - p[1][0], vy = p[3][1] - p[1][1], vz = p[3][2] - p[1][2];
  const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
  const d = cx * (n[0][0] + n[2][0]) + cy * (n[0][1] + n[2][1]) + cz * (n[0][2] + n[2][2]);
  if (d >= 0) k.idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3); else k.idx.push(i0, i0 + 2, i0 + 1, i0, i0 + 3, i0 + 2);
}
const nrm = (x: number, y: number, z: number): P3 => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };

function quadB(k: Kit, a: P3, b: P3, c: P3, d: P3, toward: P3, tint: number, br: number[], uv?: number[][]) {
  let n = nrm((c[1] - a[1]) * (d[2] - b[2]) - (c[2] - a[2]) * (d[1] - b[1]), (c[2] - a[2]) * (d[0] - b[0]) - (c[0] - a[0]) * (d[2] - b[2]), (c[0] - a[0]) * (d[1] - b[1]) - (c[1] - a[1]) * (d[0] - b[0]));
  if (n[0] * toward[0] + n[1] * toward[1] + n[2] * toward[2] < 0) n = [-n[0], -n[1], -n[2]];
  const P = [a, b, c, d];
  if (!uv) {
    const t = Math.abs(n[1]) > 0.8 ? [1, 0, 0] : nrm(n[2], 0, -n[0]);
    uv = P.map((q) => (Math.abs(n[1]) > 0.8 ? [q[0], -q[2]] : [q[0] * t[0] + q[2] * t[2], q[1]]));
  }
  quadN(k, P, [n, n, n, n], uv, tint, br);
}


interface StoneLook { tint: number; k: number;   rise?: number;   dim: (y: number) => number }

function block(k: Kit, a: XZ, b: XZ, f: XZ, y0: number, y1: number, depth: number, out: number, r: R, look: StoneLook, cap = false, detail = 1) {
  const L = dist(a, b);
  if (L < 0.05 || y1 - y0 < 0.03) return;
  const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L, h = y1 - y0, first = k.n;
  const P = (s: number, o: number, y: number): P3 => [a[0] + ux * s + f[0] * o, y, a[1] + uz * s + f[1] * o];
  const n = detail ? (L > 1.5 ? 3 : L > 0.7 ? 2 : 1) : 1;
  const lean = (r() - 0.5) * (detail ? 0.07 : 0.015), tilt = (r() - 0.5) * (cap ? 0.015 : 0.035);
  const bev = Math.min(0.025, h * 0.13), chip = detail ? 0.07 : 0.012;
  const S: number[] = [], O: number[] = [], T: number[] = [], B: number[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    let s = t * L, o = out + lean * (t - 0.5);
    if (i === 0) { s += r() * 0.02; o -= 0.01 + r() * chip; } else if (i === n) { s -= r() * 0.02; o -= 0.01 + r() * chip; } else { s += (r() - 0.5) * (L / n) * 0.6; o += (r() - 0.4) * 0.06; }
    S.push(s); O.push(o); T.push(y1 + tilt * (t - 0.5) - (cap ? 0 : r() * Math.min(0.035, h * 0.15))); B.push(y0 + tilt * (t - 0.5) * 0.5 + (cap ? 0 : r() * 0.015));
  }
  const { tint } = look, kk = look.k, dim = look.dim;
  k.u0 = r() * 7; k.v0 = r() * 7;
  const slope = (r() - 0.5) * 0.35;
  for (let i = 0; i < n; i++) {
    const p0 = P(S[i], O[i], 0), p1 = P(S[i + 1], O[i + 1], 0);
    let nx = -(p1[2] - p0[2]), nz = p1[0] - p0[0];
    if (nx * f[0] + nz * f[1] < 0) { nx = -nx; nz = -nz; }
    const fn = nrm(nx, slope * Math.hypot(nx, nz), nz);
    const lo0 = B[i] + bev, lo1 = B[i + 1] + bev, hi0 = T[i] - bev, hi1 = T[i + 1] - bev;
    const b0 = kk * dim(lo0), b1 = kk * dim(hi0);
    quadN(k, [P(S[i], O[i], lo0), P(S[i + 1], O[i + 1], lo1), P(S[i + 1], O[i + 1], hi1), P(S[i], O[i], hi0)], [fn, fn, fn, fn],
      [[S[i], lo0], [S[i + 1], lo1], [S[i + 1], hi1], [S[i], hi0]], tint, [b0 * 0.8, b0 * 0.8, b1, b1]);
    const up = nrm(fn[0], 1, fn[2]), dn = nrm(fn[0], -1, fn[2]);
    quadN(k, [P(S[i], O[i], hi0), P(S[i + 1], O[i + 1], hi1), P(S[i + 1], O[i + 1] - bev, T[i + 1]), P(S[i], O[i] - bev, T[i])], [up, up, up, up],
      [[S[i], hi0], [S[i + 1], hi1], [S[i + 1], hi1 + 0.05], [S[i], hi0 + 0.05]], tint, [b1, b1, b1 * 1.08, b1 * 1.08]);
    if (detail) quadN(k, [P(S[i], O[i] - bev, B[i]), P(S[i + 1], O[i + 1] - bev, B[i + 1]), P(S[i + 1], O[i + 1], lo1), P(S[i], O[i], lo0)], [dn, dn, dn, dn],
      [[S[i], lo0 - 0.05], [S[i + 1], lo1 - 0.05], [S[i + 1], lo1], [S[i], lo0]], tint, [b0 * 0.6, b0 * 0.6, b0 * 0.8, b0 * 0.8]);
    const top = b1 * 1.05, back = cap ? top : top * 0.6;
    quadN(k, [P(S[i], O[i] - bev, T[i]), P(S[i + 1], O[i + 1] - bev, T[i + 1]), P(S[i + 1], -depth, T[i + 1]), P(S[i], -depth, T[i])], [[0, 1, 0], [0, 1, 0], [0, 1, 0], [0, 1, 0]],
      [[S[i], O[i]], [S[i + 1], O[i + 1]], [S[i + 1], -depth], [S[i], -depth]], tint, [top, top, back, back]);
    if (detail && out > 0.05) quadN(k, [P(S[i], O[i] - bev, B[i]), P(S[i + 1], O[i + 1] - bev, B[i + 1]), P(S[i + 1], -depth, B[i + 1]), P(S[i], -depth, B[i])], [[0, -1, 0], [0, -1, 0], [0, -1, 0], [0, -1, 0]],
      [[S[i], O[i]], [S[i + 1], O[i + 1]], [S[i + 1], -depth], [S[i], -depth]], tint, [b0 * 0.5, b0 * 0.5, b0 * 0.4, b0 * 0.4]);
  }
  for (const [i, g] of [[0, -1], [n, 1]]) {
    const e = nrm(ux * g + f[0] * 0.3, 0, uz * g + f[1] * 0.3), bb = kk * dim(B[i]) * 0.75, bt = kk * dim(T[i]) * 0.85;
    quadN(k, [P(S[i], O[i] - bev * 0.5, B[i]), P(S[i], -depth, B[i]), P(S[i], -depth, T[i]), P(S[i], O[i] - bev * 0.5, T[i])], [e, e, e, e],
      [[0, B[i]], [depth, B[i]], [depth, T[i]], [0, T[i]]], tint, cap ? [bb, bb, bt, bt] : [bb, bb * 0.6, bt * 0.6, bt]);
  }
  if (cap) {
    const e = [-f[0], 0, -f[1]], bb = kk * dim(B[0]) * 0.8, bt = kk * dim(T[0]) * 0.95;
    quadN(k, [P(S[0], -depth, B[0]), P(S[n], -depth, B[n]), P(S[n], -depth, T[n]), P(S[0], -depth, T[0])], [e, e, e, e],
      [[S[0], B[0]], [S[n], B[n]], [S[n], T[n]], [S[0], T[0]]], tint, [bb, bb, bt, bt]);
  }
  if (look.rise) for (let i = first * 3; i < k.pos.length; i += 3) k.pos[i + 1] += look.rise * (((k.pos[i] - a[0]) * ux + (k.pos[i + 2] - a[1]) * uz) / L - 0.5);
  k.u0 = k.v0 = 0;
}

interface Post { p: XZ; foot: number; top: number; back?: number }

interface WallSpec {
  posts: Post[];
  side: number;
  water: number;
  seed: number;
  cap?: number;
  free?: number;
  core?: boolean;
  shade?: (x: number, z: number) => number;
  skip?: (x: number, z: number, y: number) => boolean;
  proud?: number;
  open?: boolean;
}

function stoneWall(o: Sink, w: WallSpec) {
  const Q = w.posts;
  if (Q.length < 2) return;
  const line = new Line(Q.map((q) => q.p)), L = line.len;
  if (L < 0.3) return;
  const at = (s: number) => {
    const i = line.seg(s), t = clamp((s - line.s[i]) / (line.s[i + 1] - line.s[i] || 1), 0, 1), a = Q[i], b = Q[i + 1];
    return { foot: lerp(a.foot, b.foot, t), top: lerp(a.top, b.top, t), back: lerp(a.back ?? 0, b.back ?? 0, t) };
  };
  const faceOf = (a: XZ, b: XZ): XZ => { const l = dist(a, b) || 1; return [(-(b[1] - a[1]) / l) * w.side, ((b[0] - a[0]) / l) * w.side]; };
  const cap = w.cap ?? 0.65, free = w.free ?? 0, core = !!w.core;
  const dim = (y: number) => 0.55 + 0.45 * smooth(w.water - 0.05, w.water + 0.75, y);
  const lean = (q: { foot: number; top: number; back: number }, y: number) => -q.back * clamp((y - q.foot) / Math.max(0.1, q.top - q.foot), 0, 1);
  if (core) {
    const k0 = o.mid, inset = o.near ? 0.12 : 0, m = miters(line.p);
    const stride = o.lod ? Math.max(1, Math.floor(Q.length / Math.max(1, Math.ceil(L / 4)))) : 1;
    for (let i = 0; i < Q.length - 1; i += stride) {
      const j = Math.min(Q.length - 1, i + stride), A = Q[i], B = Q[j];
      const F: XZ = [(m[i][0] + m[j][0]) * 0.5 * w.side, (m[i][1] + m[j][1]) * 0.5 * w.side], tw = [F[0], 0, F[1]];
      const P = (n: number, d: number, y: number): P3 => [Q[n].p[0] + m[n][0] * w.side * d, y, Q[n].p[1] + m[n][1] * w.side * d];
      const sh = w.shade ? w.shade(A.p[0], A.p[1]) : 1, drop = o.near ? 0.05 : 0;
      const ca = A.top - drop, cb = B.top - drop, fa = Math.min(A.foot, ca), fb = Math.min(B.foot, cb);
      k0.paint(STONE_FAR, FAR_TINT, 1, 0.4);
      const k = (o.near ? 0.7 : 1.05) * sh, s0 = line.s[i], s1 = line.s[j];
      quadB(k0, P(i, -inset, fa - 0.1), P(j, -inset, fb - 0.1), P(j, -(B.back ?? 0) - inset, cb), P(i, -(A.back ?? 0) - inset, ca), tw, FAR_TINT,
        [k * dim(fa), k * dim(fb), k * dim(cb), k * dim(ca)], [[s0, fa], [s1, fb], [s1, cb], [s0, ca]]);
      const kt = (o.near ? 0.8 : 1.15) * sh, bk = -cap + (o.near ? 0.06 : 0), ba = -(A.back ?? 0), bb = -(B.back ?? 0);
      quadB(k0, P(i, ba - inset, ca), P(j, bb - inset, cb), P(j, bb + bk, cb), P(i, ba + bk, ca), [0, 1, 0], 0xffffff, [kt, kt, kt, kt]);
      const down = Math.max(free, 0.3) + 0.2;
      quadB(k0, P(i, ba + bk, ca), P(j, bb + bk, cb), P(j, bb + bk, cb - down), P(i, ba + bk, ca - down), [-F[0], 0, -F[1]], 0xffffff, [k, k, k * 0.7, k * 0.7], [[s0, ca], [s1, cb], [s1, cb - down], [s0, ca - down]]);
      if (!w.open) for (const [n, g] of [[i, -1], [j, 1]]) {
        if ((g < 0 && n !== 0) || (g > 0 && n !== Q.length - 1)) continue;
        const E = Q[n], e = -(E.back ?? 0);
        quadB(k0, P(n, -inset, E.foot - 0.1), P(n, e + bk, E.foot - 0.1), P(n, e + bk, E.top - drop), P(n, e - inset, E.top - drop), [(B.p[0] - A.p[0]) * g, 0, (B.p[1] - A.p[1]) * g], 0xffffff, [k, k, k, k]);
      }
    }
  }
  if (!o.near) return;
  const r = rng(w.seed);
  let lo = Infinity, hi = -Infinity;
  for (const q of Q) { lo = Math.min(lo, q.foot); hi = Math.max(hi, q.top); }
  const CAP = 0.2, base = w.proud ?? (core ? 0 : 0.03);
  const lay = (y0: number, y1: number, isCap: boolean) => {
    let s = 0, first = true;
    while (s < L - 0.05) {
      let len = isCap ? 0.9 + r() * 0.9 : 0.6 + r() * 1.4;
      if (first) { len *= 0.4 + r() * 0.6; first = false; }
      const t0 = line.at(s), t1 = line.at(Math.min(L, s + len)), turn = Math.abs(t0[2] * t1[3] - t0[3] * t1[2]);
      if (turn > 0.3) len = Math.max(0.55, (len * 0.3) / turn);
      if (L - s - len < 0.4) len = L - s;
      const m = s + len / 2, qa = at(s), qm = at(m), qb = at(s + len);
      const foot = Math.min(qa.foot, qm.foot, qb.foot), topHi = Math.max(qa.top, qb.top), topLo = Math.min(qa.top, qb.top);
      let a0 = y0, a1 = y1;
      const rise = clamp(qb.top - qa.top, -0.3 * len, 0.3 * len), capH = CAP + r() * 0.04;
      if (isCap) { a1 = (qa.top + qb.top) / 2 + 0.05 + (r() - 0.5) * 0.02; a0 = a1 - capH - Math.max(0, topHi - topLo - Math.abs(rise)); }
      else { a1 = Math.min(y1, topHi - CAP + 0.1); a0 = Math.max(y0, foot - 0.15); }
      const A = line.pt(s), B = line.pt(s + len), F = faceOf(A, B), mx = (A[0] + B[0]) / 2, mz = (A[1] + B[1]) / 2;
      s += len;
      if (a1 < foot + 0.04 || a1 - a0 < 0.07 || (isCap && qm.top - foot < 0.1)) continue;
      if (w.skip?.(mx, mz, a1)) continue;
      const k = o.fine(mx, mz);
      k.paint(STONE, 0xffffff, 1, 0.25 + r() * 0.3);
      const wet = a0 < w.water + 0.45;
      const tint = wet ? (r() < 0.5 ? 0xb4b894 : 0xc0bca0) : STONE_TINTS[Math.floor(r() * STONE_TINTS.length)];
      const look: StoneLook = { rise: isCap ? rise : 0, tint, k: (1.0 + r() * 0.32) * (w.shade ? w.shade(mx, mz) : 1), dim };
      const C = line.pt(m), bow = Math.max(0, (C[0] - mx) * F[0] + (C[1] - mz) * F[1]);
      const o0 = lean(qm, a1) + base + bow, depth = (isCap ? cap + r() * 0.12 : 0.3 + qm.back * 0.2) + bow;
      const sh = (p: XZ): XZ => [p[0] + F[0] * o0, p[1] + F[1] * o0];
      const proud = isCap ? 0.05 + r() * 0.06 : r() < 0.08 ? 0.1 + r() * 0.05 : 0.01 + r() * 0.07;
      if (!isCap && a1 - a0 > 0.3 && len > 1.1 && r() < 0.3) {
        const mid = a0 + (a1 - a0) * (0.4 + r() * 0.25), cut = 0.35 + r() * 0.3, M: XZ = [lerp(A[0], B[0], cut), lerp(A[1], B[1], cut)];
        block(k, sh(A), sh(B), F, a0, mid + 0.01, depth, proud, r, look);
        block(k, sh(A), sh(M), F, mid, a1 + 0.01, depth, r() * 0.1, r, { tint: STONE_TINTS[Math.floor(r() * STONE_TINTS.length)], k: look.k * 0.93, dim });
        block(k, sh(M), sh(B), F, mid, a1 + 0.01, depth, r() * 0.1, r, look);
      } else block(k, sh(A), sh(B), F, a0, a1 + (isCap ? 0 : 0.01), depth, proud, r, look, isCap);
    }
  };
  const datum = rng(77);
  for (let y = w.water - 0.4; y < hi - CAP * 0.8; ) {
    const h = datum() < 0.25 ? 0.28 + datum() * 0.07 : 0.17 + datum() * 0.1;
    if (y + h > lo) lay(y, y + h, false);
    y += h;
  }
  lay(0, 0, true);
  if (free > 0.1) {
    for (let s = 0; s < L - 0.05; ) {
      let len = 0.7 + r() * 0.9; if (L - s - len < 0.4) len = L - s;
      const qm = at(s + len / 2), A = line.pt(s), B = line.pt(s + len), F = faceOf(A, B), d = cap - 0.02 + qm.back;
      const k = o.fine(A[0], A[1]); k.paint(STONE, 0xffffff, 1, 0.35);
      const rows = Math.max(1, Math.round((free - CAP) / 0.25)), hh = Math.max(0.05, free - CAP) / rows, rise = clamp(at(s + len).top - at(s).top, -0.3 * len, 0.3 * len);
      for (let i = 0; i < rows; i++) {
        const t = qm.top - CAP + 0.04 - i * hh;
        block(k, [A[0] - F[0] * d, A[1] - F[1] * d], [B[0] - F[0] * d, B[1] - F[1] * d], [-F[0], -F[1]], i === rows - 1 ? t - hh - 0.3 : t - hh, t + 0.01, 0.3, 0.02 + r() * 0.04, r,
          { rise, tint: STONE_TINTS[Math.floor(r() * STONE_TINTS.length)], k: 1.0 + r() * 0.35, dim: () => 1 });
      }
      s += len;
    }
  }
}

function slabRock(k: Kit, x: number, y: number, z: number, size: number, r: R, water: number) {
  const n = 9, turn = r() * 6.28, tall = size * (0.22 + r() * 0.12), ring = Array.from({ length: n }, () => 0.75 + r() * 0.4);
  const P = (i: number, f: number, h: number): P3 => { const t = turn + ((i % n) / n) * 6.2832, q = ring[i % n] * f * size; return [x + Math.cos(t) * q * 0.65, y + h, z + Math.sin(t) * q * 0.45]; };
  k.paint(STONE, 0xffffff, 1, 0.5);
  const tint = 0xc8c4ac, dim = (h: number) => 0.55 + 0.5 * smooth(water - 0.05, water + 0.25, h);
  const rows = [[1.05, -0.3], [1, 0.02], [0.8, tall * 0.7], [0.4, tall]];
  for (let i = 0; i < n; i++) {
    for (let j = 0; j + 1 < rows.length; j++) {
      const p = [P(i, rows[j][0], rows[j][1]), P(i + 1, rows[j][0], rows[j][1]), P(i + 1, rows[j + 1][0], rows[j + 1][1]), P(i, rows[j + 1][0], rows[j + 1][1])];
      const N = p.map((q, m) => nrm((q[0] - x) / size, (j + (m > 1 ? 1 : 0)) * 0.45, (q[2] - z) / size));
      quadN(k, p, N, p.map((q) => [q[0] + q[1] * 0.5, q[2] + q[1] * 0.5]), tint, p.map((q) => dim(q[1])));
    }
    const top = [x, y + tall * 1.08, z], p = P(i, 0.4, tall), q = P(i + 1, 0.4, tall);
    k.shade(tint, dim(top[1])); k.tri(p, q, top, [0, 1, 0]);
  }
}

function upright(k: Kit, x: number, z: number, dx: number, dz: number, y0: number, y1: number, w: number, d = w) {
  const a = w / 2, b = d / 2, c = [[a, b], [-a, b], [-a, -b], [a, -b]].map(([u, v]) => [dx * u - dz * v, dz * u + dx * v]);
  for (let i = 0; i < 4; i++) {
    const p = c[i], q = c[(i + 1) % 4];
    k.faceTo([x + p[0], y0, z + p[1]], [x + q[0], y0, z + q[1]], [x + q[0], y1, z + q[1]], [x + p[0], y1, z + p[1]], p[0] + q[0], 0, p[1] + q[1]);
  }
}
const rect = (w: number, h: number) => [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]];
function ribbon(k: Kit, path: P3[], h: number) { k.sweep([[0, -h / 2], [0, h / 2], [0, -h / 2]], path, { open: true }); }


function railing(o: Sink, pts: XZ[], y: (x: number, z: number) => number, out: number, H = 1.07) {
  const line = new Line(pts), L = line.len;
  if (L < 0.5) return;
  const k = o.mid, TOP = H - 0.11, BOT = 0.1, LOW = 0.3;
  const bays = Math.max(1, Math.round(L / 1.75)), bay = L / bays;
  const P = (s: number, h: number, off = 0): P3 => { const [x, z] = line.pt(s, off * out); return [x, y(x, z) + h, z]; };
  const path = (s0: number, s1: number, h: number, step: number, off = 0) => {
    const n = Math.max(1, Math.ceil((s1 - s0) / step - 1e-6));
    return Array.from({ length: n + 1 }, (_, i) => P(lerp(s0, s1, i / n), h, off));
  };
  const bar = (kk: Kit, s: number, a: number, b: number, w: number, d = w) => {
    const [x, z, dx, dz] = line.at(s), g = y(x, z);
    upright(kk, x, z, dx, dz, g + a, g + b, w, d);
  };
  const post = (i: number) => clamp(i * bay, 0.04, L - 0.04);
  k.paint('painted', RAIL, 1.15, 0.05);
  if (o.lod) {
    k.sweep([[-0.07, -0.03], [0.07, -0.03], [0, 0.03]], path(0, L, H, 2.5));
    ribbon(k, path(0, L, BOT, 2.5), 0.06);
    for (let s = 0.05; s < L; s += 0.6) {
      const [x, z, dx, dz] = line.at(s), g = y(x, z), w = 0.045;
      const q = [[x - dx * w, g + BOT, z - dz * w], [x + dx * w, g + BOT, z + dz * w], [x + dx * w, g + H, z + dz * w], [x - dx * w, g + H, z - dz * w]];
      k.faceTo(q[0], q[1], q[2], q[3], -dz, 0, dx); k.faceTo(q[0], q[1], q[2], q[3], dz, 0, -dx);
    }
    return;
  }
  const hw = 0.065, hh = 0.02, e = 0.009;
  const rail = [[-hw + e, -hh], [hw - e, -hh], [hw, -hh + e], [hw, hh - e], [hw - e, hh], [-hw + e, hh], [-hw, hh - e], [-hw, -hh + e]];
  k.paint('painted', RAIL, 1.25, 0.05);
  k.sweep(rail, [P(0, H - 0.09, -0.04), P(0.12, H, -0.04), ...path(0.5, L - 0.5, H, 0.55, -0.04), P(L - 0.12, H, -0.04), P(L, H - 0.09, -0.04)], { caps: true });
  k.paint('painted', RAIL, 1.15, 0.05);
  k.sweep(rect(0.05, 0.03), path(0.04, L - 0.04, TOP, 0.7), { caps: true });
  k.sweep(rect(0.05, 0.03), path(0.04, L - 0.04, BOT, 0.7), { caps: true });
  for (let i = 0; i <= bays; i++) {
    const s = post(i), [x, z, dx, dz] = line.at(s), g = y(x, z);
    bar(k, s, -0.27, H, 0.065, 0.065);
    if (!o.near) continue;
    const f = o.fine(x, z), ox = -dz * out, oz = dx * out;
    f.paint('painted', BAND, 1.1, 0.1);
    f.block([x + ox * 0.005, g - 0.16, z + oz * 0.005], [dx, 0, dz], [0, 1, 0], [ox, 0, oz], 0.07, 0.1, 0.012, 0);
    f.paint('steel', 0x8c8c86, 1, 0.3);
    for (const [u, v] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) f.block([x + dx * u * 0.052 + ox * 0.02, g - 0.16 + v * 0.07, z + dz * u * 0.052 + oz * 0.02], [dx, 0, dz], [0, 1, 0], [ox, 0, oz], 0.009, 0.009, 0.008, 0);
  }
  for (let i = 0; i < bays; i++) {
    const s0 = i * bay, s1 = s0 + bay, [mx, mz] = line.pt(s0 + bay / 2);
    const f = o.near ? o.fine(mx, mz) : k;
    f.paint('painted', RAIL, 1.15, 0.05);
    const a = s0 + 0.17, b = s1 - 0.17, n = Math.max(4, Math.round((b - a) / 0.125)), d = (b - a) / n;
    bar(k, a, BOT, TOP, 0.03, 0.03); bar(k, b, BOT, TOP, 0.03, 0.03);
    bar(k, s0 + bay / 2, TOP, H, 0.035);
    if (!o.near) {
      for (let j = 2; j < n; j += 2) bar(k, a + j * d, BOT, TOP, 0.035);
      continue;
    }
    const stiles = [Math.round(n * 0.25), Math.round(n * 0.75)];
    for (let j = 1; j < n; j++) {
      const full = stiles.includes(j);
      bar(f, a + j * d, full ? BOT : LOW, full ? TOP : TOP - 0.2, 0.02);
    }
    f.sweep(rect(0.03, 0.022), path(a, b, LOW, 0.5));
    f.sweep(rect(0.03, 0.02), path(a, b, TOP - 0.2, 0.5));
    f.sweep(rect(0.03, 0.02), path(a, b, TOP - 0.1, 0.5));
    bar(f, a + Math.round(n / 2) * d, TOP - 0.2, TOP - 0.1, 0.02);
  }
}


const HUT = 2.6, DOOR = 0x48625a;

function gaugeHut(o: Sink, x: number, y: number, z: number, yaw: number) {
  const W = HUT, h = W / 2, H = 2.75, k = o.big, m = o.mid;
  k.frame(x, y, z, yaw); m.frame(x, y, z, yaw);
  const P = (a: number, b: number, c: number) => k.P(a, b, c);
  const N = (a: number, b: number, c: number) => [a * k.cs + c * k.sn, b, -a * k.sn + c * k.cs];
  const LIME = 0xb0a694;
  k.paint('concrete', 0xffffff, 0.9, 0.5); k.box(0, -0.8, 0, W + 0.08, 0.95, W + 0.08);
  k.paint('brick', 0xf4ece8, 1, 0.3);
  const sides = [[-h, h, h, h, 0, 1], [h, h, h, -h, 1, 0], [h, -h, -h, -h, 0, -1], [-h, -h, -h, h, -1, 0]];
  const rows = o.lod ? [[0.15, 0.95], [H, 0.95]] : [[0.15, 0.8], [0.6, 1.02], [H - 0.55, 1.02], [H, 0.6]];
  for (const [ax, az, bx, bz, nx, nz] of sides) for (let i = 0; i + 1 < rows.length; i++) {
    const [y0, b0] = rows[i], [y1, b1] = rows[i + 1];
    quadB(k, P(ax, y0, az), P(bx, y0, bz), P(bx, y1, bz), P(ax, y1, az), N(nx, 0, nz), 0xf4ece8, [b0, b0, b1, b1], [[0, y0], [W, y0], [W, y1], [0, y1]]);
  }
  const DW = 1.3, DH = 2.15, F0 = 0.1;
  if (o.lod) {
    k.paint('painted', DOOR, 1.15, 0.1);
    const n = N(0, 0, 1); k.faceTo(P(-DW / 2, F0, h + 0.03), P(DW / 2, F0, h + 0.03), P(DW / 2, F0 + DH, h + 0.03), P(-DW / 2, F0 + DH, h + 0.03), n[0], n[1], n[2]);
    k.paint('painted', COPPER, 1.15, 0.1);
    const q = [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([a, b]) => P(a * (h + 0.36), H + 0.1, b * (h + 0.36)));
    for (let i = 0; i < 4; i++) k.tri(q[i], q[(i + 1) % 4], P(0, H + 1.07, 0), [0, 1, 0]);
    k.frame(0, 0, 0, 0); m.frame(0, 0, 0, 0);
    return;
  }
  m.paint('tinted', LIME, 1.1, 0.3);
  const belt = (cx: number, cz: number, w: number, d: number) => m.bevel(cx, 0.72, cz, w, 0.15, d, 0.012);
  belt(0, -h, W + 0.05, 0.05);
  for (const g of [-1, 1]) { belt(g * h, 0, 0.05, W + 0.05); const w = h - DW / 2 - 0.04; belt(g * (h - w / 2 + 0.012), h, w + 0.025, 0.05); }
  m.paint('brick', 0xd8ccc4, 0.95, 0.3); m.box(0, F0 + DH + 0.05, h + 0.01, DW + 0.3, 0.22, 0.04);
  m.paint('concrete', 0xffffff, 1.05, 0.4); m.box(0, -0.3, h + 0.2, DW + 0.4, 0.4, 0.4);
  m.paint('painted', DOOR, 1.15, 0.1); m.box(0, F0, h + 0.015, DW, DH, 0.03);
  m.paint('painted', DOOR, 0.9, 0.1);
  for (const g of [-1, 1]) m.box(g * (DW / 2 + 0.035), F0, h + 0.035, 0.07, DH + 0.07, 0.07);
  m.box(0, F0 + DH, h + 0.035, DW + 0.14, 0.07, 0.07);
  m.paint('glass', 0xffffff, 1, 0);
  for (const g of [-1, 1]) m.box(g * 0.32, F0 + 1.25, h + 0.032, 0.3, 0.62, 0.01);
  for (const [vx, vz] of [[1, 0], [-1, 0], [0, -1]]) {
    const w = (t: number, a: number) => (vx ? t : a), d = (t: number, a: number) => (vx ? a : t);
    m.paint('tinted', LIME, 1.1, 0.3); m.box(vx * (h + 0.01), 2.12, vz * (h + 0.01), w(0.04, 0.42), 0.42, d(0.04, 0.42), true);
    m.paint('louver', 0x3e4a44, 1, 0.2); m.box(vx * (h + 0.02), 2.17, vz * (h + 0.02), w(0.04, 0.32), 0.32, d(0.04, 0.32));
  }
  const R = h + 0.36, rise = 0.95, y0 = H + 0.12, y1 = y0 + rise;
  k.paint('painted', 0x58706a, 0.95, 0.1); k.box(0, H, 0, R * 2, 0.12, R * 2, true);
  const c = [[-R, R], [R, R], [R, -R], [-R, -R]], apex = P(0, y1, 0);
  k.paint('painted', COPPER, 1.15, 0.1);
  for (let i = 0; i < 4; i++) {
    const A = c[i], B = c[(i + 1) % 4], n = nrm(...(N((A[0] + B[0]) / 2 * (rise / R), R, (A[1] + B[1]) / 2 * (rise / R)) as [number, number, number]));
    const pa = P(A[0], y0, A[1]), pb = P(B[0], y0, B[1]), i0 = k.n;
    k.shade(COPPER, 1.2); k.v(pa[0], pa[1], pa[2], n[0], n[1], n[2], -R, 0); k.v(pb[0], pb[1], pb[2], n[0], n[1], n[2], R, 0);
    k.shade(COPPER, 1.05); k.v(apex[0], apex[1], apex[2], n[0], n[1], n[2], 0, R);
    const cy = (pb[2] - pa[2]) * (apex[0] - pa[0]) - (pb[0] - pa[0]) * (apex[2] - pa[2]);
    if (cy > 0) k.idx.push(i0, i0 + 1, i0 + 2); else k.idx.push(i0, i0 + 2, i0 + 1);
  }
  m.paint('painted', COPPER, 1.1, 0.1);
  m.cyl(0, y1 - 0.1, 0, 0.09, 0.09, 0.3, 10, false);
  m.cyl(0, y1 + 0.18, 0, 0.17, 0.03, 0.1, 10);
  if (o.near) {
    const f = o.fine(x, z);
    f.frame(x, y, z, yaw);
    f.paint('painted', COPPER, 1.3, 0.1);
    for (const q of c) f.strut(P(q[0], y0 + 0.01, q[1]), P(q[0] * 0.05, y1 - 0.04, q[1] * 0.05), 0.06, 0.05);
    f.paint('painted', COPPER, 1.22, 0.1);
    for (let u = -R + 0.3; u < R - 0.2; u += 0.34) {
      const reach = R - Math.abs(u) - 0.03, yy = y0 + (rise * reach) / R + 0.012;
      for (const g of [-1, 1]) {
        f.strut(P(u, y0 + 0.012, g * R), P(u, yy, g * (R - reach)), 0.02, 0.03);
        f.strut(P(g * R, y0 + 0.012, u), P(g * (R - reach), yy, u), 0.02, 0.03);
      }
    }
    f.paint('painted', COPPER, 1.05, 0.1);
    f.sweep(rect(0.05, 0.06), [...c, c[0]].map((q) => P(q[0] * 1.01, y0 + 0.06, q[1] * 1.01)));
    f.paint('painted', DOOR, 1.0, 0.1);
    f.box(0, F0, h + 0.04, 0.05, DH, 0.03);
    for (const g of [-1, 1]) {
      const cx = g * 0.32;
      for (const e of [-1, 1]) f.box(cx + e * 0.165, F0 + 1.22, h + 0.04, 0.035, 0.68, 0.03);
      for (const yy of [1.22, 1.87]) f.box(cx, F0 + yy, h + 0.04, 0.36, 0.035, 0.03);
      f.paint('painted', DOOR, 0.95, 0.1); f.bevel(cx, F0 + 0.25, h + 0.035, 0.38, 0.75, 0.02, 0.008);
      f.paint('steel', 0xb8a070, 1.1, 0.2); f.box(g * 0.09, F0 + 0.95, h + 0.06, 0.025, 0.2, 0.05);
      f.paint('steel', 0x707070, 1, 0.3);
      for (const yy of [0.3, 1.05, 1.8]) f.box(g * (DW / 2 - 0.01), F0 + yy, h + 0.07, 0.025, 0.11, 0.025);
      f.paint('painted', DOOR, 1.0, 0.1);
    }
    f.frame(0, 0, 0, 0);
  }
  k.frame(0, 0, 0, 0); m.frame(0, 0, 0, 0);
}


const BRIDGE = 'osm:way/192597621';
const CX = 58.35, CZ = -426.2, RAD = 4.55, NECK = 1.85;
const WATER = -5.275;
const BAND_H = 0.3, EDGE = 0.9;
const GRASS: Finish = FINISH.grass, SOIL: Finish = FINISH.soil;
const TREAD: Finish = { layer: 'turf', ground: 'grass', tint: 0xc8d0a8, k: 0.85 };

const discHalf = (u: number) => Math.sqrt(Math.max(0, RAD * RAD - u * u));
const halfAt = (u: number) => Math.max(NECK, discHalf(u));
const outline = (): XZ[] => Array.from({ length: 24 }, (_, i) => { const a = (i / 24) * Math.PI * 2; return [CX + Math.cos(a) * RAD, CZ + Math.sin(a) * RAD] as XZ; });

const BOW: XZ[] = [[62.6, -423.3], [63.7, -422.95], [64.7, -422.1], [65.5, -420.8], [65.9, -419.3], [65.85, -417.8], [65.2, -416.4], [64.4, -415.3], [63.4, -414.5]];
const HUTS: [number, number, number][] = [[52.7, -417.5, Math.PI / 2], [63.3, -417.5, -Math.PI / 2]];

const ROCKS: [number, number, number][] = [[44.6, -424.1, 0.3], [49.3, -429.0, 0.28], [66.8, -424.0, 0.3], [75.8, -424.1, 0.25], [74.5, -429.0, 0.3]];

const xz = (p: number[]): XZ => [p[0], p[2]];
function curve(p: XZ[], n = 4): XZ[] {
  const out: XZ[] = [];
  for (let i = 0; i < p.length - 1; i++) {
    const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)];
    for (let k = 0; k < n; k++) {
      const t = k / n, f = (j: number) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t);
      out.push([f(0), f(1)]);
    }
  }
  out.push(p[p.length - 1]);
  return out;
}

function fillet(p: XZ[], r: number): XZ[] {
  const line = new Line(p), out: XZ[] = [p[0]];
  let skipTo = 0;
  for (let i = 1; i < p.length - 1; i++) {
    const s = line.s[i];
    if (s < skipTo) continue;
    const a = line.at(s - 0.01), b = line.at(s + 0.01);
    if (a[2] * b[2] + a[3] * b[3] > 0.85) { out.push(p[i]); continue; }
    const k = Math.min(r, s, line.len - s), A = line.pt(s - k), B = line.pt(s + k), C = p[i];
    while (out.length > 1 && dist(out[out.length - 1], C) < k + 0.05) out.pop();
    for (let n = 0; n <= 6; n++) { const t = n / 6, q = (j: number) => (1 - t) ** 2 * A[j] + 2 * t * (1 - t) * C[j] + t * t * B[j]; out.push([q(0), q(1)]); }
    skipTo = s + k + 0.05;
  }
  out.push(p[p.length - 1]);
  return out;
}


type Shape = [number, number | null, boolean?][];
const CAPF: Finish = { layer: 'tinted', tint: 0xb4ab98, k: 0.9, wear: 0.3 };
function form(H: number, h1: number, w1: number, up1: number, h2: number, w2: number, tread: Finish, tread2 = tread, up2 = 0): Profile {
  h1 = Math.min(h1, H);
  const m = Math.min(H, h1 + up1), d3 = 0.5 + w1, d5 = d3 + w2;
  h2 = clamp(h2, m, H);
  const end = (h: number) => (h >= H - 1e-3 ? null : h);
  const shape: Shape = [[0, end(h1), true], [0.5, end(h1), false], [d3, end(m), false], [d3, end(h2), true], [d5, end(Math.min(H, h2 + up2)), false], [d5 + 0.01, null, H - h2 - up2 > 0.05]];
  return { edge: 'stone', top: tread2, faces: [null, CAPF, tread, null, tread2, null], shape };
}
const sheer = (): Profile => ({ edge: 'stone', top: GRASS, faces: [null, CAPF, GRASS, GRASS, GRASS, GRASS], shape: [[0, null, true], [0.5, null, false], [0.5, null, false], [0.5, null, false], [0.5, null, false], [0.51, null, false]] });

function northBank(at: BankAt): Profile {
  const x = at.x;
  if (x < 62.5) return sheer();
  const H = at.ground - at.level + 0.15;
  const o1 = smooth(62.5, 68, x), o2 = smooth(63, 69, x), back = smooth(75.5, 80, x);
  const h1 = lerp(H, lerp(0.82, 1.1, back), o1), h2 = lerp(H, h1 + Math.min(1.08, (H - h1) * 0.5), o2);
  const p = form(H, h1, lerp(1.2 * o1, 2, back), 0, lerp(h2, H, back), 1.6 * o2 * (1 - back), back > 0.6 ? SOIL : TREAD, TREAD, clamp(H - h2 - 1.05, 0, 0.3) * o2 * (1 - back));
  if (H - h2 < 0.05) p.faces![5] = GRASS;
  return p;
}
const EXIT = 69, exitAt = (x: number) => 1 - smooth(1.2, 3, Math.abs(x - EXIT));
function southBank(at: BankAt): Profile {
  const x = at.x;
  if (x < 61) return sheer();
  const H = at.ground - at.level + 0.1, e = exitAt(x), back = smooth(70, 78, x);
  const h1 = lerp(lerp(0.6, 1.0, back), 0.28, e), w1 = lerp(7, 4, back);
  const p = form(H, h1, w1, lerp(H, Math.max(0.1, (H - 1) * 0.5), back), 9, 0, GRASS);
  p.faces![5] = GRASS;
  return p;
}


interface Deck {
  b: Bridge; mid: number;
  at(u: number, v: number): XZ;
  u(x: number, z: number): number;
  y(x: number, z: number): number;
  edge(side: number, u0: number, u1: number, off?: number, n?: number): XZ[];
}

function deckOf(c: Creek, b: Bridge): Deck {
  const A = b.at(0), B = b.at(b.len), dx = (B[0] - A[0]) / b.len, dz = (B[2] - A[2]) / b.len;
  const [ox, oz] = b.disc?.at ?? [CX, CZ], mid = (ox - A[0]) * dx + (oz - A[2]) * dz;
  const at = (u: number, v: number): XZ => [ox + dx * u + dz * v, oz + dz * u - dx * v];
  const u = (x: number, z: number) => (x - ox) * dx + (z - oz) * dz;
  const y = (x: number, z: number) => {
    const t = u(x, z) + mid, over = t < 0 ? -t : t > b.len ? t - b.len : 0, g = c.grade(x, z) + 0.025;
    const base = over ? lerp(b.deck(t), g, smooth(0, 2.5, over)) : b.deck(t);
    return Math.abs(t - mid) > 5 ? Math.max(base, g) : base;
  };
  const edge = (side: number, u0: number, u1: number, off = 0, n = 28) => {
    const r = RAD + off, w = NECK + off, a = Math.acos(w / r), j = r * Math.sin(a), out: XZ[] = [];
    const straight = (p: number, q: number) => { if (q - p < 0.05) return; const m = Math.ceil((q - p) / 1.5); for (let i = 0; i < m; i++) out.push(at(lerp(p, q, i / m), side * w)); };
    straight(u0, -j);
    for (let i = 0; i <= n; i++) { const t = lerp(-a, a, i / n), s = r * Math.sin(t); if (s >= u0 - 1e-6 && s <= u1 + 1e-6) out.push(at(s, side * r * Math.cos(t))); }
    if (u1 > j + 0.05) { straight(j, u1); out.push(at(u1, side * w)); }
    return out.filter((p, i) => !i || dist(p, out[i - 1]) > 0.02);
  };
  return { b, mid, at, u, y, edge };
}

function fascia(o: Sink, pts: XZ[], y: (x: number, z: number) => number, out: number, seed: number) {
  const line = new Line(pts), r = rng(seed), rows = [0.16, 0.13, 0.17, 0.14];
  const TANS = [0xffdcae, 0xf6d2a4, 0xffeccc, 0xecd0aa, 0xffd8b4];
  let top = -BAND_H;
  for (const h of rows) {
    for (let s = -r() * 0.4; s < line.len;) {
      const len = 0.25 + r() * 0.55, s0 = Math.max(0, s), s1 = Math.min(line.len, s + len + 0.01);
      s += len;
      if (s1 - s0 < 0.1) continue;
      const [mx, mz, dx, dz] = line.at((s0 + s1) / 2), k = o.fine(mx, mz), g = y(mx, mz);
      k.paint(STONE, 0xffffff, 1, 0.3);
      block(k, line.pt(s0), line.pt(s1), [-dz * out, dx * out], g + top - h + 0.004 + r() * 0.012, g + top - 0.004 - r() * 0.012, 0.03, 0.03 + r() * 0.015, r,
        { tint: TANS[Math.floor(r() * TANS.length)], k: 1.35 + r() * 0.3, dim: () => 1 }, false, 0);
    }
    top -= h;
  }
}

const SPAN = 3.6;

function buildBridge(c: Creek, D: Deck) {
  const { b } = D;
  if (b.openDisc) b.openDisc(); else b.claim({ guards: false });
  const u0 = -D.mid, u1 = b.len - D.mid;
  const ring = [...D.edge(1, u0, u1, 0, 20), ...D.edge(-1, u0, u1, 0, 20).reverse()];
  c.platform(b.openDisc ? [D.at(u0, NECK), D.at(u1, NECK), D.at(u1, -NECK), D.at(u0, -NECK)] : ring, (x, z) => D.y(x, z));
  c.clearGrass(ring); c.clearPlants(ring);
  c.mass(ring, -Infinity, b.deck(D.mid) + 2.5);
  const R0 = -5.4, R1 = 5.2;
  for (const s of [1, -1]) c.wall(fillet(D.edge(s, R0, R1, 0.03, 14), 0.7).map(([x, z]): V3 => [x, D.y(x, z), z]), 1.07, 0.12, 'railing');
  const LIFT = 0.012, LIP = 0.01;
  c.draw(CX, CZ, (o) => {
    const g = o.world.g, k = o.big, n = o.lod ? 8 : 36;
    const a = Math.acos(NECK / RAD), j = RAD * Math.sin(a);
    const us = [u0, u0 + 0.5, -j, ...Array.from({ length: n - 1 }, (_, i) => RAD * Math.sin(lerp(-a, a, (i + 1) / n))), j, u1 - 0.5, u1];
    const lift = (u: number) => 0.003 + LIFT * smooth(0, 0.5, Math.min(u - u0, u1 - u));
    const sc = SLAB / NECK;
    g.use(L.sidewalk, 0xffffff, 1, 4);
    let prev = -1;
    for (const u of us) {
      const h = Math.abs(u) >= j - 1e-6 ? NECK : discHalf(u), i = g.n;
      for (const e of [-1, 0, 1]) { const p = D.at(u, e * h); g.v(p[0], D.y(p[0], p[1]) + lift(u), p[1], 0, 1, 0, e * h * sc, u * sc); }
      if (prev >= 0) for (const q of [0, 1]) { g.up(prev + q, prev + q + 1, i + q + 1); g.up(prev + q, i + q + 1, i + q); }
      prev = i;
    }
    for (const s of [1, -1]) {
      const out = -s, pts = D.edge(s, u0, u1, 0, n), line = new Line(pts), m = miters(pts);
      const P = (i: number, up: number, off = 0): P3 => { const [x, z] = pts[i]; return [x + m[i][0] * out * off, D.y(x, z) + up, z + m[i][1] * out * off]; };
      const strip = (kk: Kit, tint: number, a0: number, a1: number, b0: number, b1: number, off0: number, off1: number, up = 0) => {
        for (let i = 0; i + 1 < pts.length; i++) {
          const s0 = line.s[i], s1 = line.s[i + 1], tw = [m[i][0] * out, up, m[i][1] * out];
          quadB(kk, P(i, a0, off0), P(i + 1, a0, off0), P(i + 1, a1, off1), P(i, a1, off1), tw, tint, [b0, b0, b1, b1], [[s0, a0], [s1, a0], [s1, a1], [s0, a1]]);
        }
      };
      k.paint('painted', BAND, 1.1, 0.25);
      strip(k, BAND, -BAND_H, LIFT + 0.003 + (o.near ? LIP : 0), 0.95, 1.2, 0.01, 0.01);
      k.paint('tinted', o.near ? 0x9a968c : 0xa8987a, 1.2, 0.3);
      strip(k, o.near ? 0x9a968c : 0xa8987a, -EDGE, -BAND_H, 1.2, 1.1, -0.005, -0.005);
      if (o.near) {
        fascia(o, D.edge(s, -SPAN - 0.4, SPAN + 0.4, -0.005, n), D.y, out, 40 + s);
        const f = o.fine(CX, CZ);
        f.paint('painted', BAND, 1.3, 0.1);
        strip(f, BAND, LIFT + 0.003 + LIP, LIFT + 0.003 + LIP, 1.3, 1.3, 0.01, -0.04, 50);
        strip(f, BAND, LIFT + 0.003 + LIP, -0.002, 1.2, 1.1, -0.04, -0.05, 50);
      }
      railing(o, o.lod ? D.edge(s, R0, R1, 0.04, 8) : fillet(D.edge(s, R0, R1, 0.04, 28), 0.7), (x, z) => D.y(x, z) + LIFT, out);
    }
    k.paint('concrete', 0xffffff, 0.8, 0.5);
    const ss = us.filter((u) => Math.abs(u) < SPAN + 0.5);
    for (let i = 0; i + 1 < ss.length; i++) {
      const p = (u: number, g2: number): P3 => { const q = D.at(u, g2 * halfAt(u)); return [q[0], b.deck(u + D.mid) - EDGE, q[1]]; };
      const [p0, p1, p2, p3, c0, c1] = [p(ss[i], -1), p(ss[i + 1], -1), p(ss[i + 1], 1), p(ss[i], 1), p(ss[i], 0), p(ss[i + 1], 0)];
      quadB(k, p0, p1, c1, c0, [0, -1, 0], 0xffffff, [0.85, 0.85, 0.6, 0.6]);
      quadB(k, c0, c1, p2, p3, [0, -1, 0], 0xffffff, [0.6, 0.6, 0.85, 0.85]);
    }
    gauge(o, D);
  });
}

function gauge(o: Sink, D: Deck) {
  if (o.lod) return;
  const k = o.mid, u = 0.1, y = D.y(...D.at(u, 0));
  const P = (v: number, h: number, du = 0): P3 => { const [x, z] = D.at(u + du, -v); return [x, y + h, z]; };
  k.paint('painted', BAND, 1.1, 0.1);
  k.tube(P(RAD + 0.12, -0.25), P(RAD + 0.12, 0.72), 0.028, 8);
  k.tube(P(RAD + 0.1, 0.7), P(RAD + 0.7, 0.7), 0.025, 8);
  k.tube(P(RAD + 0.12, 0.25), P(RAD + 0.5, 0.69), 0.016, 6);
  const [hx, , hz] = P(RAD + 0.7, 0);
  k.paint('matte', 0x34383a, 1, 0.1);
  k.cyl(hx, y + 0.46, hz, 0.06, 0.08, 0.22, 12);
  k.cyl(hx, y + 0.68, hz, 0.08, 0.04, 0.07, 12);
  if (o.near) {
    const f = o.fine(hx, hz);
    f.paint('matte', 0x1c1c1c, 1, 0);
    f.tube([hx, y + 0.455, hz], [hx, y + 0.465, hz], 0.05, 10);
    f.pipe([P(RAD + 0.65, 0.67, 0.03), P(RAD + 0.2, 0.67, 0.03), P(RAD + 0.15, 0.6, 0.03), P(RAD + 0.15, -0.2, 0.03)], 0.007, 4);
    f.paint('steel', 0x8a8c88, 1, 0.2);
    for (const h of [-0.15, 0.1]) f.strut(P(RAD + 0.02, h), P(RAD + 0.14, h), 0.09, 0.04);
  }
}

function approaches(c: Creek, D: Deck) {
  const u0 = -D.mid, u1 = D.b.len - D.mid;
  for (const [from, dir, run] of [[u1, 1, 17], [u0, -1, 4.9]]) {
    const edgeAt = (d: number, s: number) => s * (NECK + (dir > 0 ? 0 : s > 0 ? 1.6 * smooth(1.8, 3.6, d) : 0.9 * smooth(3.0, 4.9, d)));
    const n = Math.ceil(run / 0.75), ds = Array.from({ length: n + 1 }, (_, i) => (run * i) / n);
    const ring = [...ds.map((d) => D.at(from + dir * d, edgeAt(d, 1))), ...ds.slice().reverse().map((d) => D.at(from + dir * d, edgeAt(d, -1)))];
    c.clearGrass(ring); c.clearPlants(ring);
    const [mx, mz] = D.at(from + (dir * run) / 2, 0);
    const top = (x: number, z: number) => D.y(x, z);
    c.draw(mx, mz, (o) => {
      const g = o.world.g, sc = SLAB / NECK;
      g.use(L.sidewalk, 0xffffff, 1, 4);
      let prev = -1;
      const cols = o.lod ? [0, 1] : [0, 0.25, 0.5, 0.75, 1];
      for (const d of ds) {
        const u = from + dir * d, i = g.n;
        for (const e of cols) { const v = lerp(edgeAt(d, -1), edgeAt(d, 1), e), [x, z] = D.at(u, v); g.v(x, top(x, z) + 0.003 + 0.01 * smooth(0, 1, d), z, 0, 1, 0, v * sc, u * sc); }
        if (prev >= 0) for (let q = 0; q < cols.length - 1; q++) { g.up(prev + q, prev + q + 1, i + q + 1); g.up(prev + q, i + q + 1, i + q); }
        prev = i;
      }
      if (o.lod) return;
      o.flat.paint('concrete', 0xffffff, 0.9, 0.3);
      for (const s of [1, -1]) for (let i = 0; i + 1 < ds.length; i++) {
        const A = D.at(from + dir * ds[i], edgeAt(ds[i], s)), B = D.at(from + dir * ds[i + 1], edgeAt(ds[i + 1], s));
        const ya = top(...A), yb = top(...B);
        quadB(o.flat, [A[0], ya - 0.25, A[1]], [B[0], yb - 0.25, B[1]], [B[0], yb, B[1]], [A[0], ya, A[1]], [s, 0, 0], 0xffffff, [0.7, 0.7, 0.95, 0.95]);
      }
    });
  }
}


const byHut = (i: number, a: number, b: number): XZ => [HUTS[i][0] + (i ? -a : a), HUTS[i][1] + b];

const seatWall = (i: number) => curve([byHut(i, -0.6, 1.75), byHut(i, 0.4, 2.5), byHut(i, 1.6, 2.8), byHut(i, Math.abs(CX - HUTS[i][0]) - NECK - 0.35, 2.6)], 4);

function buildHuts(c: Creek, D: Deck) {
  HUTS.forEach(([x, z, yaw], i) => {
    const y = Math.max(c.ground(x, z), c.ground(...byHut(i, 1.6, 0)), c.ground(x, z + 1.3), c.ground(x, z - 1.3)) - 0.03;
    c.box(x, y - 0.5, z, HUT, 3.3, HUT, 0);
    const ring: XZ[] = [[x - 1.5, z - 1.5], [x + 1.5, z - 1.5], [x + 1.5, z + 1.5], [x - 1.5, z + 1.5]];
    c.clearGrass(ring); c.clearPlants(ring); c.mass(ring, -Infinity, y + 4);
    c.draw(x, z, (o) => gaugeHut(o, x, y, z, yaw));

    const seat = seatWall(i), reach = Math.abs(CX - x) - NECK + 0.4;
    const court: XZ[] = [byHut(i, 1.2, -1.3), byHut(i, reach, -1.9), byHut(i, reach, 2.6), ...seat.slice().reverse(), byHut(i, 0.2, 1.2), byHut(i, 1.2, 1.2)];
    c.clearGrass(court); c.clearPlants(court);
    const [cx, cz] = byHut(i, 2.2, 0.6);
    const along = (a: number) => {
      const k = seat.findIndex((p) => Math.abs(p[0] - x) >= a);
      if (k < 0) return 2.6;
      if (k === 0) return 1.2;
      const p = seat[k - 1], q = seat[k], t = (a - Math.abs(p[0] - x)) / (Math.abs(q[0] - x) - Math.abs(p[0] - x));
      return lerp(p[1], q[1], t) - z;
    };
    c.draw(cx, cz, (o) => {
      const g = o.world.g; g.use(L.sidewalk, 0xffffff, 1, 3);
      const sc = SLAB / NECK, n = o.lod ? 3 : 8, m = o.lod ? 1 : 6;
      let prev = -1;
      for (let u = 0; u <= n; u++) {
        const a = lerp(1.2, reach, u / n), b0 = lerp(-1.3, -1.9, u / n), b1 = along(a), id = g.n;
        for (let v = 0; v <= m; v++) {
          const [px, pz] = byHut(i, a, lerp(b0, b1, v / m));
          g.v(px, Math.max(c.ground(px, pz) + 0.035, y, D.y(px, pz) + 0.005), pz, 0, 1, 0, (px - CX) * sc, (pz - CZ) * sc);
        }
        if (prev >= 0) for (let v = 0; v < m; v++) { g.up(prev + v, prev + v + 1, id + v + 1); g.up(prev + v, id + v + 1, id + v); }
        prev = id;
      }
    });

    const side = i ? -1 : 1, posts: Post[] = seat.map((p) => { const g = Math.max(c.ground(p[0], p[1]), y - 0.02); return { p, foot: g - 0.25, top: y + 0.45 }; });
    const mid = offsetLine(seat, -side * 0.25);
    c.wall(mid.filter((_, n) => n % 2 === 0 || n === mid.length - 1).map(([px, pz]): V3 => [px, y, pz]), 0.48, 0.5);
    c.clearGrass([...seat, ...offsetLine(seat, -side * 0.6).reverse()]);
    c.draw(seat[6][0], seat[6][1], (o) => stoneWall(o, { posts, side, water: WATER, seed: 300 + i, cap: 0.5, free: 0.5, core: true }));
  });
}


type Planting = Parameters<Creek['copies']>[0];
type Kind = Copy['kind'];
class Garden {
  list: Planting = [];
  R: R; c: Creek;
  constructor(c: Creek) { this.c = c; this.R = c.rng('garden'); }
  add(kind: Kind, x: number, z: number, s = 1, o: { y?: number; tall?: number; deep?: number; yaw?: number; color?: number } = {}) {
    this.list.push({ kind, x, z, y: (o.y ?? this.c.ground(x, z)) - 0.03, sx: s, sy: s * (o.tall ?? 1), sz: s * (o.deep ?? 1), ...(o.yaw !== undefined ? { yaw: o.yaw } : {}), ...(o.color !== undefined ? { color: o.color } : {}) });
  }
  mat(x: number, z: number, w: number, d: number, y?: number, yaw = 0) { this.list.push({ kind: 'cover', x, z, y: (y ?? this.c.ground(x, z)) - 0.01, sx: w / 2, sy: 1.1 + this.R() * 0.5, sz: d / 2, yaw }); }
  done() { this.c.copies(this.list); }
}

function bed(c: Creek, ctrl: XZ[]) {
  const ring = curve([...ctrl, ctrl[0], ctrl[1], ctrl[2]], 4).slice(4, 4 * (ctrl.length + 1));
  const cx = ctrl.reduce((t, p) => t + p[0], 0) / ctrl.length, cz = ctrl.reduce((t, p) => t + p[1], 0) / ctrl.length;
  c.clearGrass(ring); c.clearPlants(ring);
  c.draw(cx, cz, (o) => {
    const g = surface(o, SOIL, cx, cz), V = (x: number, z: number, up: number) => g.v(x, c.ground(x, z) + up, z, 0, 1, 0, x, z);
    if (o.lod) { const ctr = V(cx, cz, 0.035), ids = ctrl.map(([x, z]) => V(x, z, 0.02)); ids.forEach((id, i) => g.up(ctr, id, ids[(i + 1) % ids.length])); return; }
    const ctr = V(cx, cz, 0.035), inner = ring.map(([x, z]) => V(lerp(cx, x, 0.55), lerp(cz, z, 0.55), 0.035)), outer = ring.map(([x, z]) => V(x, z, 0.015));
    for (let i = 0; i < ring.length; i++) {
      const n = (i + 1) % ring.length;
      g.up(ctr, inner[i], inner[n]); g.up(inner[i], outer[i], outer[n]); g.up(inner[i], outer[n], inner[n]);
    }
  });
  return ring;
}

const CORNERS: Record<string, XZ> = { t20344: [51.6, -421.2], t14435: [75.5, -434.3], t19856: [76.2, -421.0] };
const EXTRA: [number, number, 'maple' | 'locust' | 'elm', number][] = [[51.8, -432.4, 'locust', 10], [64.3, -433.4, 'locust', 11], [66.6, -417.6, 'maple', 9]];

function trees(c: Creek) {
  c.trees((t) => {
    if (t.id === 't12836') { t.remove(); return; }
    const to = CORNERS[t.id];
    if (to) { t.move(to[0], to[1]); return; }
    const { x, z } = t;
    if (x < 40 || x > 80 || z < -440 || z > -410) return;
    if (HUTS.some(([hx, hz]) => Math.hypot(x - hx, z - hz) < 3) || (Math.abs(x - CX) < 6 && Math.abs(z - CZ) < 8)) t.remove();
  }, 20);
  for (const [x, z, species, height] of EXTRA) c.tree(x, z, { species, height });
}


function channel(c: Creek, D: Deck) {
  const r = c.run, W = r.water(r.len / 2);
  const shade = (x: number, z: number) => 0.62 + 0.38 * smooth(-1.5, 1.8, Math.abs(x - CX) - halfAt(z - CZ));
  const bank = (x: number, side: Side) => r.bank(r.sAt('x', x), side);

  const bow = curve(BOW, 3);
  const shore = (x: number) => bank(x, 'right').z;
  bow[0] = [bow[0][0], shore(bow[0][0])];
  const west = 59.3;
  const terrace: XZ[] = [[west, shore(west)], ...bow, [west, -414.5]];
  const level = (x: number, z: number) => lerp(Math.max(D.y(x, Math.min(z, -419)) - 0.05, c.grade(x, z)), c.grade(x, z), smooth(-416.5, -414.5, z));
  c.reshape({ ring: terrace, y: level, cell: 2.5, finish: GRASS, edge: FINISH.limestone, key: 'grass' });
  const inTerrace = (x: number, z: number) => inRing(terrace, x, z);

  const soffit = (x: number, z: number) => D.y(x, z) - EDGE;
  const edgeOn = (side: Side) => halfAt(bank(CX, side).z - CZ);

  const dress = (posts: Post[], side: number, seed: number, o: Partial<WallSpec> = {}) => {
    if (posts.length < 2) return;
    const spec: WallSpec = { posts, side, water: W, seed, cap: 0.62, shade, ...o }, m = posts[posts.length >> 1].p;
    c.draw(m[0], m[1], (k) => stoneWall(k, spec));
  };

  for (const side of ['left', 'right'] as Side[]) {
    const sgn = side === 'left' ? 1 : -1, e = edgeOn(side), cuts = [r.sAt('x', CX - e), r.sAt('x', CX + e)];
    const ss = [...r.stations(0, r.len, 0.8).filter((s) => cuts.every((t) => Math.abs(s - t) > 0.25)), ...cuts].sort((a, b) => a - b);
    for (const j of [2, 5, 7]) {
      let posts: Post[] = [], n = 0, kind = 0;
      const flush = () => { dress(posts, sgn, 100 + j * 10 + sgn + n++ * 31, kind === 1 ? { cap: 0.35 } : {}); posts = []; };
      ss.forEach((s, i) => {
        const q = r.bank(s, side), h = q.half;
        const next = (i: number) => (i === 2 ? 5 : i === 5 ? 7 : 0), prev = j === 7 ? 5 : j === 5 ? 2 : 0;
        const joined = (i: number) => next(i) > 0 && h.o[next(i)] - h.o[i + 1] < 0.6 && h.y[next(i) + 1] - h.y[next(i)] > 0.2;
        if (prev && joined(prev)) { flush(); return; }
        let top = h.y[j + 1];
        for (let i = j; joined(i); i = next(i)) top = h.y[next(i) + 1];
        const rise = top - h.y[j], p = xz(q.at(h.o[j] - q.shore)), run = h.o[j + 1] - h.o[j];
        if (rise < 0.2 || run > 0.6 || (side === 'right' && p[0] > west + 0.5 && p[0] < bow[0][0] - 0.6)) { flush(); return; }
        const low = soffit(p[0], p[1]), foot = j === 2 ? q.level - 0.3 : h.y[j];
        const crest = (k: number) => (k ? low - 0.05 : top);
        const mid = (s + (ss[i + 1] ?? s + 1)) / 2, now = mid > cuts[0] && mid < cuts[1] && top > low ? 1 : 0;
        if (now !== kind && posts.length) { posts.push({ p, foot, top: crest(kind), back: run }); flush(); }
        kind = now;
        posts.push({ p, foot, top: crest(kind), back: run });
      });
      flush();
    }
  }


  const GUARD = 1.1;
  for (const [side, dir] of [['left', -1], ['left', 1], ['right', -1]] as [Side, number][]) {
    const e = edgeOn(side) - 0.2, sgn = side === 'left' ? 1 : -1;
    const crestOf = (d: number) => { const q = bank(CX + dir * d, side), h = q.half; return { q, at: Math.max(0, h.o[RIM] - q.shore - 0.51) }; };
    const post = (d: number, up: number): Post => { const { q, at } = crestOf(d); return { p: xz(q.at(at - 0.04)), foot: q.half.y[RIM] - 0.3, top: q.half.y[RIM] + up }; };
    const far = side === 'left' && dir > 0 ? 67.8 - CX : e + 3.5;
    [[e, far - 1.2, 0.4], [far - 1.2, far, 0.2]].forEach(([d0, d1, up], i) => {
      const n = Math.ceil((d1 - d0) / 0.8), posts = Array.from({ length: n + 1 }, (_, k) => post(lerp(d0, d1, k / n), up));
      if (dir < 0) posts.reverse();
      dress(posts, sgn, 600 + i * 7 + sgn + dir * 3, { cap: 0.6, free: up, core: true });
    });
    const n = Math.ceil((far - e + 0.6) / 1.5);
    c.wall(Array.from({ length: n + 1 }, (_, k): V3 => { const { q, at } = crestOf(lerp(e - 0.6, far, k / n)), p = q.at(at + 0.26); return [p[0], q.half.y[RIM] - 0.1, p[2]]; }), GUARD + 0.1, 0.5);
  }

  const cut = CX + edgeOn('right'), bowLine: XZ[] = [[west - 0.2, shore(west)], [cut, shore(cut)], ...bow];
  const bl = new Line(bowLine), s0 = bl.s[1];
  const front: Post[] = [0, s0].map((s) => { const p = bl.pt(s); return { p, foot: W - 0.3, top: soffit(p[0], p[1]) - 0.05 }; });
  const wing: Post[] = [];
  const N = Math.ceil((bl.len - s0) / 0.6);
  for (let i = 0; i <= N; i++) {
    const s = lerp(s0 - 0.15, bl.len, i / N), p = bl.pt(s), o = bl.pt(s, -0.4), inn = bl.pt(s, 0.3);
    const g = c.ground(inn[0], inn[1]);
    const foot = s < 5 ? W - 0.3 : Math.min(c.ground(o[0], o[1]), c.ground(...bl.pt(s, -0.12))) - 0.3;
    wing.push({ p, foot, top: g + 0.42 * (1 - smooth(bl.len - 2.5, bl.len, s)) });
  }
  dress(front, -1, 7, { cap: 0.35 });
  dress(wing, -1, 8, { cap: 0.6, free: 0.45, core: true, open: true });
  const solid: V3[] = [];
  for (let s = s0 - 0.6; s < bl.len - 1.2; s += 0.9) {
    const [x, z] = bl.pt(s, 0.3), y = c.ground(x, z);
    solid.push([x, y - 0.1, z]);
  }
  c.wall(solid, GUARD + 0.1, 0.5);

  const lips: P3[][][] = [];
  for (const k of [0, 1]) for (let i = 0; i + 1 < r.secs.length; i++) {
    const A = r.secs[i], B = r.secs[i + 1];
    if (A.halves[k].fin[RIM - 1].ground === 'grass') continue;
    const g = k ? 1 : -1;
    const at = (q: typeof A, d: number, up: number): P3 => {
      const o = (q.halves[k].o[RIM] + d) * g, x = q.st.x + q.st.nx * o, z = q.st.z + q.st.nz * o;
      return [x, (d > 0 ? c.grade(x, z) : q.halves[k].y[RIM]) + up, z];
    };
    const rows = [[-0.02, 0.03], [0.3, 0.07], [0.75, -0.04]].map(([d, up]) => [at(A, d, up), at(B, d, up)]);
    if (!inTerrace(rows[1][0][0], rows[1][0][2])) lips.push(rows);
  }
  c.draw(CX, CZ, (o) => {
    if (o.lod) return;
    for (const rows of lips) {
      const m = surface(o, GRASS, rows[0][0][0], rows[0][0][2]);
      const ids = rows.map((row) => row.map(([x, y, z]) => m.v(x, y, z, 0, 1, 0, x, z)));
      for (let n = 0; n < 2; n++) { m.up(ids[n][0], ids[n][1], ids[n + 1][1]); m.up(ids[n][0], ids[n + 1][1], ids[n + 1][0]); }
    }
  });

  {
    const q = bank(EXIT, 'right'), hw = 1.1, d0 = -0.7, d1 = 0.1, y0 = q.level - 0.3, y1 = q.half.y[3];
    const P = (dx: number, d: number, y: number): V3 => { const p = q.at(d, y); return [p[0] + dx, y, p[2]]; };
    c.mesh([...P(-hw, d0, y0), ...P(hw, d0, y0), ...P(hw, d1, y1), ...P(-hw, d1, y1), ...P(hw, 0.5, y1), ...P(-hw, 0.5, y1)], [0, 1, 2, 0, 2, 3, 3, 2, 4, 3, 4, 5]);
    c.draw(EXIT, q.z, (o) => {
      const R = rng(71);
      const tread = (d: number, deep: number, top: number, w: number) => {
        const A = xz(P(-w, d, 0)), B = xz(P(w, d, 0));
        if (o.near) {
          const k = o.fine(EXIT, q.z), M = xz(P((R() - 0.5) * 0.6, d, 0));
          k.paint(STONE, 0xffffff, 1, 0.35);
          for (const [a, b] of [[A, M], [M, B]] as [XZ, XZ][]) block(k, a, b, [0, -1], top - 0.4, top, deep, 0.02, R, { tint: STONE_TINTS[Math.floor(R() * 8)], k: 1.15, dim: (y) => 0.6 + 0.4 * smooth(W - 0.05, W + 0.4, y) }, true);
        } else {
          o.flat.paint('tinted', 0xb4ab98, 1, 0.3);
          o.flat.box(EXIT, top - 0.4, A[1] + deep / 2, w * 2, 0.4, deep);
        }
      };
      tread(-0.55, 0.7, lerp(y0, y1, 0.5), hw);
      tread(-0.15, 0.8, y1 + 0.02, hw);
    });
  }

  for (const e of [0, 1] as const) if (r.ends[e].closed) closeEnd(c, r, e, W);

  c.draw(CX, CZ, (o) => { if (!o.near) return; const R = rng(9); for (const [x, z, rad] of ROCKS) slabRock(o.fine(x, z), x, W - 0.04, z, rad * 1.7, R, W); });

  plant(c, new Garden(c), inTerrace);
}

function closeEnd(c: Creek, r: Run, e: 0 | 1, W: number) {
  r.ownEnd(e);
  const q = r.section(e ? r.len : 0), into = e ? -1 : 1, dx = q.st.nz * into, dz = -q.st.nx * into;
  const lo = -q.halves[0].o[RIM], hi = q.halves[1].o[RIM];
  const P = (d: number, back = 0): XZ => [q.st.x + q.st.nx * d - dx * back, q.st.z + q.st.nz * d - dz * back];
  const crest = (d: number) => Math.max(q.level + 0.4, c.grade(...P(d, 0.3))) + 0.12;
  const n = Math.ceil((hi - lo) / 1.5), ends: Post[] = [];
  for (let i = 0; i <= n; i++) { const d = lerp(lo, hi, i / n); ends.push({ p: P(d), foot: q.level - 0.4, top: crest(d) }); }
  const mouth = 1.7, lintel = Math.min(q.level + 1.3, crest(0) - 0.6);
  c.draw(q.st.x, q.st.z, (o) => {
    stoneWall(o, { posts: ends, side: e ? 1 : -1, water: W, seed: 50 + e, cap: 0.7, free: 0.3, core: true, skip: (x, z, y) => Math.abs((x - q.st.x) * q.st.nx + (z - q.st.z) * q.st.nz) < mouth + 0.3 && y < lintel + 0.25 });
    const at = (d: number, y: number, back = 0): P3 => { const p = P(d, back); return [p[0], y, p[1]]; };
    o.flat.paint('matte', 0x101010, 0.5, 0);
    quadB(o.flat, at(-mouth, q.level - 0.3, 0.08), at(mouth, q.level - 0.3, 0.08), at(mouth, lintel, 0.08), at(-mouth, lintel, 0.08), [dx, 0, dz], 0x101010, [0.5, 0.5, 0.5, 0.5]);
    o.mid.paint('concrete', 0xffffff, 0.9, 0.5);
    o.mid.strut(at(-mouth - 0.35, lintel + 0.15, -0.05), at(mouth + 0.35, lintel + 0.15, -0.05), 0.4, 0.35);
    for (const g of [-1, 1]) o.mid.strut(at(g * (mouth + 0.17), q.level - 0.4, -0.05), at(g * (mouth + 0.17), lintel, -0.05), 0.34, 0.38, 0, [dx, 0, dz]);
    if (o.near) { const f = o.fine(q.st.x, q.st.z); f.paint('rust', 0xffffff, 0.8, 0.5); for (let d = -mouth + 0.2; d < mouth - 0.1; d += 0.25) f.tube(at(d, q.level - 0.2, 0), at(d, lintel, 0), 0.018, 4); }
  });
}

function plant(c: Creek, G: Garden, inTerrace: (x: number, z: number) => boolean) {
  const r = c.run, R = G.R, bank = (x: number, side: Side) => r.bank(r.sAt('x', x), side);
  const LEAF: Kind[] = ['hosta', 'fern', 'hosta', 'hosta_pale', 'fern'];

  const cluster = (x: number, z: number, n: number, rad: number, ok: (x: number, z: number) => boolean) => {
    for (let i = 0, tries = 0; i < n && tries < n * 8; tries++) {
      const a = R() * 6.28, d = Math.sqrt(R()) * rad, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d * 0.6;
      if (!ok(px, pz) || Math.hypot(px - CX, pz - CZ) < RAD + 1.0 || Math.abs(px - CX) < NECK + 0.8 || G.list.some((p) => p.kind !== 'cover' && Math.hypot(p.x - px, p.z - pz) < 0.6)) continue;
      G.add(LEAF[Math.floor(R() * LEAF.length)], px, pz, 0.45 + R() * 0.25, { tall: 0.8 }); i++;
    }
  };
  const patch = (x: number, z: number, ok: (x: number, z: number) => boolean) => {
    for (let i = 0; i < 4; i++) {
      const a = i * 1.9 + R(), d = i ? 0.45 + R() * 0.3 : 0, px = x + Math.cos(a) * d * 1.3, pz = z + Math.sin(a) * d * 0.7, w = i ? 0.5 + R() * 0.35 : 1.0;
      if (ok(px, pz)) G.mat(px, pz, w, w * (0.7 + R() * 0.4), undefined, R() * 3);
    }
  };
  const inside = (ring: XZ[]) => (x: number, z: number) => [[0.4, 0], [-0.4, 0], [0, 0.4], [0, -0.4]].every(([u, v]) => inRing(ring, x + u, z + v));
  for (const i of [0, 1]) {
    const reach = Math.abs(CX - HUTS[i][0]) - NECK + 0.15;
    const ring = bed(c, [byHut(i, reach, -1.8), byHut(i, reach + 0.2, -3.4), byHut(i, reach + 0.1, -5.0), byHut(i, reach - 0.6, -5.55), byHut(i, 1.2, -5.6), byHut(i, -1.6, -5.5), byHut(i, -2.5, -3.6), byHut(i, -1.6, -1.6), byHut(i, 1.3, -1.5)]);
    const ok = inside(ring);
    for (const [a, b] of [[1.9, -3.6], [0.2, -2.9], [-1.3, -3.8]]) patch(...byHut(i, a, b), ok);
    cluster(...byHut(i, 0.3, -3.4), 10, 2.8, ok);
    G.add('fern', ...byHut(i, -1.9, 0.3), 0.65); G.add('hosta', ...byHut(i, -1.8, -0.9), 0.6);
  }
  for (const [x, z] of [[EXTRA[1][0], EXTRA[1][1]], [EXTRA[0][0], EXTRA[0][1]]]) {
    const dir = x < CX ? 1 : -1;
    const to = Math.abs(CX - x) - NECK + 0.15, lip = -429.95;
    const out = dir < 0 ? 1.6 : 0.1;
    const ring = bed(c, [[x - dir * 2.4, z - out * 0.6], [x - dir * 1.6, lip - out], [x + dir * 2.0, lip], [x + dir * (to - 0.6), lip], [x + dir * (to + 0.1), lip - 0.6], [x + dir * (to + 0.2), z - 0.2], [x + dir * (to - 0.6), z - 1.3], [x + dir * 0.5, z - 1.8], [x - dir * 1.6, z - 1.2]]);
    const inn = inside(ring), ok = (px: number, pz: number) => inn(px, pz) && pz < -430.7 && Math.hypot(px - x, pz - z) > 0.7;
    for (const [a, b] of [[-1.2, 0.6], [1.1, 1.0], [2.7, 0.2]]) patch(x + dir * a, z + b, ok);
    cluster(x + dir * 1.0, z + 0.6, 10, 3.2, ok);
  }

  for (const j of [3, 6]) {
    for (let x = 65.5; x < 79.6; x += 1.3) {
      const q = bank(x, 'left'), h = q.half, d0 = h.o[j] - q.shore, d1 = h.o[j === 3 ? 5 : 7] - q.shore, w = d1 - d0 - 0.55;
      if (w < 0.5) continue;
      const [px, py, pz] = q.at(d0 + 0.55 + w / 2);
      G.mat(px, pz, 1.5, w + 0.2, py);
      if (R() < 0.55) { const [ax, ay, az] = q.at(d0 + 0.7 + R() * (w - 0.3)); G.add(R() < 0.6 ? 'fern' : R() < 0.5 ? 'hosta' : 'fountain', ax, az, 0.6 + R() * 0.25, { y: ay }); }
      if (R() < 0.35) { const [ax, , az] = q.at(d0 + 0.25); G.add('trail', ax, az, 1.1, { y: h.y[j] + 0.02 }); }
    }
  }
  for (const [x, up, k] of [[47.6, 1.9, 0.5], [48.1, 1.75, 0.38]]) { const [px, , pz] = bank(x, 'left').at(-0.12); G.add('fern', px, pz, k, { y: WATER + up }); }
  for (const [x, z, k] of [[64.4, -422.6, 'fern'], [64.85, -422.35, 'fern'], [65.2, -421.9, 'hosta']] as [number, number, Kind][]) G.add(k, x, z, 0.8);
  for (const [x, d, k] of [[73.6, 1.0, 0.7], [74.2, 1.25, 0.8], [74.7, 0.95, 0.6], [74.0, 1.7, 0.55]]) {
    const [px, py, pz] = bank(x, 'right').at(d);
    if (!inTerrace(px, pz)) G.add('fountain', px, pz, k, { y: py });
  }
  G.done();
}

export const segment: Segment = {
  active: true,
  mode: 'lowered',
  blend: 2,
  guards: false,
  banks: [
    { side: 'left', mode: 'lowered', profile: northBank },
    { side: 'right', mode: 'lowered', profile: southBank },
    { side: 'both', mode: 'grade', profile: { edge: 'stone', bare: true } },
  ],
  water: {
    depth: 0.5, speed: 0.15,
    rocks: ROCKS.map(([x, z, r]) => ({ at: [x, z] as XZ, r, top: WATER + 0.1 })),
    covers: [{ outline: outline(), under: -2.65, top: -1.75 }],
  },
  build(c) {
    if (c.mode !== 'lowered') return;
    const b = c.bridge(BRIDGE);
    if (!b) return;
    c.clipWalls(16);
    const D = deckOf(c, b);
    channel(c, D);
    buildBridge(c, D);
    approaches(c, D);
    buildHuts(c, D);
    trees(c);
  },
};
