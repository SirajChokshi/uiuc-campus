
import { SIZE } from '../../../nature/realism/planting-grow.ts';
import type { V } from '../../infra/kit.ts';
import { L as GROUND } from '../../surfaces.ts';
import { Line, area, clamp, hashStr, lerp, noise, rng, smooth } from '../../util.ts';
import { FINISH, SHORE, RIM, quad as face4, surface, type Copy, type Creek, type Finish, type Kit, type Profile, type Run, type Segment, type Side, type Sink, type V3, type XZ } from '../kit/index.ts';

type R = () => number;
const pick = <T>(a: readonly T[], r: R) => a[Math.min(a.length - 1, Math.floor(r() * a.length))];
const jit = (r: R, a: number) => (r() * 2 - 1) * a;


interface Face { at(s: number, y: number, d: number): V; n(s: number): V }

function flatFace(a: XZ, t: XZ, n: XZ): Face {
  const N = [n[0], 0, n[1]];
  return { at: (s, y, d) => [a[0] + t[0] * s + n[0] * d, y, a[1] + t[1] * s + n[1] * d], n: () => N };
}

function lineFace(L: Line, side = 1): Face {
  const w = Math.min(0.7, L.len / 4);
  const dir = (s: number) => {
    const c = clamp(s, 0, L.len), [x, z] = L.at(c), a = L.at(Math.max(0, c - w)), b = L.at(Math.min(L.len, c + w));
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, tx = (b[0] - a[0]) / l, tz = (b[1] - a[1]) / l;
    return [x + tx * (s - c), z + tz * (s - c), -tz * side, tx * side];
  };
  return {
    at: (s, y, d) => { const q = dir(s); return [q[0] + q[2] * d, y, q[1] + q[3] * d]; },
    n: (s) => { const q = dir(s); return [q[2], 0, q[3]]; },
  };
}

function tri(k: Kit, a: number, b: number, c: number) {
  const p = k.pos, n = k.nor, A = a * 3, B = b * 3, C = c * 3;
  const ux = p[B] - p[A], uy = p[B + 1] - p[A + 1], uz = p[B + 2] - p[A + 2], vx = p[C] - p[A], vy = p[C + 1] - p[A + 1], vz = p[C + 2] - p[A + 2];
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  if (nx * nx + ny * ny + nz * nz < 1e-14) return;
  if (nx * (n[A] + n[B] + n[C]) + ny * (n[A + 1] + n[B + 1] + n[C + 1]) + nz * (n[A + 2] + n[B + 2] + n[C + 2]) >= 0) k.idx.push(a, b, c); else k.idx.push(a, c, b);
}
const quad = (k: Kit, a: number, b: number, c: number, d: number) => { tri(k, a, b, c); tri(k, a, c, d); };

function patch(k: Kit, F: Face, s0: number, s1: number, lo0: number, lo1: number, hi0: number, hi1: number, d: number, tint: number, kLo: number, kHi = kLo, uv = 1) {
  const v = (s: number, y: number, kk: number) => { const p = F.at(s, y, d), n = F.n(s); k.shade(tint, kk); return k.v(p[0], p[1], p[2], n[0], n[1], n[2], s * uv, y * uv); };
  quad(k, v(s0, lo0, kLo), v(s1, lo1, kLo), v(s1, hi1, kHi), v(s0, hi0, kHi));
}
function level(k: Kit, a: V, b: V, c: V, d: V, down = false) {
  const i = [a, b, c, d].map((p) => k.v(p[0], p[1], p[2], 0, down ? -1 : 1, 0, p[0], p[2]));
  quad(k, i[0], i[1], i[2], i[3]);
}

function clip(o: number[][], f: (p: number[]) => number): number[][] {
  const out: number[][] = [];
  for (let i = 0; i < o.length; i++) {
    const a = o[i], b = o[(i + 1) % o.length], fa = f(a), fb = f(b);
    if (fa >= 0) out.push(a);
    if ((fa >= 0) !== (fb >= 0)) { const t = fa / (fa - fb); out.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t)]); }
  }
  return out.filter((p, i) => { const q = out[(i + 1) % out.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.015; });
}
const areaOf = (o: number[][]) => { let a = 0; for (let i = 0; i < o.length; i++) { const p = o[i], q = o[(i + 1) % o.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };

function lengths(a: number, b: number, len: number, vary: number, r: R, first = 1): number[][] {
  const out: number[][] = [];
  for (let s = a; s < b - 0.02;) {
    let l = len * (1 + jit(r, vary)) * (out.length ? 1 : first);
    if (b - s - l < len * 0.45) l = b - s;
    out.push([s, s + l]); s += l;
  }
  return out;
}



interface Tone { layer: string; tint: number; k: number; wear: number }
interface Stone extends Tone {
  o: number[][];
  d: number; back: number;
  bev: number;
  rough: number;
  ao: number;
  q: number;
  open?: boolean;
}

const tinted = (k: Kit, base: number[], kk: number) => { k.c = [Math.min(255, base[0] * kk), Math.min(255, base[1] * kk), Math.min(255, base[2] * kk)]; };

function stone(k: Kit, F: Face, S: Stone, r: R) {
  const o = S.o, m = o.length, ar = areaOf(o);
  if (m < 3 || Math.abs(ar) < 2e-4) return;
  let cs = 0, cy = 0, y0 = Infinity, y1 = -Infinity;
  for (const p of o) { cs += p[0] / m; cy += p[1] / m; y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
  const sg = ar > 0 ? 1 : -1, H = Math.max(0.03, y1 - y0);
  const O = F.at(cs, cy, 0), N = F.n(cs), A = F.at(cs + 0.2, cy, 0), tl = Math.hypot(A[0] - O[0], A[2] - O[2]) || 1, tx = (A[0] - O[0]) / tl, tz = (A[2] - O[2]) / tl;
  k.paint(S.layer, S.tint, S.k, S.wear);
  const base = k.c, u0 = r() * 9, v0 = r() * 9, us = 1.1;
  const ts = jit(r, S.rough), ty = jit(r, S.rough * 1.3);
  const vert = (s: number, y: number, d: number, es: number, ey: number, en: number, kk: number, wrap = 0) => {
    const a = s - cs;
    tinted(k, base, kk);
    const nx = tx * es + N[0] * en, nz = tz * es + N[2] * en, l = Math.hypot(nx, ey, nz) || 1;
    return k.v(O[0] + tx * a + N[0] * d, y, O[2] + tz * a + N[2] * d, nx / l, ey / l, nz / l, u0 + (a + es * wrap) * us, v0 + (y - cy + ey * wrap) * us);
  };
  const E: number[][] = [];
  for (let i = 0; i < m; i++) { const a = o[i], b = o[(i + 1) % m], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1; E.push([(dy / l) * sg, (-dx / l) * sg]); }
  const C = o.map((_, i) => {
    const e0 = E[(i + m - 1) % m], e1 = E[i];
    const es = e0[0] + e1[0], ey = e0[1] + e1[1], l = Math.hypot(es, ey) || 1;
    return [es / l, ey / l, Math.min(1.45, 1 / Math.max(0.6, (es * e0[0] + ey * e0[1]) / l))];
  });
  const depth = (s: number, y: number) => S.d + (s - cs) * ts + (y - cy) * ty;
  const fr = o.map((p, i) => { const b = Math.min(H * 0.2, S.bev * (0.6 + r() * 0.8)) * C[i][2], s = p[0] - C[i][0] * b, y = p[1] - C[i][1] * b; return [s, y, depth(s, y)]; });
  const g = (y: number) => 0.86 + 0.18 * ((y - y0) / H);
  const lean = S.q ? 0.1 : 0.22;
  const front = fr.map((p, i) => vert(p[0], p[1], p[2], C[i][0] * lean - ts * 1.5, C[i][1] * lean - ty * 1.5, 1, g(p[1])));
  if (S.q > 1) {
    const s = cs + jit(r, 0.2), y = cy + jit(r, H * 0.2);
    const c = vert(s, y, depth(s, y) + 0.01 + r() * 0.025, jit(r, 0.3) - ts, jit(r, 0.3) - ty, 1, 1.03);
    for (let i = 0; i < m; i++) tri(k, c, front[i], front[(i + 1) % m]);
  } else for (let i = 1; i < m - 1; i++) tri(k, front[0], front[i], front[i + 1]);
  if (!S.q) {
    const rear = o.map((p, i) => vert(p[0], p[1], S.back, C[i][0], C[i][1], 0.7, S.ao * (C[i][1] > 0 ? 1.15 : 0.75), 0.04));
    for (let i = 0; i < m; i++) { if (S.open && E[i][1] < -0.7) continue; const j = (i + 1) % m; quad(k, front[i], front[j], rear[j], rear[i]); }
    k.c = base; return;
  }
  for (let i = 0; i < m; i++) {
    const j = (i + 1) % m, [es, ey] = E[i];
    if (S.open && ey < -0.7) continue;
    const lit = ey > 0.5 ? 1.08 : ey < -0.5 ? 0.55 : 0.82, w = Math.max(0.02, fr[i][2] - S.back);
    quad(k, vert(fr[i][0], fr[i][1], fr[i][2], es, ey, 0.55, lit), vert(fr[j][0], fr[j][1], fr[j][2], es, ey, 0.55, lit),
      vert(o[j][0], o[j][1], S.back, es, ey, 0.25, S.ao * lit, w), vert(o[i][0], o[i][1], S.back, es, ey, 0.25, S.ao * lit, w));
  }
  k.c = base;
}

function slab(k: Kit, c: V, X: V, N: V, hx: number, hy: number, hz: number, T: Tone, r: R, chip = 0.1, under = false) {
  const j = () => Math.min(hx, hz) * 0.35 * r() * r() * Math.min(1, chip * 8) + 0.008;
  const O = chip > 0.05
    ? [[-hx + j(), hz], [jit(r, hx * 0.5), hz + jit(r, chip * 0.35)], [hx - j(), hz + jit(r, chip * 0.15)], [hx, hz - j() - 0.01], [hx - j() * 0.4, -hz], [-hx + j() * 0.4, -hz + jit(r, chip * 0.2)], [-hx, hz - j() - 0.01]]
    : [[-hx + j(), hz], [hx - j(), hz], [hx, hz - j()], [hx, -hz + j()], [hx - j(), -hz], [-hx + j(), -hz], [-hx, -hz + j()], [-hx, hz - j()]];
  k.paint(T.layer, T.tint, T.k, T.wear);
  const base = k.c, u0 = r() * 9, v0 = r() * 9, tilt = jit(r, chip * 0.15), roll = jit(r, chip * 0.2);
  const P = (u: number, y: number, w: number, ex: number, ez: number, up: number, kk: number) => {
    const nx = X[0] * ex + N[0] * ez, nz = X[2] * ex + N[2] * ez, l = Math.hypot(nx, up, nz);
    tinted(k, base, kk);
    return k.v(c[0] + X[0] * u + N[0] * w, c[1] + y + u * tilt + w * roll, c[2] + X[2] * u + N[2] * w, nx / l, up / l, nz / l, u0 + u + ex * (hy - y), v0 + w + ez * (hy - y));
  };
  const inset = O.map((q) => [q[0] - Math.sign(q[0]) * 0.015, q[1] - Math.sign(q[1]) * 0.02]);
  const top = inset.map((q) => P(q[0], hy, q[1], -tilt, -roll, 1, 1));
  for (let i = 1; i < O.length - 1; i++) tri(k, top[0], top[i], top[i + 1]);
  for (let i = 0; i < O.length; i++) {
    const n = (i + 1) % O.length, a = O[i], b = O[n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    let ex = (b[1] - a[1]) / l, ez = -(b[0] - a[0]) / l;
    if (ex * (a[0] + b[0]) + ez * (a[1] + b[1]) < 0) { ex = -ex; ez = -ez; }
    quad(k, P(inset[i][0], hy, inset[i][1], ex, ez, 0.6, 0.98), P(inset[n][0], hy, inset[n][1], ex, ez, 0.6, 0.98), P(b[0], -hy, b[1], ex, ez, 0.15, 0.62), P(a[0], -hy, a[1], ex, ez, 0.15, 0.62));
  }
  if (under) {
    const lo = O.map((q) => P(q[0], -hy, q[1], 0, 0, -1, 0.5));
    for (let i = 1; i < O.length - 1; i++) tri(k, lo[0], lo[i], lo[i + 1]);
  }
  k.c = base;
}


const PALE = [0xf4f3f0, 0xfaf6f0, 0xeceeef, 0xf6f2ec, 0xfbf4ea, 0xe8e8e8];
const GREY = [0xf0ece4, 0xe2e2e0, 0xf4ecdc, 0xd8d8d6, 0xeae4d8, 0xf2eee6, 0xdcd6ca];

function pale(r: R, dim = 1): Tone { return { layer: 'rockface', tint: pick(PALE, r), k: Math.min(1.98, lerp(1.4, 1.8, r()) * dim), wear: 0.1 }; }

function grey(r: R, s: number, y: number, water: number, seed = 0): Tone {
  const wet = 1 - smooth(water - 0.05, water + 0.5 + noise(s * 0.6, 2.3, seed) * 0.6, y);
  const moss = smooth(0.5, 0.75, noise(s * 0.5, y * 1.1, 17 + seed)) * (1 - smooth(water + 0.2, water + 1.6, y));
  const broad = 0.88 + 0.24 * noise(s * 0.3, y * 0.5, 29 + seed);
  const v = r(), k = (v > 0.88 ? 1.4 + r() * 0.3 : v < 0.14 ? 0.62 + r() * 0.14 : lerp(0.85, 1.25, r())) * broad * lerp(1, 0.6, wet);
  return { layer: 'rockface', tint: moss > 0.45 ? 0xc4ccaa : wet > 0.45 ? 0xc8c4b0 : pick(GREY, r), k, wear: clamp(0.25 + wet * 0.5, 0, 1) };
}

interface Lay {
  y0: number; y1: number;
  lo(s: number): number; hi(s: number): number;
}

function ashlar(k: Kit, F: Face, s0: number, s1: number, L: Lay, r: R, water: number, len = 0.4, cut?: (o: number[][]) => number[][], skip?: (a: number, b: number, y0: number, y1: number) => boolean, q = 0) {
  let y = L.y1, row = 0;
  while (y > L.y0 + 0.03) {
    let h = 0.1 + r() * 0.09 + (r() < 0.12 ? 0.05 : 0);
    if (y - h < L.y0 + 0.06) h = y - L.y0;
    const a = y - h;
    for (const [u, v] of lengths(s0, s1, len * (0.75 + h * 2.4), 0.55, r, row % 2 ? 0.5 : 1.1)) {
      if (skip?.(u, v, a, y)) continue;
      const parts: number[][] = [];
      const roll = r();
      if (h > 0.17 && roll < 0.3) { const m = a + h * (0.4 + r() * 0.2); parts.push([u, v, a, m], [u, v, m, y]); }
      else if (roll > 0.88 && v - u > 0.35) { const m = lerp(u, v, 0.3 + r() * 0.4); parts.push([u, m, a, y], [m, v, a, y]); }
      else parts.push([u, v, a, y]);
      for (const [p, w, b0, b1] of parts) {
        const j = 0.006, e = () => jit(r, 0.008);
        let o = [[p + j + r() * 0.008, b0 + j + e()], [w - j, b0 + j + e()], [w - j - r() * 0.012, b1 - j + e()], [p + j, b1 - j + e()]];
        o = clip(clip(o, (t) => L.hi(t[0]) - t[1]), (t) => t[1] - L.lo(t[0]));
        if (cut && o.length > 2) o = cut(o);
        if (o.length < 3 || Math.abs(areaOf(o)) < 0.003) continue;
        const wet = 1 - smooth(water, water + 1.0, b0);
        const stain = smooth(0.62, 0.85, noise(p * 1.3, 3.1, 5)) * smooth(L.y1 - 1.6, L.y1 - 0.1, b0) * 0.25;
        const T = pale(r, (1 - stain) * lerp(1, 0.55, wet));
        if (wet > 0.4) T.tint = 0xd4d2c0;
        T.wear = 0.1 + wet * 0.6 + stain;
        stone(k, F, { ...T, o, d: r() * 0.016, back: -0.025, bev: 0.012, rough: 0.08, ao: 0.62, q, open: b0 < water + 1.6 || water < -50 }, r);
      }
    }
    y = a; row++;
  }
}


interface Span {
  c: XZ; t: XZ;
  hw: number; th: number;
  s0: number; s1: number;
  d0: number; d1: number;
  half: number;
  water: number;
  deck(s: number): number;
  road(s: number, w: number): number;
  ground: [number, number];
  buried(side: number, s: number): number;
}
const PARAPET = 0.92, CAPB = 0.1, L_CONCRETE = GROUND.concrete, L_ASPHALT = GROUND.asphalt;

function archOf(B: Span) {
  const mid = B.deck(0), clear = mid - B.water;
  const crown = mid - clamp(clear * 0.15, 0.3, 0.55);
  const rise = clamp((crown - B.water) * 0.52, 0.4, 1.5), spring = crown - rise;
  const a = B.half, R = (a * a + rise * rise) / (2 * rise), cy = crown - R, sweep = Math.asin(a / R), L = 2 * sweep * R, n = 24;
  const ang = (u: number) => -sweep + clamp(u, 0, L) / R;
  const at = (u: number) => { const q = ang(u); return [R * Math.sin(q), cy + R * Math.cos(q)]; };
  const nrm = (u: number) => { const q = ang(u); return [Math.sin(q), Math.cos(q)]; };
  const soffit = (s: number) => cy + Math.sqrt(Math.max(0, R * R - s * s));
  const pts: number[][] = [];
  for (let i = 0; i <= n; i++) pts.push(at((L * i) / n));
  return { crown, spring, rise, pts, L, at, nrm, soffit, R, cy, ring: 0.3 };
}

function drawDeck(o: Sink, B: Span, P: (s: number, w: number, y: number) => V) {
  const g = o.world.g, lift = o.lod ? 0.04 : 0.006, w = B.hw + 0.03;
  const n = o.lod ? 2 : 12, across = o.lod ? [-w, w] : [-w, -w + 0.22, -w + 0.7, -1.2, 0, 1.2, w - 0.7, w - 0.22, w];
  const tone = [0.55, 0.82, 1.08, 1.0, 1.1, 1.0, 1.08, 0.82, 0.55];
  const along = Array.from({ length: n + 1 }, (_, i) => lerp(B.d0, B.d1, i / n));
  const strip = (rows: number[][]) => { for (let i = 1; i < rows.length; i++) for (let j = 1; j < across.length; j++) { g.up(rows[i - 1][j - 1], rows[i][j - 1], rows[i][j]); g.up(rows[i - 1][j - 1], rows[i][j], rows[i - 1][j]); } };
  strip(along.map((s) => across.map((x, j) => {
    const p = P(s, x, B.deck(s) + lift);
    g.use(L_CONCRETE, 0xf4f2ee, o.lod ? 1.1 : tone[j] * (0.93 + 0.14 * noise(s * 0.7, x * 0.9, 8)), 7);
    return g.v(p[0], p[1], p[2], 0, 1, 0, x + 2, s - B.d0);
  })));
  if (o.lod) return;
  g.use(L_ASPHALT, 0xffffff, 0.92, 5);
  strip([0, 0.5, 1].map((t) => across.map((x) => {
    const s = B.d1 + 0.8 * t, road = B.road(s, x), p = P(s, x, Math.max(road, lerp(B.deck(B.d1), road, t)) + lerp(lift, -0.015, t));
    return g.v(p[0], p[1], p[2], 0, 1, 0, p[0], p[2]);
  })));
}

function drawBridge(o: Sink, B: Span) {
  const A = archOf(B), X: XZ = [-B.t[1], B.t[0]], W = B.hw + B.th, foot = B.water - 0.8;
  const P = (s: number, w: number, y: number): V => [B.c[0] + B.t[0] * s + X[0] * w, y, B.c[1] + B.t[1] * s + X[1] * w];
  const top = (s: number) => B.deck(s) + PARAPET;
  const fine = o.near, big = o.big, det = fine ? o.fine(B.c[0], B.c[1]) : o.mid;
  const N = A.pts.length - 1, step = o.lod ? 4 : 1;
  const idx: number[] = [];
  for (let i = 0; i <= N; i += step) idx.push(i);
  const inner = idx.map((i) => A.pts[i]);
  const outer = idx.map((i) => { const m = A.nrm((A.L * i) / N), p = A.pts[i]; return [p[0] + m[0] * A.ring, p[1] + m[1] * A.ring]; });
  drawDeck(o, B, P);

  const cols = o.lod ? [-W, W] : [-W, -W + 0.7, -W * 0.5, 0, W * 0.5, W - 0.7, W];
  big.paint('concrete', 0xffffff, 1, 0.5);
  const vault = (prof: number[][]) => {
    let run = 0;
    const grid = prof.map((p, i) => {
      if (i) run += Math.hypot(p[0] - prof[i - 1][0], p[1] - prof[i - 1][1]);
      const a = prof[Math.max(0, i - 1)], b = prof[Math.min(prof.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ns = (b[1] - a[1]) / l, ny = -(b[0] - a[0]) / l;
      return cols.map((w) => {
        const q = P(p[0], w, p[1]), deep = o.lod ? 0.5 : smooth(W, W * 0.4, Math.abs(w)), wet = 1 - smooth(B.water, B.water + 0.9, p[1]);
        big.shade(wet > 0.5 ? 0xc4c2b0 : 0xf0ece4, lerp(1.15, 0.62, deep) * lerp(1, 0.6, wet) * (0.92 + 0.16 * noise(w * 1.3, run * 0.8, 3)));
        return big.v(q[0], q[1], q[2], B.t[0] * ns, ny, B.t[1] * ns, w, run);
      });
    });
    for (let i = 1; i < grid.length; i++) for (let j = 1; j < cols.length; j++) quad(big, grid[i - 1][j - 1], grid[i - 1][j], grid[i][j], grid[i][j - 1]);
  };
  const jamb = o.lod ? [foot, A.spring] : [foot, B.water + 0.3, B.water + 0.9, A.spring];
  vault(jamb.map((y) => [-B.half, y])); vault(inner); vault([...jamb].reverse().map((y) => [B.half, y]));
  if (fine) {
    det.paint('concrete', 0x8a867e, 0.5, 0.5);
    for (const w of [-W * 0.55, 0, W * 0.55]) for (let i = 1; i < inner.length; i++) {
      const q = [inner[i - 1], inner[i]].map((p) => { const l = Math.hypot(p[0], p[1] - A.cy), f = (l - 0.006) / l; return [p[0] * f, A.cy + (p[1] - A.cy) * f]; });
      const vs = [[q[0], w - 0.015], [q[1], w - 0.015], [q[1], w + 0.015], [q[0], w + 0.015]].map(([p, x]) => { const [s, y] = p as number[], c = P(s, x as number, y); return det.v(c[0], c[1], c[2], (-B.t[0] * s) / A.R, (A.cy - y) / A.R, (-B.t[1] * s) / A.R, x as number, s); });
      quad(det, vs[0], vs[1], vs[2], vs[3]);
    }
  }

  const back = fine ? -0.03 : 0, bt = 0xf0f0f0, bk = 1.2, uvk = 1.6;
  const skin = (F: Face, s0: number, s1: number, lo0: number, lo1: number, hi0: number, hi1: number, kk = 1) => {
    big.paint('stone', bt, bk, 0.25); patch(big, F, s0, s1, lo0, lo1, hi0, hi1, back, bt, bk * kk * 0.9, bk * kk, uvk);
    if (fine) { det.paint('tinted', 0x9c9890, 0.8, 0.3); patch(det, F, s0, s1, lo0, lo1, hi0, hi1, back + 0.008, 0x9c9890, 0.75 * kk, 0.85 * kk); }
  };
  const last = outer.length - 1, e0 = outer[0][0], e1 = outer[last][0];

  for (const side of [-1, 1]) {
    const n: XZ = [X[0] * side, X[1] * side], at = (w: number): XZ => [B.c[0] + n[0] * w, B.c[1] + n[1] * w];
    const out = flatFace(at(W), B.t, n), inn = flatFace(at(B.hw), B.t, [-n[0], -n[1]]);
    const r = rng(911 + side), lid = fine ? 0.05 : 0;
    skin(out, B.s0, e0, foot, foot, top(B.s0) - lid, top(e0) - lid);
    skin(out, e1, B.s1, foot, foot, top(e1) - lid, top(B.s1) - lid);
    skin(out, e0, -B.half, foot, foot, outer[0][1], A.spring, 0.9);
    skin(out, B.half, e1, foot, foot, A.spring, outer[last][1], 0.9);
    for (let i = 1; i < outer.length; i++) { const a = outer[i - 1], b = outer[i]; skin(out, a[0], b[0], a[1] - 0.01, b[1] - 0.01, top(a[0]) - lid, top(b[0]) - lid); }
    const spans = lengths(B.s0, B.s1, o.lod ? 20 : 3.2, 0, r);
    for (const [a, b] of spans) skin(inn, a, b, B.deck(a) - 0.15, B.deck(b) - 0.15, top(a) - lid, top(b) - lid);
    for (const [k, d] of fine ? [[big, back], [det, back + 0.008]] as [Kit, number][] : [[big, back]] as [Kit, number][]) {
      if (k === big) k.paint('rockface', 0xf4f4f4, 1.75, 0.2); else k.paint('tinted', 0x9c9890, 0.8, 0.3);
      for (let i = 1; i < outer.length; i++) {
        const vs = [inner[i - 1], inner[i], outer[i], outer[i - 1]].map((p) => { const w = out.at(p[0], p[1], d); return k.v(w[0], w[1], w[2], n[0], 0, n[1], p[0], p[1]); });
        quad(k, vs[0], vs[1], vs[2], vs[3]);
      }
    }
    big.paint('rockface', 0xf4f2ee, fine ? 1.3 : 1.7, 0.2);
    for (const [a, b] of spans) level(big, P(a, side * B.hw, top(a) - lid), P(b, side * B.hw, top(b) - lid), P(b, side * W, top(b) - lid), P(a, side * W, top(a) - lid));

    for (const e of [0, 1]) {
      const s = e ? B.s1 : B.s0, g = e ? 1 : -1, c = P(s, side * B.hw, 0), E = flatFace([c[0], c[2]], n, [B.t[0] * g, B.t[1] * g]);
      const lo = Math.min(B.ground[e], B.deck(s)) - 0.3;
      skin(E, 0, B.th, foot, foot, top(s) - lid, top(s) - lid);
      if (!fine) continue;
      let y = top(s) - CAPB, row = 0;
      while (y > lo) {
        const h = 0.13 + r() * 0.07, a = y - h, m = B.th * (row % 2 ? 0.62 : 0.38) + jit(r, 0.04);
        for (const [u, v] of row % 3 === 2 ? [[-0.02, B.th + 0.02]] : [[-0.02, m], [m, B.th + 0.02]]) {
          stone(det, E, { ...pale(r), o: [[u + 0.005, a + 0.006], [v - 0.005, a + 0.006], [v - 0.008, y - 0.006], [u + 0.008, y - 0.006]], d: 0.01 + r() * 0.012, back: -0.06, bev: 0.014, rough: 0.06, ao: 0.62, q: 1, open: true }, r);
        }
        y = a; row++;
      }
    }
    if (!fine) continue;

    const cnt = Math.round(A.L / 0.24);
    for (let i = 0; i < cnt; i++) {
      const u0 = (A.L * i) / cnt + 0.006, u1 = (A.L * (i + 1)) / cnt - 0.006, grow = A.ring * (0.96 + r() * 0.12);
      const i0 = A.at(u0), i1 = A.at(u1), m0 = A.nrm(u0), m1 = A.nrm(u1);
      stone(det, out, { ...pale(r, 1.08), o: [i0, i1, [i1[0] + m1[0] * grow, i1[1] + m1[1] * grow], [i0[0] + m0[0] * grow, i0[1] + m0[1] * grow]], d: 0.03 + r() * 0.012, back: -0.3, bev: 0.014, rough: 0.04, ao: 0.6, q: 1 }, r);
    }
    const cut = (ol: number[][]) => {
      let cs = 0, cy = 0;
      for (const p of ol) { cs += p[0] / ol.length; cy += p[1] / ol.length; }
      if (cs < e0 - 0.8 || cs > e1 + 0.8 || cy > A.crown + A.ring + 0.3) return ol;
      const sg = cs < 0 ? -1 : 1;
      if (cy < A.spring) return clip(ol, (p) => (p[0] * sg) - B.half);
      const l = Math.hypot(cs, cy - A.cy), ms = cs / l, my = (cy - A.cy) / l, m0 = A.nrm(0);
      if (Math.abs(ms) > Math.abs(m0[0]) && cy < outer[0][1]) return clip(ol, (p) => (p[0] * sg) - B.half);
      return clip(ol, (v) => v[0] * ms + (v[1] - A.cy) * my - A.R - A.ring * 0.93);
    };
    const lo = B.water - 0.25, hi = Math.max(top(B.s0), top(B.s1)) - CAPB;
    ashlar(det, out, B.s0 - 0.01, B.s1 + 0.01, { y0: lo, y1: hi, lo: () => lo, hi: (s) => top(s) - CAPB }, r, B.water, 0.5, cut,
      (a, b, _y0, y1) => (a > -B.half && b < B.half && y1 < Math.min(A.soffit(a), A.soffit(b)) + A.ring * 0.8) || y1 < Math.min(B.buried(side, a), B.buried(side, b)) - 0.15);
    ashlar(det, inn, B.s0 - 0.01, B.s1 + 0.01, { y0: Math.min(B.deck(B.s0), B.deck(B.s1)) - 0.03, y1: hi, lo: (s) => B.deck(s) - 0.03, hi: (s) => top(s) - CAPB }, r, -99, 0.44, undefined, undefined, 1);
    for (const [a, b] of lengths(B.s0 - 0.03, B.s1 + 0.03, 0.9, 0.3, r)) {
      const m = (a + b) / 2;
      slab(det, P(m, side * (B.hw + B.th / 2), top(m) - CAPB / 2 + jit(r, 0.004)), [B.t[0], 0, B.t[1]], [n[0], 0, n[1]], (b - a) / 2 - 0.004, CAPB / 2, B.th / 2 + 0.03 + r() * 0.008, pale(r, 0.95), r, 0.03);
    }
  }
}



interface Wall {
  id: string;
  line: Line;
  top(s: number): number; foot(s: number): number;
  depth: number;
  water: number;
  ends?: [boolean, boolean];
  lean?: number;
  stepped?: boolean;
  scale?: number;
  ragged?: number;
}
const CAP = 0.14, CORE = 0.16;

function ledge(k: Kit, F: Face, a: number, b: number, y0: number, y1: number, out: number, back: number, T: Tone, r: R, cap = false, rise = 0) {
  const A = F.at(a, 0, 0), Z = F.at(b, 0, 0), len = Math.hypot(Z[0] - A[0], Z[2] - A[2]), h = y1 - y0;
  if (len < 0.08 || h < 0.04) return;
  const tx = (Z[0] - A[0]) / len, tz = (Z[2] - A[2]) / len, nx = -tz, nz = tx;
  const ox = (A[0] + Z[0]) / 2, oz = (A[2] + Z[2]) / 2, hl = len / 2, rough = cap ? 0.4 : 1;
  k.paint(T.layer, T.tint, T.k, T.wear);
  const base = k.c, u0 = r() * 9, v0 = r() * 9, slope = rise / len + jit(r, 0.025 * rough);
  const V = (u: number, y: number, d: number, eu: number, ey: number, en: number, kk: number) => {
    tinted(k, base, kk);
    const l = Math.hypot(eu, ey, en) || 1;
    return k.v(ox + tx * u + nx * d, y0 + y + u * slope, oz + tz * u + nz * d, (tx * eu + nx * en) / l, ey / l, (tz * eu + nz * en) / l, u0 + u + d * 0.8, v0 + y * 1.3 + d * 0.8);
  };
  const cols = len > 1.5 ? 3 : len > 0.55 ? 2 : 1, skew = jit(r, cap ? 0.05 : 0.14), lean = jit(r, 0.035 * rough), bev = Math.min(0.025, h * 0.14) * (0.5 + r());
  const C: number[][] = [];
  for (let i = 0; i <= cols; i++) {
    const end = i === 0 || i === cols, inward = i === 0 ? 1 : i === cols ? -1 : 0;
    const u = -hl + (len * i) / cols + (end ? 0 : (jit(r, 0.28) * len) / cols);
    const chip = end ? Math.min(len * 0.2, r() * r() * 0.16 * rough + 0.01) : 0, upper = r() < 0.6;
    C.push([
      u + inward * (upper ? chip * 0.15 : chip), u + inward * (upper ? chip : chip * 0.15),
      end ? r() * h * 0.16 * rough : r() * 0.015 * rough,
      h - (end ? r() * h * 0.22 * rough : r() * 0.035 * rough),
      out + skew * u + (end ? -r() * 0.08 * rough : jit(r, 0.05) * rough),
    ]);
  }
  for (let i = 0; i < cols; i++) {
    const p = C[i], q = C[i + 1], du = q[0] - p[0] || 1;
    const turn = clamp((-(q[4] - p[4]) / du) * 1.5, -0.7, 0.7) + jit(r, 0.14), pitch = clamp((-lean / h) * 2.2, -0.4, 0.4) + jit(r, 0.12), g = 0.92 + r() * 0.16;
    quad(k, V(p[0], p[2], p[4] - lean, turn, pitch - 0.15, 1, 0.66 * g), V(q[0], q[2], q[4] - lean, turn, pitch - 0.15, 1, 0.66 * g),
      V(q[1], q[3] - bev, q[4] + lean, turn, pitch + 0.12, 1, 1.05 * g), V(p[1], p[3] - bev, p[4] + lean, turn, pitch + 0.12, 1, 1.05 * g));
    const ua = i === 0 ? -hl : p[1], ub = i === cols - 1 ? hl : q[1];
    quad(k, V(p[1], p[3] - bev, p[4] + lean, turn * 0.4, 0.7, 0.7, 1.06 * g), V(q[1], q[3] - bev, q[4] + lean, turn * 0.4, 0.7, 0.7, 1.06 * g),
      V(q[1], q[3], q[4] - bev, turn * 0.2, 1, 0.25, 1.05), V(p[1], p[3], p[4] - bev, turn * 0.2, 1, 0.25, 1.05));
    quad(k, V(p[1], p[3], p[4] - bev, 0, 1, 0, 1.05), V(q[1], q[3], q[4] - bev, 0, 1, 0, 1.05),
      V(ub, cap ? h : q[3], back, 0, 1, 0, cap ? 0.95 : 0.3), V(ua, cap ? h : p[3], back, 0, 1, 0, cap ? 0.95 : 0.3));
    if (out > 0.07 || (cap && out > 0.05)) quad(k, V(ua, p[2], back, 0, -1, 0.1, 0.25), V(ub, q[2], back, 0, -1, 0.1, 0.25), V(q[0], q[2], q[4] - lean, 0, -1, 0.3, 0.45), V(p[0], p[2], p[4] - lean, 0, -1, 0.3, 0.45));
  }
  for (const e of [0, 1]) {
    const c = C[e ? cols : 0], s = e ? 1 : -1, u = s * hl;
    quad(k, V(c[0], c[2], c[4] - lean, s, 0, 0.35, 0.6), V(u, c[2], back, s, 0, 0.05, 0.25), V(u, cap ? h : c[3], back, s, 0, 0.05, 0.35), V(c[1], c[3] - bev * 0.4, c[4] + lean * 0.5, s, 0.1, 0.35, 0.85));
  }
  if (cap) quad(k, V(-hl, -0.15, back, 0, 0, -1, 0.5), V(hl, -0.15, back, 0, 0, -1, 0.5), V(hl, h, back, 0, 0.3, -1, 0.9), V(-hl, h, back, 0, 0.3, -1, 0.9));
  k.c = base;
}

function courses(kit: (s: number) => Kit, F: Face, s0: number, s1: number, L: Lay, water: number, r: R, seed: number, lean = 0.03, scale = 1, curved = false) {
  let y = L.y0, row = 0;
  const lay = (u: number, v: number, a: number, b: number, shift: number) => {
    const m = (u + v) / 2, t0 = L.hi(u + 0.03), t1 = L.hi(v - 0.03), top = Math.min(t0, t1), foot = Math.min(L.lo(u), L.lo(v));
    if (Math.abs(t0 - t1) > 0.1 && b > top - 0.09 && v - u > 0.4) {
      let p = u + 0.03, q = v - 0.03;
      for (let i = 0; i < 6; i++) { const h = (p + q) / 2; if (Math.abs(L.hi(h) - t0) < Math.abs(L.hi(h) - t1)) p = h; else q = h; }
      if (q - u > 0.12 && v - q > 0.12) { lay(u, q, a, b, shift); lay(q, v, a, b, shift); return; }
    }
    if (b < foot - 0.05 || top - a < 0.06) return;
    if (top - b < 0.09) b = top + 0.03;
    const q = r(), out = shift + (q < 0.18 ? 0.09 + r() * 0.09 : q < 0.32 ? -0.06 + r() * 0.04 : r() * 0.07) + lean * Math.min(3, Math.max(0, top - a));
    const gap = r() < 0.2 ? 0.02 + r() * 0.03 : 0.006;
    ledge(kit(m), F, u + gap, v - gap, a, b - 0.012, out, -CORE - 0.04, grey(r, m, (a + b) / 2, water, seed), r);
  };
  const long = (curved ? 1.2 : 1.5) * scale;
  while (y < L.y1 - 0.05) {
    const band = (0.36 + r() * 0.14) * scale;
    for (const [u, v] of lengths(s0, s1, 3.2 * scale, 0.45, r, row % 2 ? 0.6 : 1.1)) {
      const q = r(), cuts = q < 0.1 ? [0, 1] : q < 0.28 ? [0, 0.3 + r() * 0.08, 0.62 + r() * 0.1, 1] : [0, 0.36 + r() * 0.28, 1];
      for (let i = 1; i < cuts.length; i++) {
        const a = y + band * cuts[i - 1], b = y + band * cuts[i], shift = jit(r, 0.02);
        for (const [p, w] of lengths(u, v, long * (0.6 + (b - a) * 2.2), 0.6, r, 0.5 + r() * 0.7)) {
          if (b - a > 0.26 && r() < 0.45) { const m = lerp(a, b, 0.4 + r() * 0.2); lay(p, w, a, m, shift); lay(p, w, m, b, shift); }
          else lay(p, w, a, b, shift);
        }
      }
    }
    y += band; row++;
  }
}

function capsOf(w: Wall, r: R): number[][] {
  return lengths(0, w.line.len, w.stepped ? 1.25 : 1.45, 0.6, r).map(([u, v]) => {
    const m = (u + v) / 2;
    let t = w.top(m);
    if (w.stepped) t = Math.round((Math.max(w.top(u), t, w.top(v)) + 0.02) / 0.2) * 0.2;
    return [u, v, t];
  });
}

function drawWall(o: Sink, w: Wall) {
  const L = w.line, len = L.len, F = lineFace(L, 1), B = lineFace(L, -1), seed = hashStr(w.id) & 0xffff, r = rng(seed);
  const D = w.depth, caps = capsOf(w, r);
  const capAt = (s: number) => { for (const c of caps) if (s <= c[1]) return c[2]; return caps[caps.length - 1][2]; };
  const fine = o.near, big = o.big;
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i <= 40; i++) { const s = (len * i) / 40; lo = Math.min(lo, w.foot(s)); hi = Math.max(hi, capAt(s)); }
  const inset = fine ? CORE : 0.02, lid = fine ? 0.07 : 0, uv = 1.1;
  const tint = 0xe0dcd4, k0 = 0.6, k1 = 0.85;
  const kit = (s: number) => { const p = L.at(clamp(s, 0, len)); return o.fine(p[0], p[1]); };
  const body = (G: Face, a: number, b: number, l0: number, l1: number, t0: number, t1: number, d: number, s: number, dark = true) => {
    big.paint('stone', tint, k1, 0.5); patch(big, G, a, b, l0, l1, t0, t1, d, tint, k0, k1, uv);
    if (fine && dark) { const k = kit(s); k.paint('rockface', 0xc8c0b0, 0.22, 0.5); patch(k, G, a, b, l0, l1, t0, t1, d + 0.01, 0xc8c0b0, 0.18, 0.26); }
  };
  const pieces: number[][] = [];
  if (o.lod) { const n = Math.max(1, Math.ceil(len / 5)); for (let i = 0; i < n; i++) { const a = (len * i) / n, b = (len * (i + 1)) / n; pieces.push([a, b, w.top(a), w.top(b)]); } }
  else for (const [a, b, t] of caps) pieces.push([a, b, w.stepped ? t : w.top(a), w.stepped ? t : w.top(b)]);
  pieces.forEach(([a, b, ta, tb], i) => {
    ta -= lid; tb -= lid;
    const db = D - (fine ? 0.1 : 0);
    body(F, a, b, Math.min(w.foot(a), ta) - 0.6, Math.min(w.foot(b), tb) - 0.6, ta, tb, -inset, (a + b) / 2);
    body(B, a, b, ta - 0.8, tb - 0.8, ta, tb, db, a, false);
    big.paint('rockface', 0xe8e4dc, fine ? 0.7 : 1.15, 0.4);
    level(big, F.at(a, ta, -inset), F.at(b, tb, -inset), F.at(b, tb, -db), F.at(a, ta, -db));
    const nx = pieces[i + 1];
    if (nx && Math.abs(nx[2] - lid - tb) > 0.02) {
      const up = Math.max(tb, nx[2] - lid), dn = Math.min(tb, nx[2] - lid) - 0.1, N = F.n(b), sg = tb > nx[2] - lid ? 1 : -1;
      big.paint('rockface', 0xe0dcd4, 0.9, 0.4);
      face4(big, [F.at(b, dn, -inset), F.at(b, dn, -db), F.at(b, up, -db), F.at(b, up, -inset)], [N[2] * sg, 0, -N[0] * sg], [[0, dn], [D, dn], [D, up], [0, up]]);
    }
  });
  for (const e of [0, 1]) {
    if (!w.ends?.[e]) continue;
    const s = e ? len : 0, N = F.n(s), c = F.at(s, 0, 0), t: XZ = e ? [N[2], -N[0]] : [-N[2], N[0]];
    const E = e ? flatFace([c[0], c[2]], [-N[0], -N[2]], t) : flatFace([c[0] - N[0] * D, c[2] - N[2] * D], [N[0], N[2]], t), f = w.foot(s), T = capAt(s);
    body(E, e ? inset : 0, e ? D : D - inset, f - 0.6, f - 0.6, T - lid, T - lid, fine ? -0.12 : 0, s);
    if (fine) courses(() => kit(s), E, 0.02, D, { y0: f - 0.15, y1: T - CAP, lo: () => f, hi: () => T - CAP }, w.water, r, seed, 0, 0.8);
  }
  if (!fine) return;
  const p0 = F.n(0), p1 = F.n(len), curved = p0[0] * p1[0] + p0[2] * p1[2] < 0.9;
  const under = (s: number) => (w.stepped ? capAt(s) : w.top(s)) - CAP + 0.03;
  courses(kit, F, 0, len, { y0: Math.floor((lo - 0.1) / 0.2) * 0.2, y1: hi - CAP + 0.02, lo: w.foot, hi: under }, w.water, r, seed, w.lean ?? 0.03, w.scale ?? 1, curved);
  for (const [u, v, t0] of caps) {
    const m = (u + v) / 2, ta = w.stepped ? t0 : w.top(u), tb = w.stepped ? t0 : w.top(v), rg = w.ragged ?? 1, t = (ta + tb) / 2 + jit(r, 0.01 * rg);
    if (t - w.foot(m) < 0.02) continue;
    const T = grey(r, m, t + 2, w.water, seed);
    T.k = clamp(T.k * 1.05, 0.9, 1.45);
    ledge(kit(m), F, u + 0.006 * rg, v - 0.006 * rg, t - CAP - r() * 0.04, t, 0.05 + r() * 0.08 * Math.min(rg, 1.5), -D - jit(r, 0.06 * rg), T, r, true, tb - ta);
  }
}

function cobble(k: Kit, r: R, x: number, y: number, z: number, size: number, flat = 0.5) {
  k.paint('rockface', pick(GREY, r), 0.7 + r() * 0.4, 0.6);
  const base = k.c, n = 6, a0 = r() * 6.283, asp = 0.6 + r() * 0.3, H = size * flat, ca = Math.cos(a0), sa = Math.sin(a0);
  const rad = Array.from({ length: n }, () => 0.8 + r() * 0.35);
  const ring = (f: number, h: number, up: number, kk: number) => rad.map((q, i) => {
    const a = (i / n) * 6.283, u = Math.cos(a), v = Math.sin(a), dx = u * ca - v * sa * asp, dz = u * sa + v * ca * asp, l = Math.hypot(1, up);
    tinted(k, base, kk);
    const px = x + dx * size * f * q, pz = z + dz * size * f * q;
    return k.v(px, y + h * H, pz, (u * ca - v * sa) / l, up / l, (u * sa + v * ca) / l, px, pz + h * H);
  });
  const A = ring(1, -0.5, 0.1, 0.45), B = ring(0.8, 0.65, 0.9, 0.95);
  tinted(k, base, 1.08);
  const top = k.v(x, y + H, z, 0, 1, 0, x, z);
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; quad(k, A[i], A[j], B[j], B[i]); tri(k, B[i], B[j], top); }
  k.c = base;
}

const STEEL = 0x7d8578;
function bar(k: Kit, a: V, b: V, w: number, d: number, across: V) {
  const D = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(D[0], D[1], D[2]);
  if (l < 1e-5) return;
  const Z = [D[0] / l, D[1] / l, D[2] / l];
  let X = [Z[1] * across[2] - Z[2] * across[1], Z[2] * across[0] - Z[0] * across[2], Z[0] * across[1] - Z[1] * across[0]];
  const xl = Math.hypot(X[0], X[1], X[2]) || 1; X = X.map((e) => e / xl);
  const Y = [Z[1] * X[2] - Z[2] * X[1], Z[2] * X[0] - Z[0] * X[2], Z[0] * X[1] - Z[1] * X[0]];
  const C = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([i, j]) => [0, 1, 2].map((c) => (X[c] * i * w) / 2 + (Y[c] * j * d) / 2));
  for (let i = 0; i < 4; i++) {
    const p = C[i], q = C[(i + 1) % 4], m = [p[0] + q[0], p[1] + q[1], p[2] + q[2]], ml = Math.hypot(m[0], m[1], m[2]), n = m.map((e) => e / ml), i0 = k.n;
    k.v(a[0] + p[0], a[1] + p[1], a[2] + p[2], n[0], n[1], n[2], 0, 0);
    k.v(a[0] + q[0], a[1] + q[1], a[2] + q[2], n[0], n[1], n[2], w, 0);
    k.v(b[0] + q[0], b[1] + q[1], b[2] + q[2], n[0], n[1], n[2], w, l);
    k.v(b[0] + p[0], b[1] + p[1], b[2] + p[2], n[0], n[1], n[2], 0, l);
    const u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], cr = [u[1] * Z[2] - u[2] * Z[1], u[2] * Z[0] - u[0] * Z[2], u[0] * Z[1] - u[1] * Z[0]];
    if (cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] > 0) k.idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3); else k.idx.push(i0, i0 + 2, i0 + 1, i0, i0 + 3, i0 + 2);
  }
}

function picketGuard(o: Sink, line: V[]) {
  const pts = line.map((p): XZ => [p[0], p[2]]), inward = 1;
  const y = (x: number, z: number) => { let i = 1; while (i < line.length - 1 && x < line[i][0]) i++; const a = line[i - 1], b = line[i]; return lerp(a[1], b[1], clamp((x - a[0]) / (b[0] - a[0] || 1), 0, 1)); };
  const Ln = new Line(pts), len = Ln.len, bays = Math.max(1, Math.round(len / 1.8)), bw = len / bays;
  const P = (s: number, h: number, off = 0): V => { const p = Ln.pt(clamp(s, 0, len), off * inward); return [p[0], y(p[0], p[1]) + h, p[1]]; };
  const N = (s: number): V => { const [, , dx, dz] = Ln.at(clamp(s, 0, len - 1e-3)); return [-dz, 0, dx]; };
  const H = 1.07, TOP = 0.94, BOT = 0.09, sub = 1;
  const run = (h: number, off = 0) => Array.from({ length: bays * sub + 1 }, (_, i) => P((len * i) / (bays * sub), h, off));
  const rect = (w: number, h: number) => [[-w, -h], [w, -h], [w, h], [-w, h]];
  const k = o.mid.paint('painted', STEEL, 1.1, 0.1);
  if (o.lod) {
    k.sweep(rect(0.04, 0.03), run(H, 0.05));
    const per = 1;
    for (let i = 0; i <= bays * per; i++) { const s = (i * bw) / per; bar(k, P(s, 0), P(s, H), 0.06, 0.04, N(s)); }
    return;
  }
  k.sweep([[-0.045, -0.012], [0.045, -0.012], [0.05, 0], [0.04, 0.016], [-0.04, 0.016], [-0.05, 0]], run(H, 0.06), { caps: true, smooth: true });
  k.sweep(rect(0.024, 0.013), run(TOP), { caps: true });
  k.sweep(rect(0.022, 0.013), run(BOT), { caps: true });
  for (let i = 0; i <= bays; i++) {
    const s = i * bw, n = N(s);
    bar(k, P(s, -0.1), P(s, TOP), 0.06, 0.05, n);
    bar(k, P(s, TOP, 0), P(s, H - 0.035, 0), 0.03, 0.03, n);
    bar(k, P(s, H - 0.045, -0.01), P(s, H - 0.012, 0.07), 0.03, 0.025, n);
  }
  for (let i = 0; i < bays; i++) {
    const s0 = i * bw, n = N(s0 + bw / 2), m = s0 + bw / 2, pw = 0.14;
    const [fx, , fz] = P(m, 0), f = o.near ? o.fine(fx, fz).paint('painted', STEEL, 1.1, 0.1) : k;
    for (const e of [-1, 1]) bar(k, P(m + e * pw, BOT), P(m + e * pw, TOP), 0.024, 0.024, n);
    for (const h of [0.81, 0.69, 0.23]) bar(f, P(m - pw, h), P(m + pw, h), 0.022, 0.024, n);
    if (o.near) bar(f, P(m, 0.23), P(m, 0.69), 0.02, 0.02, n);
    const span = bw / 2 - pw - 0.03, cnt = Math.max(3, Math.round(span / 0.125) - 1);
    for (const e of [-1, 1]) for (let j = 1; j <= cnt; j++) {
      const s = m + e * (pw + (span * j) / (cnt + 1)), shell = j === Math.ceil(cnt / 2);
      if (shell || o.near) bar(shell ? k : f, P(s, BOT), P(s, TOP), 0.02, 0.02, n);
    }
  }
}


const GRASS: Finish = FINISH.grass, SOIL: Finish = { layer: 'earth', ground: 'mulch', tint: 0xdcdcd8, k: 1.05 };
const TURF: Finish = { layer: 'turf', ground: 'grass', tint: 0xd8d0a0, k: 0.95 }, MUD: Finish = { layer: 'earth', ground: 'dirt', tint: 0xc8c0a8, k: 0.8 };
const BED: Finish = { layer: 'ballast', tint: 0xc8c0a8, k: 0.55, wear: 0.3 };
const EDGE: Finish = { layer: 'stone', tint: 0xd8d8d4, k: 0.7, wear: 0.5 };

type Cell = Finish | ((i: number, j: number, x: number, z: number) => Finish);

class Ground {
  grids: { g: V[][]; f: Cell; k?: (i: number, j: number) => number }[] = [];
  steps: { q: V[]; f: Finish | null }[] = [];
  add(g: V[][], f: Cell, k?: (i: number, j: number) => number) { this.grids.push({ g, f, k }); }
  step(a: V[], b: V[], f: Finish | null = null) { for (let i = 0; i + 1 < a.length; i++) if (Math.abs(a[i][1] - b[i][1]) + Math.abs(a[i + 1][1] - b[i + 1][1]) > 0.005) this.steps.push({ q: [a[i], a[i + 1], b[i + 1], b[i]], f }); }
  soup() {
    const pos: number[] = [], idx: number[] = [];
    const put = (p: V) => { pos.push(p[0], p[1], p[2]); return pos.length / 3 - 1; };
    for (const { g } of this.grids) {
      const w = g[0].length, n0 = pos.length / 3;
      for (const row of g) for (const p of row) put(p);
      for (let i = 0; i + 1 < g.length; i++) for (let j = 0; j + 1 < w; j++) { const a = n0 + i * w + j; idx.push(a, a + w, a + w + 1, a, a + w + 1, a + 1); }
    }
    for (const { q } of this.steps) { const a = put(q[0]); put(q[1]); put(q[2]); put(q[3]); idx.push(a, a + 1, a + 2, a, a + 2, a + 3); }
    return { pos, idx };
  }
  draw(o: Sink) {
    const acc = new Map<string, number[]>(), key = (p: V) => `${Math.round(p[0] * 50)},${Math.round(p[1] * 50)},${Math.round(p[2] * 50)}`;
    for (const { g } of this.grids) for (let i = 0; i + 1 < g.length; i++) for (let j = 0; j + 1 < g[0].length; j++) {
      const a = g[i][j], b = g[i + 1][j + 1], c = g[i + 1][j], d = g[i][j + 1];
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [d[0] - c[0], d[1] - c[1], d[2] - c[2]];
      const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], sg = n[1] < 0 ? -1 : 1;
      for (const p of [a, b, c, d]) { const k = key(p), s = acc.get(k) ?? [0, 0, 0]; s[0] += n[0] * sg; s[1] += n[1] * sg; s[2] += n[2] * sg; acc.set(k, s); }
    }
    const nor = (p: V) => { const n = acc.get(key(p)) ?? [0, 1, 0], l = Math.hypot(n[0], n[1], n[2]) || 1; return n[1] / l > 0.3 ? [n[0] / l, n[1] / l, n[2] / l] : [0, 1, 0]; };
    for (const { g, f, k } of this.grids) {
      const keep = (n: number, by: number) => { const l: number[] = []; for (let i = 0; i < n - 1; i += o.lod ? by : 1) l.push(i); l.push(n - 1); return l; };
      const I = keep(g.length, 4), J = keep(g[0].length, 3);
      const made = new Map<string, number>();
      for (let a = 0; a + 1 < I.length; a++) for (let b = 0; b + 1 < J.length; b++) {
        const q = [[I[a], J[b]], [I[a + 1], J[b]], [I[a + 1], J[b + 1]], [I[a], J[b + 1]]];
        const cx = q.reduce((s, [i, j]) => s + g[i][j][0], 0) / 4, cz = q.reduce((s, [i, j]) => s + g[i][j][2], 0) / 4;
        const fin = typeof f === 'function' ? f(I[a], J[b], cx, cz) : f, m = surface(o, fin, cx, cz);
        const id = q.map(([i, j]) => {
          const kk = `${i},${j},${m.layer},${fin.ground ? 0 : 1}`, had = made.get(kk);
          if (had !== undefined) return had;
          const p = g[i][j], n = nor(p);
          if (fin.ground || k) surface(o, fin, p[0], p[2], k ? k(i, j) : 1);
          const v = m.v(p[0], p[1], p[2], n[0], n[1], n[2], p[0], p[2]);
          made.set(kk, v); return v;
        });
        m.up(id[0], id[1], id[2]); m.up(id[0], id[2], id[3]);
      }
    }
    if (o.lod) return;
    for (const { q, f } of this.steps) {
      if (!f) continue;
      const dx = q[1][0] - q[0][0], dz = q[1][2] - q[0][2], l = Math.hypot(dx, dz) || 1, m = surface(o, f, q[0][0], q[0][2], 0.8);
      const uv = q.map((p) => [p[0] * (dx / l) + p[2] * (dz / l), p[1]]);
      for (const sg of [1, -1]) face4(m, q, [(-dz / l) * sg, 0, (dx / l) * sg], uv);
    }
  }
}

const xz = (p: V): XZ => [p[0], p[2]];
const mix2 = (a: XZ, b: XZ, t: number): XZ => [lerp(a[0], b[0], t), lerp(a[1], b[1], t)];
const tidy = (ring: XZ[]) => ring.filter((p, i) => { const n = ring[(i + 1) % ring.length]; return Math.hypot(p[0] - n[0], p[1] - n[1]) > 0.05; });


const LAMP: XZ = [-74.85, -422.5];
const TREES: XZ[] = [[-76.0, -427.4], [-65.5, -426.6]];
const ZC = -415.45, HALF = 3.4;
const JOIN = [-74.4, -66.9];

const shoreOf = (S: XZ, E: XZ, f: number): XZ => [lerp(S[0], E[0], f), lerp(S[1], E[1], smooth(0, 0.85, f))];

type Plant = { kind: Copy['kind']; x: number; z: number; y?: number; yaw?: number; sx?: number; sy?: number; sz?: number; color?: number };
const sized = (kind: Copy['kind'], x: number, z: number, y: number, w: number, h: number, color?: number): Plant => {
  const S = SIZE[kind];
  return { kind, x, z, y: y - 0.03, sx: w / S[0], sy: h / S[1], sz: w / S[2], ...(color === undefined ? {} : { color }) };
};

function lamp(o: Sink, x: number, y: number, z: number) {
  const k = o.mid, seg = o.lod ? 6 : 12;
  k.frame(x, y, z, 0).paint('painted', 0x2e2a26, 1, 0.15);
  if (o.lod) k.lathe(0, 0, 0, [[0.16, -0.1], [0.08, 0.8], [0.07, 3.5]], seg);
  else k.lathe(0, 0, 0, [[0.19, -0.2], [0.19, 0.12], [0.16, 0.16], [0.15, 0.5], [0.17, 0.54], [0.12, 0.62], [0.1, 0.8], [0.085, 0.95], [0.065, 3.3], [0.1, 3.36], [0.11, 3.42], [0.08, 3.5], [0.14, 3.62]], seg);
  k.paint('lamp', 0xfff0dc, 1, 0);
  const g: number[][] = [], n = o.lod ? 4 : 8;
  for (let i = 0; i <= n; i++) { const a = lerp(-1.0, Math.PI / 2, i / n); g.push([Math.max(0.001, Math.cos(a) * 0.21), 3.79 + Math.sin(a) * 0.21]); }
  k.lathe(0, 0, 0, g, seg);
  k.frame(0, 0, 0, 0);
}

const barW = (d: number) => 1.7 * smooth(2, 6.5, d) * (1 - smooth(12, 17.5, d)) * (0.8 + 0.4 * noise(d * 0.45, 1.7, 9));
const barY = (d: number, t: number) => 0.3 - 0.42 * t * t + 0.06 * noise(d * 0.9, t * 3, 4);

function build(c: Creek) {
  if (c.mode !== 'lowered') return;
  const r = c.run, b = c.bridge('osm:way/137624138');
  if (!b) return;
  b.claim({ guards: false });
  c.clipWalls((x, z) => x > -95 && x < -56 && z > -436 && z < -409);

  const A0 = b.at(0), A1 = b.at(b.len), tl = Math.hypot(A1[0] - A0[0], A1[2] - A0[2]), T: XZ = [(A1[0] - A0[0]) / tl, (A1[2] - A0[2]) / tl];
  const tc = (ZC - A0[2]) / T[1], C = b.at(tc);
  const water = r.water(b.s), hw = b.half[0], th = 0.42, W = hw + th;
  const P = (s: number, w: number): XZ => [C[0] + T[0] * s - T[1] * w, C[2] + T[1] * s + T[0] * w];
  const B: Span = {
    c: [C[0], C[2]], t: T, hw, th, s0: -tc + 0.08, s1: b.len - tc - 0.05, d0: -tc + 0.05, d1: b.len - tc, half: HALF, water, deck: (s) => b.deck(tc + s), road: (s, w) => c.grade(...P(s, w)), ground: [0, 0],
    buried: (side, s) => (Math.abs(s) < HALF + 0.3 ? -99 : c.ground(...P(s, side * (W + 0.25)))),
  };
  B.ground = [c.grade(...P(B.s0, W)), c.grade(...P(B.s1, W))];
  const yaw = Math.atan2(T[0], T[1]);
  for (const sd of [-1, 1]) {
    const hi = b.deck(tc) + PARAPET, A = archOf(B);
    const spans = [[B.s0, -HALF, water - 0.8], [HALF, B.s1, water - 0.8], [-HALF, HALF, A.crown - 0.1]];
    for (const [u, v] of [[1.8, 2.6], [2.6, HALF]]) { const lo = A.soffit((u + v) / 2); spans.push([u, v, lo], [-v, -u, lo]); }
    for (const [s0, s1, lo] of spans) {
      const m = P((s0 + s1) / 2, sd * (hw + th / 2));
      c.box(m[0], lo, m[1], th, hi - lo, s1 - s0, yaw, 'bridge');
    }
  }
  c.mass([P(B.s0, -W), P(B.s1, -W), P(B.s1, W), P(B.s0, W)], water - 1, b.deck(tc) + 0.2);
  c.draw(C[0], C[2], (o) => drawBridge(o, B));

  const walls: Wall[] = [], plants: Plant[] = [], R0 = c.rng('plants');

  const ends = [0, 1].map((e) => { const n = r.bank(e ? r.len : 0, 'left'), s = r.bank(e ? r.len : 0, 'right'); return { n: [n.x, n.z] as XZ, s: [s.x, s.z] as XZ }; });
  const shore: Shore = (g, side, f) => {
    const e = g < 0 ? 0 : 1;
    return side === 'left' ? shoreOf(ends[e].n, [JOIN[e], ZC - HALF], f) : shoreOf(ends[e].s, [JOIN[e], ZC + HALF], f);
  };
  const bed = new Ground(), depth = 0.6, rows: V[][] = [];
  const row = (g: number, f: number): V[] => {
    const n = shore(g, 'left', f), s = shore(g, 'right', f), d = Math.abs(s[0] - ends[0].s[0]), w = g < 0 ? barW(d) : 0, on = smooth(0.1, 0.8, w);
    const y = r.water(r.locate(n[0], n[1]).s), at = (t: number): V => [s[0], lerp(y - depth, y + barY(d, t), on), s[1] - w * t];
    return [[n[0], y - depth, n[1] - 0.5], [lerp(n[0], s[0], 0.45), y - depth, lerp(n[1], s[1], 0.45)], [s[0], y - depth, s[1] - w - 1.0], at(1), at(0.75), at(0.4), [s[0], lerp(y - depth, y + barY(d, 0), on), s[1] + 0.5]];
  };
  for (let i = 0; i <= 20; i++) rows.push(row(-1, i / 20));
  for (let i = 4; i >= 0; i--) rows.push(row(1, i / 4));
  bed.add(rows, (i, j) => (j >= 4 && rows[i][6][1] > water ? TURF : j >= 2 && rows[i][6][1] > water - 0.3 ? MUD : BED), (i, j) => (j >= 3 ? 0.7 + 0.35 * smooth(water - 0.1, water + 0.25, rows[i][j][1]) : 1));
  const bedRing: XZ[] = [...rows.map((q) => xz(q[0])), ...rows.map((q) => xz(q[6])).reverse()];
  const floor = bed.soup();
  for (let i = 1; i < floor.pos.length; i += 3) floor.pos[i] = Math.max(floor.pos[i], water - 0.3);
  c.reshape({ ring: bedRing, ...floor, finish: null, edge: null, key: 'water' });
  c.draw(C[0], C[2], (o) => bed.draw(o));
  const onBar = (d: number, t: number): V => { const [x, z] = shore(-1, 'right', d / (JOIN[0] - ends[0].s[0])); return [x, water + barY(d, t), z - barW(d) * t]; };
  for (let d = 3.6; d < 16; d += 0.7 + R0() * 0.35) {
    const w = barW(d);
    if (w < 0.75) continue;
    const [x, y, z] = onBar(d, 0.2 + R0() * 0.2), tall = noise(d * 0.5, 4.4, 2) > 0.58;
    plants.push(tall ? sized('reed', x, z, y - 0.05, 0.95, 0.85 + R0() * 0.35) : sized('fountain', x, z, y - 0.05, 1.2 + R0() * 0.3, 0.5 + R0() * 0.25));
    if (w > 1.2) { const q = onBar(d + 0.4, 0.62 + R0() * 0.15); plants.push(sized('fountain', q[0], q[2], q[1] - 0.05, 1.0 + R0() * 0.3, 0.35 + R0() * 0.2)); }
  }
  c.draw(-85, -413, (o) => {
    if (!o.near) return;
    const q = rng(58);
    for (let i = 0; i < 34; i++) {
      const d = 3 + q() * 14, p = onBar(d, 0.85 + q() * 0.35);
      if (barW(d) > 0.4) cobble(o.fine(p[0], p[2]), q, p[0], Math.max(p[1], water - 0.12), p[2], 0.1 + q() * 0.2);
    }
  });
  for (const [s0, s1] of [[-tc + 0.05, -HALF - 0.05], [HALF + 0.05, b.len - tc - 0.05]]) {
    const ring = [P(s0, -W + 0.1), P(s1, -W + 0.1), P(s1, W - 0.1), P(s0, W - 0.1)];
    c.reshape({ ring, y: b.deck(tc) - 0.3, finish: { layer: 'concrete', k: 0.6 }, edge: null });
  }

  for (const g of [-1, 1]) {
    south(c, r, g, B, shore, walls, plants, R0);
    north(c, r, g, B, shore, walls, plants, R0, (z) => P(clamp((z - C[2]) / T[1], -tc, b.len - tc), g * hw)[0]);
  }

  for (const e of [0, 1] as const) if (r.ends[e].closed) closeEnd(c, r, e, walls);

  for (const w of walls) { const p = w.line.at(w.line.len / 2); c.draw(p[0], p[1], (o) => drawWall(o, w)); }

  c.remove(...c.find('uiuc-lamp:-74.7_-421.3'));
  const [lx, lz] = LAMP, ly = c.ground(lx, lz);
  c.post(lx, ly, lz, 0.18, 3.8);
  c.light({ x: lx, y: ly + 3.8, z: lz, color: 0xffd9a0, power: 3, range: 16 });
  c.draw(lx, lz, (o) => lamp(o, lx, ly, lz));

  const ty = TREES.map((t) => c.ground(t[0], t[1]));
  c.tree(TREES[0][0], TREES[0][1], { species: 'maple', height: 11, y: ty[0] });
  c.trees((t) => {
    if (t.z < -435 || t.z > -409.5) return;
    if (t.id === 't13066') t.move(TREES[1][0], TREES[1][1], ty[1]);
    else t.remove();
  });
  c.copies(plants);
}

type Shore = (g: number, side: Side, f: number) => XZ;

function facing(p: XZ[], low: XZ): Line {
  const L = new Line(p), [, , off] = L.project(low[0], low[1]);
  return off >= 0 ? L : new Line([...p].reverse());
}
const along = (L: Line, f: (x: number, z: number) => number) => (s: number) => { const [x, z] = L.at(s); return f(x, z); };

const walkZ = (x: number) => (x < -83.6 ? lerp(-408.1, -407.7, clamp((x + 101) / 17.4, 0, 1)) : -407.7) - 2.05;

function south(c: Creek, r: Run, g: number, B: Span, shore: Shore, walls: Wall[], plants: Plant[], R0: R) {
  const q = r.bank(g < 0 ? 0 : r.len, 'right'), water = B.water, seamTop = q.half.y[RIM];
  const S0 = shore(g, 'right', 0), S1 = shore(g, 'right', 1), span = Math.abs(S1[0] - S0[0]);
  const fOf = (x: number) => clamp(Math.abs(x - S0[0]) / span, 0, 1);
  const deckY = B.deck(-HALF - 0.4) - 0.05;
  const crest = (f: number) => { const [x] = shore(g, 'right', f), own = Math.max(c.grade(x, walkZ(x)) - 0.03, deckY - 0.2); return lerp(seamTop, lerp(own, deckY, smooth(0.6, 1, f)), smooth(0, 0.55, f)); };
  const behind = (f: number, d: number): XZ => { const [x, z] = shore(g, 'right', f), k = 1 - smooth(0, 0.3, f); return [x + q.out[0] * d * k, z + d]; };

  const n = Math.ceil(span / 1.5), G = new Ground(), grid: V[][] = [];
  for (let i = 0; i <= n; i++) {
    const f = i / n, [x] = shore(g, 'right', f), y = crest(f) - 0.08 * smooth(0, 0.1, f), zb = walkZ(x), gb = c.grade(x, zb), a = behind(f, 0.15), into = i === n ? -g * 0.6 : 0;
    grid.push([0, 0.5, 1].map((t) => { const p = mix2(a, [x, zb], t); return [p[0] + into, t === 1 ? gb : lerp(y, gb, t * 0.7), p[1]]; }));
  }
  G.add(grid, SOIL, (_, j) => (j ? 1 : 0.75));
  const ring: XZ[] = [...grid.map((w) => xz(w[0])), ...grid.map((w) => xz(w[2])).reverse()];
  c.reshape({ ring, ...G.soup(), finish: null, edge: EDGE, key: 'mulch' });
  const mid0 = shore(g, 'right', 0.5);
  c.draw(mid0[0], mid0[1], (o) => G.draw(o));

  const pts = Array.from({ length: 13 }, (_, i): XZ => { const p = behind(i / 12, 0); return [p[0] + (i === 12 ? -g * 0.25 : 0), p[1]]; });
  const L = facing(pts, [mid0[0], ZC]);
  walls.push({ id: `s1${g}`, line: L, depth: 0.6, water, lean: 0.02,
    top: along(L, (x) => { const f = fOf(x); return crest(f) + 0.06 * smooth(0, 0.3, f); }), foot: () => water - 0.2 });


  if (g > 0) {
    const bays = Math.round(span / 1.8), guard: V3[] = [];
    for (let i = 0; i <= bays; i++) {
      const f = lerp(0.05 / span, 1 + 0.15 / span, i / bays), [x, z] = behind(f, 0.3);
      guard.push([i === bays ? x - g * 0.15 : x, crest(Math.min(1, f)) + 0.06 * smooth(0, 0.3, f) - 0.01, z]);
    }
    c.wall(guard, 1.05, 0.12, 'railing');
    c.draw(mid0[0], mid0[1], (o) => picketGuard(o, guard));
  }

  const seat = (d: number, off: number): V | null => {
    const [x, z] = shore(g, 'right', d / span), room = walkZ(x) - z, zz = walkZ(x) - Math.min(off, room - 0.95);
    return d < span - 0.8 && room >= 1.3 ? [x, c.ground(x, zz), zz] : null;
  };
  for (let d = 1.0 + R0() * 0.8; d < span - 0.9; d += 1.9 + R0() * 1.6) {
    const group = 1 + Math.floor(R0() * 2.6);
    for (let i = 0; i < group; i++) {
      const p = seat(d + i * (0.7 + R0() * 0.3), 0.6 + R0() * 0.5);
      if (!p) continue;
      const v = R0(), sz = i ? 0.7 + R0() * 0.25 : 0.9 + R0() * 0.25;
      const shrub = v < 0.45 ? sized('privet', p[0], p[2], p[1], 0.95 * sz, (0.9 + R0() * 0.2) * sz)
        : v < 0.8 ? sized('viburnum', p[0], p[2], p[1], 1.15 * sz, (0.75 + R0() * 0.25) * sz)
        : sized('fountain', p[0], p[2], p[1], 1.1 * sz, 0.75 * sz);
      plants.push({ ...shrub, yaw: R0() * 6.28 });
    }
    d += (group - 1) * 0.8;
  }
}

function stepsOut(c: Creek, shore: Shore, span: number, water: number, y1: number, dc: number) {
  const y0 = water - 0.3, n = Math.ceil((y1 - y0) / 0.22), run = 0.55, land = 1.5, wide = 1.15, back = 0.7;
  const at = (d: number, o: number, y: number): V => { const [x, z] = shore(-1, 'left', d / span); return [x, y, z + o]; };
  const l0 = dc - land / 2, l1 = dc + land / 2, fall = (n - 0.5) * run;
  const pos: number[] = [], idx: number[] = [];
  [[l0 - fall, y0], [l0 - run / 2, y1], [l1 + run / 2, y1], [l1 + fall, y0]].forEach(([d, y], i) => {
    pos.push(...at(d, wide, y), ...at(d, -back, y));
    if (i) idx.push(2 * i - 2, 2 * i - 1, 2 * i + 1, 2 * i - 2, 2 * i + 1, 2 * i);
  });
  c.mesh(pos, idx);
  const blocks: number[][] = [[l0, l1, y1]];
  for (let i = 1; i < n; i++) { const y = lerp(y1, y0, i / n); blocks.push([l0 - i * run, l0 - (i - 1) * run, y], [l1 + (i - 1) * run, l1 + i * run, y]); }
  const m = at(dc, 0, 0), len = (l1 - l0) / 2 + n * run;
  const under = (s: number) => { const e = Math.abs(s - len) - land / 2; return e <= 0 ? y1 : lerp(y1, y0, Math.ceil(e / run) / n); };
  c.draw(m[0], m[2], (o) => {
    const r = rng(77), lo = water - 0.7;
    for (const [a, b, y] of blocks) {
      const p = at((a + b) / 2, 0, y), A = at(a, 0, y), Z = at(b, 0, y), l = Math.hypot(Z[0] - A[0], Z[2] - A[2]), X: V = [(Z[0] - A[0]) / l, 0, (Z[2] - A[2]) / l], N: V = [-X[2], 0, X[0]];
      const C = (u: number, w: number, h: number): V => [p[0] + X[0] * u + N[0] * w, h, p[2] + X[2] * u + N[2] * w];
      const hu = l / 2, w0 = -0.3, w1 = wide - (o.near ? CORE + 0.02 : 0), top = o.near ? y - 0.08 : y;
      o.big.paint('stone', 0xd0ccc4, o.near ? 0.3 : 0.7, 0.5);
      const side = (q: V[], nn: V) => face4(o.big, q, nn, q.map((v) => [v[0] + v[2], v[1]]));
      side([C(-hu, w1, lo), C(hu, w1, lo), C(hu, w1, top), C(-hu, w1, top)], N);
      side([C(-hu, w0, lo), C(-hu, w1, lo), C(-hu, w1, top), C(-hu, w0, top)], [-X[0], 0, -X[2]]);
      side([C(hu, w0, lo), C(hu, w1, lo), C(hu, w1, top), C(hu, w0, top)], X);
      o.big.paint('rockface', 0xe8e6e0, 1.1, 0.4);
      level(o.big, C(-hu, w0, top), C(hu, w0, top), C(hu, w1, top), C(-hu, w1, top));
      if (!o.near) continue;
      const k = o.fine(p[0], p[2]), parts = b - a > 1 ? 2 : 1;
      for (let s = 0; s < parts; s++) {
        const T = grey(r, a, y, water, 3);
        T.k = Math.max(T.k, 1.0);
        slab(k, C(lerp(-hu, hu, (s + 0.5) / parts), (wide - back) / 2, y - 0.12), N, X, (wide + back) / 2 + jit(r, 0.04), 0.12, hu / parts + 0.02, T, r, 0.1);
      }
    }
    if (!o.near) return;
    const F: Face = { at: (s, y, d) => at(dc - len + s, wide - 0.04 + d, y), n: () => [0, 0, 1] };
    courses(() => o.fine(m[0], m[2]), F, run, 2 * len - run, { y0: water - 0.3, y1: y1 - 0.22, lo: () => water - 0.2, hi: (s) => under(s) - 0.22 }, water, r, 5, 0, 0.75);
  });
}

interface Tier { u: number; v: number; arc: number; end: number }

function north(c: Creek, r: Run, g: number, B: Span, shore: Shore, walls: Wall[], plants: Plant[], R0: R, deckX: (z: number) => number) {
  const e = g < 0 ? 0 : r.len, q = r.bank(e, 'left'), h = q.half, water = B.water, zN = ZC - HALF;
  const S0 = shore(g, 'left', 0), S1 = shore(g, 'left', 1);
  const edge = h.y[3], ZN = -434.2, vEnd = zN - ZN, th = B.th;
  const tiers: Tier[] = g < 0
    ? [{ u: 3.8, v: 1.3, arc: 4.2, end: 10.8 }, { u: 6.3, v: 0.6, arc: 5.6, end: 13.6 }, { u: 9.0, v: 0, arc: 6.8, end: 11.6 }]
    : [{ u: 3.6, v: 0.9, arc: 4.2, end: 11.0 }, { u: 6.0, v: 0, arc: 5.6, end: 13.2 }];
  const K = tiers.length;
  const roadX = (z: number) => (z > -422.3 ? deckX(z) : lerp(-70.5, -71, clamp((-422.3 - z) / 10.6, 0, 1)) + g * B.hw);
  const at = (u: number, v: number): XZ => { const z = zN - v; return [roadX(z) + g * u, z]; };
  const uOf = (x: number, z: number) => (x - roadX(z)) * g;
  const topY = (z: number) => (z > -422.3 ? B.deck((z - ZC) * B.t[1]) - 0.04 : c.grade(roadX(z), z) + 0.005);

  const NA = 10, NS = 12, M = NA + NS;
  const curve = (t: Tier): XZ[] => {
    const out: XZ[] = [];
    for (let i = 0; i <= NA; i++) { const a = (i / NA) * Math.PI / 2; out.push(at(th * (1 - i / NA) + t.u * Math.sin(a), t.v + t.arc * (1 - Math.cos(a)))); }
    for (let i = 1; i <= NS; i++) out.push(at(t.u, lerp(t.v + t.arc, vEnd, i / NS)));
    return out;
  };
  const curves = tiers.map(curve);
  const v0 = tiers[0].v + tiers[0].arc;
  const inner: XZ[] = curves[0].map((_, i) => { const v = i <= NA ? lerp(tiers[0].v, v0, i / NA) : lerp(v0, vEnd, (i - NA) / NS), z = zN - v; return [roadX(z) - g * 0.3, z]; });

  const seamY = (d: number) => {
    const o = h.o[SHORE] + d;
    if (o >= h.o[RIM]) { const p = q.at(d); return c.grade(p[0], p[2]); }
    for (let k = 3; k < RIM; k++) if (o <= h.o[k + 1] && h.o[k + 1] > h.o[k]) return lerp(h.y[k], h.y[k + 1], clamp((o - h.o[k]) / (h.o[k + 1] - h.o[k]), 0, 1));
    return edge;
  };
  const bowl = (x: number, z: number) => {
    const d = Math.max(0, zN - z), far = Math.abs(x - S0[0]);
    const t = clamp((d - 0.5) / (vEnd - 0.5), 0, 1), own = lerp(edge, c.grade(x, ZN), 0.3 * t + 0.7 * smooth(0.05, 1, t));
    const s0 = lerp(seamY(S0[1] - z), own, smooth(0, g < 0 ? 8 : 4, far));
    const s = lerp(s0, Math.max(s0, topY(z) - 0.1), smooth(10, 14.5, d) * (1 - smooth(1, 6, uOf(x, z))));
    return lerp(s, c.grade(x, z), smooth(ZN + 3, ZN, z));
  };
  const tread = (k: number, x: number, z: number): number => {
    if (k >= K) return bowl(x, z);
    const t = tiers[k], v = zN - z, under = tread(k + 1, x, z);
    const full = Math.max(lerp(topY(z) - 0.06, edge, (k / K) * 0.85), under);
    return lerp(full, under, smooth(t.end - 3, t.end, v));
  };

  const hide = 0.3;
  const shift = (cv: XZ[], d: number): XZ[] => { const L = facing(cv, [S0[0], zN]); const F = lineFace(L, 1); return cv.map((p, i) => (i === 0 ? [p[0] - g * 0.3, p[1] - d] : xz(F.at(L.project(p[0], p[1])[0], 0, -d)))); };
  const lines = curves.map((cv) => shift(cv, hide));
  const stops = tiers.map((t, k) => {
    let v = t.end;
    const rise = (w: number) => { const [x, z] = at(t.u, w); return tread(k, x, z) - tread(k + 1, x, z); };
    while (v > t.v + t.arc + 0.5 && rise(v) < 0.4) v -= 0.1;
    return v;
  });
  const grids: V[][][] = [];
  const held = (k: number, i: number) => zN - curves[k][i][1] < stops[k] - 0.3;
  for (let k = 0; k < K; k++) {
    const a = k ? lines[k - 1] : inner, b = lines[k], grid: V[][] = [];
    for (let i = 0; i <= M; i++) grid.push([0, 0.35, 0.7, 1].map((t) => {
      const [x, z] = mix2(a[i], b[i], t);
      let y = tread(k, x, z) - 0.05 * smooth(stops[k], stops[k] - 2, zN - z);
      if (k === 0) y = lerp(topY(z) + (z > -422.3 ? 0.01 : 0.025), y, smooth(0, 1, t));
      if (i === M) y = c.grade(x, z);
      return [x, y, z];
    }));
    grids.push(grid);
  }
  const last = lines[K - 1], outer: XZ[] = [], seamD: number[] = [];
  for (let i = 0; i <= NA; i++) { const p = shore(g, 'left', 1 - i / NA); outer.push(i === NA ? xz(q.at(0.3)) : [p[0], p[1] - 0.3]); seamD.push(0.3); }
  const dEnd = (S0[1] - ZN) / -q.out[1];
  const marks = [...new Set([0.3, ...h.o.slice(4, RIM + 1).map((o) => o - h.o[SHORE]).filter((d) => d > 0.4 && d < dEnd - 0.5), dEnd])].sort((a, b) => a - b);
  while (marks.length < NS + 1) {
    let bi = 1;
    for (let i = 1; i < marks.length; i++) if (marks[i] - marks[i - 1] > marks[bi] - marks[bi - 1]) bi = i;
    marks.splice(bi, 0, (marks[bi] + marks[bi - 1]) / 2);
  }
  for (let i = 1; i <= NS; i++) { outer.push(xz(q.at(marks[i]))); seamD.push(marks[i]); }
  const cols = [0, 0.12, 0.25, 0.4, 0.55, 0.7, 0.85, 1], grid: V[][] = [];
  for (let i = 0; i <= M; i++) grid.push(cols.map((t) => {
    const [x, z] = mix2(last[i], outer[i], t);
    let y = bowl(x, z);
    if (i >= NA) y = lerp(y, seamY(seamD[i]), smooth(0.5, 1, t));
    if (i === M) y = c.grade(x, z);
    return [x, y, z];
  }));
  grids.push(grid);
  const G = new Ground();
  for (let k = 0; k < K; k++) {
    const A = grids[k], Z = grids[k + 1];
    for (let i = 0; i <= M; i++) if (!held(k, i)) {
      const ra = A[i], rz = Z[i], na = ra.length - 1, nz = rz.length - 1, y = (ra[na][1] + rz[0][1]) / 2, da = y - ra[na][1], dz = y - rz[0][1];
      for (let j = 1; j <= na; j++) ra[j][1] += (da * j) / na;
      for (let j = 0; j < nz; j++) rz[j][1] += dz * (1 - j / nz);
      rz[0][1] = ra[na][1];
    }
    G.step(A.map((w) => w[3]), Z.map((w) => w[0]), GRASS);
  }
  const bedEnd = (k: number, x: number) => stops[k] - 0.8 + (noise(x * 0.8, k, 61 + g) - 0.5) * 2.4;
  for (let k = 0; k < K; k++) G.add(grids[k], (_, __, x, z) => (zN - z < bedEnd(k, x) || TREES.some((t) => Math.hypot(t[0] - x, t[1] - z) < 1.3) ? SOIL : GRASS), (_, j) => (j ? 1 : 0.8));
  G.add(grid, GRASS);
  c.reshape({ ring: tidy([...inner, ...[...outer].reverse()]), ...G.soup(), finish: null, edge: EDGE, key: 'grass' });
  const mid = at(6, 6);
  c.draw(mid[0], mid[1], (o) => G.draw(o));

  const lowPt: XZ = [S0[0], zN + 1];
  tiers.forEach((t, k) => {
    const cv = curves[k].slice(0, NA + 1);
    const stop = stops[k];
    for (let v = t.v + t.arc + 1; v < stop - 0.3; v += 1) cv.push(at(t.u, v));
    cv.push(at(t.u, stop));
    cv[0] = [cv[0][0] - g * 0.3, cv[0][1]];
    const L = facing(cv, lowPt), F = lineFace(L, 1);
    const top = (s: number) => { const p = F.at(s, 0, -0.4); return tread(k, p[0], p[2]) + 0.04; };
    const foot = (s: number) => { const p = F.at(s, 0, 0.3); return k === K - 1 && p[2] > zN - 1.0 ? water - 0.2 : tread(k + 1, p[0], p[2]) - 0.1; };
    const startLow = L.project(cv[cv.length - 1][0], cv[cv.length - 1][1])[0] < 1;
    walls.push({ id: `n${g}${k}`, line: L, depth: 0.6, water, top, foot, ends: [startLow, !startLow], lean: 0.02, stepped: true });

    const clear = (x: number, z: number, m: number) => uOf(x, z) > m + 0.3 && zN - z < stop + 0.4 && !TREES.some((w) => Math.hypot(w[0] - x, w[1] - z) < 0.8) && Math.hypot(x - LAMP[0], z - LAMP[1]) > 0.8;
    const spot = (s: number, d: number): V | null => {
      const p = F.at(s, 0, -d), y = c.ground(p[0], p[2]);
      return clear(p[0], p[2], 0.4) && Math.abs(y - tread(k, p[0], p[2])) < 0.3 ? [p[0], y, p[2]] : null;
    };
    for (let s = startLow ? -0.5 : 0.8; s < L.len + (startLow ? -0.6 : 0.6); s += 1.5) {
      const q = clamp(s, 0, L.len), N = F.n(q), A = F.at(q, 0, -0.6), over = s - q;
      const reach = k ? 1.9 : Math.min(3.3, uOf(A[0], A[2]) + (zN - A[2] < 4.5 ? -0.3 : 0.05));
      if (reach < 0.6) continue;
      const x = A[0] - N[0] * reach / 2 + N[2] * over, z = A[2] - N[2] * reach / 2 - N[0] * over, y = c.ground(x, z);
      if (uOf(x, z) < 0.9 || Math.abs(y - tread(k, x, z)) > 0.35) continue;
      plants.push({ kind: 'cover', x, z, y: y - 0.01, yaw: Math.atan2(N[0], N[2]) + (R0() < 0.5 ? 0 : Math.PI), sx: 1.7 / 2.2, sz: reach / 2.3, sy: 1.8 + R0() * 0.6 });
    }
    for (let s = 0.8; s < L.len - 0.4; s += k ? 1.15 : 1.3) {
      const drift = noise(s * 0.3, k * 3.1, 40 + g), v = R0();
      const p = spot(s + jit(R0, 0.25), k ? 1.2 + R0() * 0.9 : 1.2 + R0() * 1.3);
      if (!p) continue;
      const [x, y, z] = p;
      if (k === 0) plants.push(drift > 0.55 ? sized('fern', x, z, y, 0.9 + R0() * 0.3, 0.5) : sized('fountain', x, z, y, 1.0 + R0() * 0.3, 0.5 + R0() * 0.2));
      else if (drift > 0.5) plants.push(sized(v < 0.3 ? 'reed' : 'fountain', x, z, y, v < 0.3 ? 0.9 : 1.2 + R0() * 0.3, v < 0.3 ? 1.0 + R0() * 0.3 : 0.7 + R0() * 0.25));
      else if (drift < 0.3 && v < 0.7) plants.push(sized('cone', x, z, y, 0.85, 0.6, 0xc8a434));
      else if (v < 0.5) plants.push(sized(v < 0.25 ? 'fern' : 'fountain', x, z, y, 1.0, 0.45));
      if (k && R0() < 0.25 && zN - z < stop - 1.5) { const e = F.at(s, 0, -0.3); plants.push({ kind: 'trail', x: e[0], z: e[2], y: top(s) + 0.06, sx: 1.1, sy: 0.9, sz: 1.1 }); }
    }
  });

  const t = tiers[K - 1], from = at(t.u * 0.4, 0);
  const f0 = Math.abs(from[0] - S0[0]) / Math.abs(S1[0] - S0[0]);
  const pts = Array.from({ length: 9 }, (_, i) => shore(g, 'left', (f0 * i) / 8));
  const L = facing(pts, [S0[0], ZC]);
  const top = along(L, (x, z) => Math.max(edge, bowl(x, z - 0.5)) + 0.06 * smooth(0, 3, Math.abs(x - S0[0])));
  walls.push({ id: `e${g}`, line: L, depth: 0.6, water, lean: 0.02, foot: () => water - 0.2, top, ragged: 2.2 });
  const span = Math.abs(S1[0] - S0[0]);
  for (const [d0, cnt] of g < 0 ? [[1.2, 2], [10.6, 4]] : [[1.5, 3]]) for (let i = 0; i < cnt; i++) {
    const d = d0 + i * 0.6 + jit(R0, 0.15);
    if (d > f0 * span - 0.5) break;
    const [x, z0] = shore(g, 'left', d / span), z = z0 - 0.7 - R0() * 0.3, y = Math.max(c.ground(x, z), top(L.project(x, z0)[0]) - 0.04);
    plants.push(i % 3 === 1 ? sized('reed', x, z, y - 0.04, 0.8, 0.8 + R0() * 0.3) : sized('fountain', x, z, y - 0.04, 1.0 + R0() * 0.3, 0.45 + R0() * 0.2));
  }
  if (g < 0) { const [x, z] = shore(g, 'left', 6 / span); stepsOut(c, shore, span, water, top(L.project(x, z)[0]) + 0.01, 6); }
}

function closeEnd(c: Creek, r: Run, e: 0 | 1, walls: Wall[]) {
  r.ownEnd(e, { collide: false });
  const q = r.section(e ? r.len : 0), into = e ? -1 : 1, dx = q.st.nz * into, dz = -q.st.nx * into;
  const a = r.bank(q.s, 'left'), b = r.bank(q.s, 'right');
  const L = facing([xz(a.at(0.5)), xz(b.at(0.5))], [q.st.x + dx * 5, q.st.z + dz * 5]);
  const top = along(L, (x, z) => Math.max(c.grade(x - dx * 0.3, z - dz * 0.3), q.level + 0.4) + 0.1);
  walls.push({ id: `end${e}`, line: L, depth: 0.6, water: q.level, top, foot: () => q.level - 0.2, ends: [true, true], scale: 1.5, stepped: true });
  const p = L.at(L.len / 2), hi = top(L.len / 2);
  c.box(p[0] - dx * 0.3, q.level - 0.8, p[1] - dz * 0.3, 0.6, hi - q.level + 0.8, L.len, Math.atan2(q.st.nx, q.st.nz));
}

function outline(derived: XZ[]): XZ[] {
  const xs = derived.map((p) => p[0]), x0 = Math.min(...xs), x1 = Math.max(...xs);
  const corner = (west: boolean, northSide: boolean) => {
    const near = derived.filter((p) => (west ? p[0] < x0 + 1.2 : p[0] > x1 - 1.2));
    return near.reduce((a, b) => ((northSide ? b[1] < a[1] : b[1] > a[1]) ? b : a));
  };
  const side = (n: boolean): XZ[] => {
    const a = corner(true, n), b = corner(false, n), z = n ? ZC - HALF : ZC + HALF, out: XZ[] = [];
    for (let i = 0; i <= 8; i++) out.push(shoreOf(a, [JOIN[0], z], i / 8));
    for (let i = 6; i >= 0; i--) out.push(shoreOf(b, [JOIN[1], z], i / 6));
    return out;
  };
  const ring = [...side(false), ...side(true).reverse()];
  return Math.sign(area(ring)) === Math.sign(area(derived)) ? ring : ring.reverse();
}

const narrow: Profile = { edge: 'stone', shift: 0, shape: [[0, null, true], [0.4, null]], bare: true };

export const segment: Segment = {
  active: true,
  mode: 'lowered',
  lining: false,
  exits: false,
  guards: false,
  blend: 3,
  banks: [{ side: 'both', mode: 'lowered', profile: narrow }],
  water: {
    speed: 0.15,
    covers: [{ outline: [[-74.5, -412], [-66.9, -412], [-66.8, -418.9], [-74.4, -418.9]], under: -3.0, top: -2.4 }],
    channel: (d) => ({ outline: [outline(d.outline[0])] }),
  },
  build,
};
