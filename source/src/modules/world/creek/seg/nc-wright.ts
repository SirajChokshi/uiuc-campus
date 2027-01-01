
import type { Creek } from '../build.ts';
import { RIM, SHORE, across, heightOn, sections, stretchesOf } from '../course.ts';
import { FINISH, paint, quad, surface } from '../kit/index.ts';
import type { Finish, Segment, XZ } from '../types.ts';
import type { Channel } from '../water.ts';
import type { Kit } from '../../infra/kit.ts';
import { SIZE } from '../../../nature/realism/planting-grow.ts';
import type { Sink } from '../../infra/types.ts';
import type { Mesh } from '../../mesh.ts';
import { Line, area, clamp, dist, lerp, noise, rng, smooth } from '../../util.ts';

type Rnd = () => number;
type P3 = number[];
const pick = <T>(r: Rnd, a: readonly T[]) => a[Math.floor(r() * a.length) % a.length];
const span = (r: Rnd, a: number, b: number) => a + (b - a) * r();
const mix = (a: number, b: number, t: number) => {
  const ch = (s: number) => Math.round(lerp((a >> s) & 255, (b >> s) & 255, clamp(t, 0, 1))) << s;
  return ch(16) | ch(8) | ch(0);
};

function curve(p: XZ[], step = 1): XZ[] {
  const out: XZ[] = [];
  for (let i = 0; i + 1 < p.length; i++) {
    const a = p[Math.max(0, i - 1)], b = p[i], c = p[i + 1], d = p[Math.min(p.length - 1, i + 2)];
    const n = Math.max(1, Math.ceil(dist(b, c) / step));
    for (let k = 0; k < n; k++) {
      const t = k / n, f = (e: number) => 0.5 * (2 * b[e] + (c[e] - a[e]) * t + (2 * a[e] - 5 * b[e] + 4 * c[e] - d[e]) * t * t + (3 * b[e] - a[e] - 3 * c[e] + d[e]) * t * t * t);
      out.push([f(0), f(1)]);
    }
  }
  out.push(p[p.length - 1]);
  return out;
}
const resample = (p: XZ[], n: number): XZ[] => { const l = new Line(p); return Array.from({ length: n + 1 }, (_, i) => l.pt((l.len * i) / n)); };

function tri(k: Mesh, a: number, b: number, c: number) {
  const p = k.pos, n = k.nor, A = a * 3, B = b * 3, C = c * 3;
  const ux = p[B] - p[A], uy = p[B + 1] - p[A + 1], uz = p[B + 2] - p[A + 2], vx = p[C] - p[A], vy = p[C + 1] - p[A + 1], vz = p[C + 2] - p[A + 2];
  const d = (uy * vz - uz * vy) * (n[A] + n[B] + n[C]) + (uz * vx - ux * vz) * (n[A + 1] + n[B + 1] + n[C + 1]) + (ux * vy - uy * vx) * (n[A + 2] + n[B + 2] + n[C + 2]);
  if (d >= 0) k.idx.push(a, b, c); else k.idx.push(a, c, b);
}
const quad4 = (k: Mesh, a: number, b: number, c: number, d: number) => { tri(k, a, b, c); tri(k, a, c, d); };

function face(k: Kit, q: P3[], n: P3, tint: number, ks: number[], uv?: number[][]) {
  const horiz = Math.abs(n[1]) > 0.7;
  const ids = q.map((p, i) => {
    k.shade(tint, ks[i]);
    const t = uv?.[i] ?? (horiz ? [p[0], p[2]] : [p[0] * n[2] - p[2] * n[0], p[1]]);
    return k.v(p[0], p[1], p[2], n[0], n[1], n[2], t[0], t[1]);
  });
  quad4(k, ids[0], ids[1], ids[2], ids[3]);
}



const STONE = 'rockface';
const STONE_K = 1.0;
const TONES = [0xeeeeec, 0xe4e6e8, 0xf2eee6, 0xdcdee0, 0xe8e6e0, 0xf0ece4, 0xd4d2cc, 0xfaf6ee];

interface Look { water: number }

function tone(r: Rnd, L: Look, x: number, y: number, z: number) {
  const w = L.water, wet = 1 - smooth(w + 0.2, w + 0.6 + noise(x * 0.7, z * 0.7, 5) * 0.5, y);
  const broad = 0.86 + 0.26 * noise(x * 0.3 + y * 0.4, z * 0.3, 9);
  const moss = smooth(0.55, 0.8, noise(x * 0.9, y * 1.3 + z * 0.9, 13)) * (0.25 + wet * 0.6);
  const v = r(), vary = v > 0.88 ? span(r, 1.3, 1.55) : v < 0.12 ? span(r, 0.65, 0.78) : span(r, 0.82, 1.2);
  return { tint: mix(mix(pick(r, TONES), 0xa8a888, wet * 0.85), 0xb0b890, moss * 0.7), k: STONE_K * broad * vary * (1 - wet * 0.55), wear: 0.25 + wet * 0.55 };
}

function slab(k: Kit, r: Rnd, L: Look, o: P3, t: number[], n: number[], len: number, h: number, depth: number, proud: number, cap = false, rise = 0, rough = cap ? 0.6 : 1) {
  const T = tone(r, L, o[0], o[1] + h / 2, o[2]);
  if (cap) T.k = lerp(T.k, STONE_K, 0.4);
  k.paint(STONE, T.tint, T.k, T.wear);
  k.u0 = r() * 7; k.v0 = r() * 7;
  const hl = len / 2, tilt = span(r, -0.018, 0.018) * rough + rise / len, skew = span(r, -0.06, 0.06) * rough;
  const V = (u: number, y: number, w: number, nu: number, ny: number, nw: number, s: number) => {
    const l = Math.hypot(nu, ny, nw) || 1;
    k.shade(T.tint, T.k * s);
    return k.v(o[0] + t[0] * u + n[0] * w, o[1] + y + tilt * u, o[2] + t[1] * u + n[1] * w, (t[0] * nu + n[0] * nw) / l, ny / l, (t[1] * nu + n[1] * nw) / l, u * 1.1 + w * 1.1, y * 1.1 + w * 1.1);
  };
  const cols = len > 1.4 ? 3 : len > 0.6 ? 2 : 1, bev = Math.min(0.016, h * 0.1);
  const C: number[][] = [];
  for (let i = 0; i <= cols; i++) {
    const end = i === 0 || i === cols, inward = i === 0 ? 1 : i === cols ? -1 : 0;
    const u = -hl + (len * i) / cols + (end ? 0 : (span(r, -0.25, 0.25) * len) / cols);
    const chip = end ? span(r, 0, 0.05) * rough : 0, topChip = r() < 0.5;
    C.push([
      u + inward * (topChip ? chip * 0.2 : chip), u + inward * (topChip ? chip : chip * 0.2),
      (end ? span(r, 0, h * 0.08) : span(r, -0.006, 0.01)) * rough,
      h - (end ? span(r, 0, h * 0.12) : span(r, 0, 0.02)) * rough,
      proud + skew * u + (end ? -span(r, 0, 0.03) : span(r, -0.02, 0.025)) * rough,
    ]);
  }
  const lean = span(r, -0.03, 0.03) * rough, back = cap ? C.map(() => span(r, -0.05, 0.07) * rough) : [];
  for (let i = 0; i < cols; i++) {
    const a = C[i], b = C[i + 1], du = (b[0] - a[0]) || 1, face = clamp(-(b[4] - a[4]) / du, -0.5, 0.5) * 1.6 + span(r, -0.12, 0.12);
    const up = -lean / h * 1.5 + span(r, -0.1, 0.1), g = span(r, 0.92, 1.08);
    quad4(k, V(a[0], a[2], a[4] - lean, face, up - 0.04, 1, 0.8 * g), V(b[0], b[2], b[4] - lean, face, up - 0.04, 1, 0.8 * g),
      V(b[1], b[3] - bev, b[4] + lean, face, up + 0.04, 1, 1.0 * g), V(a[1], a[3] - bev, a[4] + lean, face, up + 0.04, 1, 1.0 * g));
    quad4(k, V(a[1], a[3] - bev, a[4] + lean, face * 0.5, 0.7, 0.7, 1.05), V(b[1], b[3] - bev, b[4] + lean, face * 0.5, 0.7, 0.7, 1.05),
      V(b[1], b[3], b[4] - bev, 0, 1, 0.2, 1.05), V(a[1], a[3], a[4] - bev, 0, 1, 0.2, 1.05));
    const ua = i === 0 ? -hl : a[1], ub = i === cols - 1 ? hl : b[1];
    quad4(k, V(a[1], a[3], a[4] - bev, 0, 1, 0, 1.02), V(b[1], b[3], b[4] - bev, 0, 1, 0, 1.02),
      V(ub, b[3], -depth - (cap ? back[i + 1] : 0), 0, 1, 0, cap ? 0.86 : 0.4), V(ua, a[3], -depth - (cap ? back[i] : 0), 0, 1, 0, cap ? 0.86 : 0.4));
    if (!cap && proud > 0.08) quad4(k, V(ua, a[2], -depth, 0, -1, 0.1, 0.3), V(ub, b[2], -depth, 0, -1, 0.1, 0.3), V(b[0], b[2], b[4] - lean, 0, -1, 0.2, 0.45), V(a[0], a[2], a[4] - lean, 0, -1, 0.2, 0.45));
  }
  [C[0], C[cols]].forEach((c, i) => {
    const s = i ? 1 : -1, u = s * hl;
    const dd = -depth - (cap ? back[i ? cols : 0] : 0);
    quad4(k, V(c[0], c[2], c[4] - lean, s, 0, 0.3, 0.62), V(u, c[2], dd, s, 0, 0, 0.32), V(u, c[3], dd, s, 0, 0, 0.42), V(c[1], c[3] - bev * 0.5, c[4] + lean * 0.5, s, 0, 0.3, 0.82));
  });
  if (cap) for (let i = 0; i < cols; i++) {
    const ua = i === 0 ? -hl : C[i][1], ub = i === cols - 1 ? hl : C[i + 1][1], da = -depth - back[i], db = -depth - back[i + 1];
    quad4(k, V(ua, -0.12, da, 0, 0, -1, 0.5), V(ub, -0.12, db, 0, 0, -1, 0.5), V(ub, C[i + 1][3], db, 0, 0, -1, 0.85), V(ua, C[i][3], da, 0, 0, -1, 0.85));
  }
  k.u0 = k.v0 = 0;
}

function capstone(k: Kit, r: Rnd, L: Look, o: P3, t: number[], n: number[], len: number, depth: number, proud: number, slope: number, thick = 0) {
  const T = tone(r, L, o[0], o[1], o[2]), K = thick ? T.k : lerp(T.k, STONE_K, 0.3);
  k.paint(STONE, T.tint, K, T.wear);
  k.u0 = r() * 7; k.v0 = r() * 7;
  const hl = len / 2, f = proud, b = -depth, h = thick || span(r, 0.13, 0.16), roll = span(r, -0.02, 0.02), tilt = slope + span(r, -0.008, 0.008);
  const chip = () => Math.min(hl * 0.5, 0.02 + r() * r() * 0.2), wob = (a: number) => span(r, -a, a);
  const O = [[-hl + chip(), f - span(r, 0, 0.05)], [wob(0.2) * hl - hl * 0.35, f + wob(0.045)], [wob(0.2) * hl + hl * 0.35, f + wob(0.045)], [hl - chip(), f - span(r, 0, 0.05)],
    [hl, f - chip() - 0.04], [hl - span(r, 0, 0.04), b + chip()], [wob(0.5) * hl, b + wob(0.08)], [-hl + span(r, 0, 0.04), b + chip()], [-hl, f - chip() - 0.04]];
  const V = (u: number, y: number, w: number, nu: number, ny: number, nw: number, s: number) => {
    const l = Math.hypot(nu, ny, nw) || 1;
    k.shade(T.tint, K * s);
    return k.v(o[0] + t[0] * u + n[0] * w, o[1] + y + tilt * u + roll * w, o[2] + t[1] * u + n[1] * w, (t[0] * nu + n[0] * nw) / l, ny / l, (t[1] * nu + n[1] * nw) / l, u * 1.1 + nu * y, w * 1.1 + nw * y);
  };
  const cw = (f + b) / 2, I = O.map(([u, w]) => { const l = Math.hypot(u, w - cw) || 1, e = span(r, 0.012, 0.035); return [u - (u / l) * e, w - ((w - cw) / l) * e]; });
  const top = I.map(([u, w]) => V(u, 0, w, -tilt + (u / hl) * 0.06, 1, -roll + (w - cw) * 0.2, span(r, 0.92, 1.04)));
  const mid = V(wob(0.4) * hl, span(r, 0.004, 0.018), cw + wob(0.1), -tilt + wob(0.1), 1, wob(0.1), 1.04);
  for (let i = 0; i < O.length; i++) {
    const m = (i + 1) % O.length, a = O[i], c = O[m], l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, g = span(r, 0.9, 1.08);
    tri(k, mid, top[i], top[m]);
    let eu = (c[1] - a[1]) / l, ew = -(c[0] - a[0]) / l;
    if (eu * (a[0] + c[0]) + ew * (a[1] + c[1] - 2 * cw) < 0) { eu = -eu; ew = -ew; }
    quad4(k, V(I[i][0], 0, I[i][1], eu, 0.45, ew, g), V(I[m][0], 0, I[m][1], eu, 0.45, ew, g), V(c[0], -h, c[1], eu, 0.05, ew, 0.62 * g), V(a[0], -h, a[1], eu, 0.05, ew, 0.62 * g));
  }
  k.u0 = k.v0 = 0;
}

interface Wall {
  line: Line;
  side: number;
  foot: (s: number) => number;
  top: (s: number) => number;
  seed: number;
  cap?: number | ((s: number) => number);
  size?: number;
  ends?: [boolean, boolean];
  bare?: boolean;
  cuts?: number[];
  holes?: number[][];
}

function sampled(w: Wall): Wall {
  const n = Math.max(1, Math.ceil(w.line.len / 0.25)), F: number[] = [], T: number[] = [];
  for (let i = 0; i <= n; i++) { const s = (w.line.len * i) / n; F.push(w.foot(s)); T.push(w.top(s)); }
  const at = (A: number[], s: number) => { const f = clamp(s / w.line.len, 0, 1) * n, i = Math.min(n - 1, Math.floor(f)); return lerp(A[i], A[i + 1], f - i); };
  return w.cuts ? w : { ...w, foot: (s) => at(F, s), top: (s) => at(T, s) };
}

const CAP_H = 0.11;
const BACK = 0.1;
const capOf = (w: Wall, s: number) => (typeof w.cap === 'function' ? w.cap(s) : w.cap ?? 0.6);

function chord(w: Wall, s0: number, s1: number) {
  const a = w.line.pt(s0), b = w.line.pt(s1), l = dist(a, b) || 1, t = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  return { a, b, l, t, n: [-t[1] * w.side, t[0] * w.side], m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] };
}
function bend(w: Wall, s0: number, s1: number) {
  const sag = (e: number) => { const a = w.line.pt(s0), b = w.line.pt(e), m = w.line.pt((s0 + e) / 2); return Math.hypot(m[0] - (a[0] + b[0]) / 2, m[1] - (a[1] + b[1]) / 2); };
  while (s1 - s0 > 1.0 && sag(s1) > 0.1) s1 = s0 + (s1 - s0) * 0.75;
  return s1;
}

function wallBody(o: Sink, w: Wall, L: Look) {
  const k = o.mid, len = w.line.len, n = Math.max(1, Math.ceil(len / (o.lod ? 5 : 1.6))), r = rng(w.seed + 1);
  const extra = w.cuts ?? [];
  const cuts = [...Array.from({ length: n + 1 }, (_, i) => (len * i) / n).filter((s) => s === 0 || s === len || extra.every((e) => Math.abs(e - s) > 0.3)), ...extra].sort((a, b) => a - b);
  const back = o.near ? -BACK : 0;
  for (let i = 0; i + 1 < cuts.length; i++) {
    const s0 = cuts[i], s1 = cuts[i + 1];
    if (s1 - s0 < 0.02) continue;
    const c = chord(w, s0, s1), N = [c.n[0], 0, c.n[1]];
    const f0 = w.foot(s0) - 0.15, f1 = w.foot(s1) - 0.15, t0 = w.top(s0), t1 = w.top(s1);
    if (Math.max(t0 - f0, t1 - f1) < 0.17) continue;
    const off = (s: number, q: XZ, d: number, y: number) => { const [, , dx, dz] = w.line.at(s); return [q[0] - dz * w.side * d, y, q[1] + dx * w.side * d]; };
    const A = (d: number, y: number) => off(s0, c.a, d, y), B = (d: number, y: number) => off(s1, c.b, d, y);
    const uv = (y0: number, y1: number, y2: number, y3: number) => [[s0, y0], [s1, y1], [s1, y2], [s0, y3]];
    if (o.near) {
      k.paint(STONE, 0x8a8478, 0.28, 0.6);
      const u0 = Math.max(f0, t0 - 0.05), u1 = Math.max(f1, t1 - 0.05);
      face(k, [A(back, f0), B(back, f1), B(back, u1), A(back, u0)], N, 0x9a9488, [0.2, 0.2, 0.3, 0.3], uv(f0, f1, u1, u0));
    } else {
      k.paint('stone', 0xe4e0d8, 1, 0.4);
      const rows = o.lod ? 1 : Math.max(1, Math.round((t0 - f0) / 0.7));
      for (let j = 0; j < rows; j++) {
        const a0 = lerp(f0, Math.max(f0, t0), j / rows), a1 = lerp(f1, Math.max(f1, t1), j / rows), b0 = lerp(f0, Math.max(f0, t0), (j + 1) / rows), b1 = lerp(f1, Math.max(f1, t1), (j + 1) / rows);
        const sh = (y: number) => 0.6 + 0.4 * smooth(L.water, L.water + 1, y), v = span(r, 0.92, 1.08);
        face(k, [A(0, a0), B(0, a1), B(0, b1), A(0, b0)], N, 0xe4e0d8, [sh(a0) * v, sh(a1) * v, sh(b1) * v, sh(b0) * v], uv(a0, a1, b1, b0));
      }
    }
    if (!w.bare) {
      k.paint(STONE, 0xe6e2da, STONE_K, 0.3);
      const d = o.near ? -0.05 : 0, c0 = -capOf(w, s0) + (o.near ? 0.18 : 0.03), c1 = -capOf(w, s1) + (o.near ? 0.18 : 0.03), g = o.near ? 0.4 : 0.85;
      face(k, [A(back, t0 + d), B(back, t1 + d), B(c1, t1 + d), A(c0, t0 + d)], [0, 1, 0], 0xe6e2da, [g, g, g, g]);
      if (!o.lod) face(k, [A(c0, t0 - 0.4), B(c1, t1 - 0.4), B(c1, t1 + d), A(c0, t0 + d)], [-N[0], 0, -N[2]], 0xd8d4cc, [0.5, 0.5, 0.8, 0.8]);
    }
  }
  [0, 1].forEach((e) => {
    if (!w.ends?.[e]) return;
    const s = e ? len : 0, c = e ? chord(w, Math.max(0, len - 0.5), len) : chord(w, 0, Math.min(len, 0.5)), q = e ? c.b : c.a, g = e ? 1 : -1, f = w.foot(s) - 0.15, t = w.top(s);
    const P = (d: number, y: number) => [q[0] + c.n[0] * d - c.t[0] * g * 0.04, y, q[1] + c.n[1] * d - c.t[1] * g * 0.04];
    k.paint('stone', 0xe4e0d8, 0.9, 0.4);
    face(k, [P(back, f), P(-capOf(w, s), f), P(-capOf(w, s), t - 0.03), P(back, t - 0.03)], [c.t[0] * g, 0, c.t[1] * g], 0xe4e0d8, [0.6, 0.6, 0.95, 0.95]);
  });
}

function wallStones(o: Sink, w: Wall, L: Look) {
  if (!o.near) return;
  const r = rng(w.seed), len = w.line.len, sz = (w.size ?? 1) * (o.quality === 'medium' ? 1.3 : 1), capH = w.bare ? 0 : CAP_H;
  let lo = Infinity, hi = -Infinity;
  for (let s = 0; s <= len + 0.01; s += 0.25) { const q = Math.min(s, len); lo = Math.min(lo, w.foot(q)); hi = Math.max(hi, w.top(q)); }
  let y = Math.floor(Math.max(lo, L.water - 0.3) / 0.12) * 0.12;
  while (y < hi - capH - 0.03) {
    const h = (r() < 0.3 ? span(r, 0.22, 0.3) : span(r, 0.14, 0.21)) * sz;
    const row = span(r, -0.015, 0.03);
    let s = -span(r, 0, 0.7) * sz;
    while (s < len) {
      const q0 = r(), l = (q0 < 0.45 ? span(r, 1.5, 2.4) : q0 < 0.55 ? span(r, 0.45, 0.7) : span(r, 0.9, 1.6)) * sz * (h > 0.22 * sz ? 1.15 : 1);
      const s0 = Math.max(0, s);
      let s1 = bend(w, s0, Math.min(len, s + l));
      s = s1;
      if (len - s1 < 0.25) s1 = s = len;
      if (s1 - s0 < 0.15) continue;
      const m = (s0 + s1) / 2;
      const top = Math.min(w.top(s0), w.top(s1), w.top(m)) - capH, foot = Math.min(w.foot(s0), w.foot(s1));
      if (y + h < foot - 0.02 || top - y < 0.05) continue;
      let hh = Math.min(h, top - y);
      if (top - (y + h) < 0.08) hh = top - y;
      const c = chord(w, s0, s1), k = o.fine(c.m[0], c.m[1]);
      const hole = w.holes?.find(([hs, hy, hr]) => s1 > hs - hr && s0 < hs + hr && y < hy + hr && y + hh > hy - hr);
      if (hole) {
        const [hs, , hr] = hole;
        for (const [u0, u1] of [[s0, hs - hr], [hs + hr, s1]]) if (u1 - u0 > 0.12) { const e = chord(w, u0, u1); slab(k, r, L, [e.m[0], y, e.m[1]], e.t, e.n, e.l - 0.012, hh - 0.012, 0.16, 0.02); }
        continue;
      }
      const q = r(), proud = row + (q < 0.12 ? span(r, 0.08, 0.12) : q < 0.28 ? span(r, -0.04, -0.02) : span(r, 0, 0.06)), gap = r() < 0.1 ? span(r, 0.04, 0.08) : 0.012;
      if (hh > 0.24 * sz && r() < 0.3) {
        const a = hh * span(r, 0.38, 0.62);
        slab(k, r, L, [c.m[0], y, c.m[1]], c.t, c.n, c.l - 0.012, a - 0.01, 0.16, proud);
        slab(k, r, L, [c.m[0], y + a, c.m[1]], c.t, c.n, c.l - 0.03, hh - a - 0.01, 0.16, proud + span(r, -0.05, 0.05));
      } else slab(k, r, L, [c.m[0], y, c.m[1]], c.t, c.n, c.l - gap, hh - 0.012, 0.16, proud);
    }
    y += h;
  }
  if (w.bare) return;
  for (let s = 0; s < len - 0.05;) {
    let s1 = bend(w, s, Math.min(len, s + (r() < 0.3 ? span(r, 0.5, 0.85) : span(r, 1.1, 2.0))));
    for (const e of w.cuts ?? []) if (e > s + 0.1 && e < s1) s1 = e;
    if (len - s1 < 0.35) s1 = len;
    const m = (s + s1) / 2, t0 = w.top(s + 0.01), t1 = w.top(s1 - 0.01), top = (t0 + t1) / 2;
    if (top - w.foot(m) > 0.05) {
      const c = chord(w, s, s1);
      capstone(o.fine(c.m[0], c.m[1]), r, L, [c.m[0], top + span(r, -0.012, 0.015), c.m[1]], c.t, c.n, c.l - span(r, 0.01, 0.03), capOf(w, m) + span(r, -0.04, 0.14), span(r, 0.03, 0.09), (t1 - t0) / c.l);
    }
    s = s1;
  }
}

function addWall(c: Creek, wall: Wall, L: Look) {
  const w = sampled(wall), m = w.line.pt(w.line.len / 2);
  c.draw(m[0], m[1], (o) => { wallBody(o, w, L); wallStones(o, w, L); });
  return w;
}

function cobble(k: Kit, r: Rnd, x: number, y: number, z: number, size: number, flat = 0.45, dark = 1) {
  const tint = mix(pick(r, TONES), 0xa8a48c, 0.4), g = STONE_K * span(r, 0.7, 1.1) * dark;
  k.paint(STONE, tint, g, 0.6);
  k.u0 = r() * 5; k.v0 = r() * 5;
  const n = size > 0.3 ? 7 : 5, a0 = r() * 6.283, ca = Math.cos(a0), sa = Math.sin(a0), asp = span(r, 0.55, 0.85), H = size * flat;
  const rad = Array.from({ length: n }, () => span(r, 0.8, 1.15));
  const ring = (f: number, h: number, up: number, s: number) => rad.map((q, i) => {
    const a = (i / n) * 6.283, u = Math.cos(a), v = Math.sin(a), dx = u * ca - v * sa * asp, dz = u * sa + v * ca * asp;
    const nx = u * ca - v * sa, nz = u * sa + v * ca, l = Math.hypot(1, up);
    k.shade(tint, g * s);
    const px = x + dx * size * f * q, pz = z + dz * size * f * q;
    return k.v(px, y + h * H, pz, nx / l, up / l, nz / l, px, pz + h * H);
  });
  const A = ring(1, -0.4, 0.1, 0.5), B = ring(0.82, 0.65, 0.9, 0.95);
  k.shade(tint, g * 1.08);
  const top = k.v(x + ca * size * 0.1, y + H, z + sa * size * 0.1, 0, 1, 0, x, z);
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; quad4(k, A[i], A[j], B[j], B[i]); tri(k, B[i], B[j], top); }
  k.u0 = k.v0 = 0;
}


interface Panel { at(u: number, v: number, d: number): P3; n(u: number): number[] }

function dot(k: Kit, P: Panel, u: number, v: number, d: number, col: number, s: number) {
  const q = P.at(u, v, d), n = P.n(u);
  k.shade(col, s);
  return k.v(q[0], q[1], q[2], n[0], 0, n[1], u, v);
}
function oval(k: Kit, P: Panel, cu: number, cv: number, ru: number, rv: number, rot: number, d: number, col: number, seg = 10, taper = 0) {
  const c = Math.cos(rot), s = Math.sin(rot), at = (a: number, b: number, sh: number) => dot(k, P, cu + a * c - b * s, cv + a * s + b * c, d, col, sh);
  const m = at(0, 0, 1.12), ring: number[] = [];
  for (let i = 0; i < seg; i++) { const an = (i / seg) * Math.PI * 2, x = Math.cos(an); ring.push(at(x * ru, Math.sin(an) * (1 - taper * Math.max(0, -x)) * rv, 0.86 + 0.14 * Math.sin(an))); }
  for (let i = 0; i < seg; i++) tri(k, m, ring[i], ring[(i + 1) % seg]);
}
function shard(k: Kit, P: Panel, pts: number[][], d: number, col: number) {
  const ids = pts.map(([u, v]) => dot(k, P, u, v, d, col, 0.95));
  for (let i = 1; i + 1 < ids.length; i++) tri(k, ids[0], ids[i], ids[i + 1]);
}
function fish(k: Kit, P: Panel, u: number, v: number, L: number, dir: number, body: number, mark: number, d = 0.012) {
  const h = L * 0.22, rot = dir > 0 ? 0.08 : Math.PI - 0.08, X = (a: number) => u + dir * a * L;
  shard(k, P, [[X(-0.3), v], [X(-0.6), v + h], [X(-0.5), v]], d, mark);
  shard(k, P, [[X(-0.3), v], [X(-0.5), v], [X(-0.6), v - h]], d, mark);
  shard(k, P, [[X(-0.18), v + h * 0.6], [X(-0.22), v + h * 1.35], [X(0.12), v + h * 0.8]], d, mark);
  oval(k, P, u, v, L * 0.42, h, rot, d + 0.002, body, 12, 0.65);
  oval(k, P, X(0.04), v - h * 0.38, L * 0.26, h * 0.38, rot, d + 0.005, mix(body, 0xf0ead8, 0.5), 8, 0.5);
  for (const a of [-0.14, -0.02, 0.1]) oval(k, P, X(a), v + h * 0.15, L * 0.025, h * 0.62, 0, d + 0.007, mark, 6);
  oval(k, P, X(0.26), v + h * 0.22, L * 0.04, L * 0.04, 0, d + 0.007, 0xeee8d8, 6);
  oval(k, P, X(0.265), v + h * 0.22, L * 0.022, L * 0.022, 0, d + 0.01, 0x1a1c20, 5);
}
function turtle(k: Kit, P: Panel, u: number, v: number, L: number, d = 0.012) {
  const skin = 0xa8b08a;
  for (const [a, b, r] of [[0.18, 0.2, 0.8], [0.2, -0.2, -0.8], [-0.3, 0.15, 2.5], [-0.3, -0.15, -2.5]]) oval(k, P, u + a * L, v + b * L, L * 0.2, L * 0.065, r, d, skin, 8, 0.5);
  oval(k, P, u + L * 0.46, v + L * 0.03, L * 0.12, L * 0.09, 0, d, skin, 8);
  oval(k, P, u, v, L * 0.38, L * 0.25, 0, d + 0.003, 0xd8cca0, 12);
  oval(k, P, u, v, L * 0.33, L * 0.21, 0, d + 0.006, 0x6a5a3c, 12);
  for (const [a, b] of [[-0.17, 0], [0, 0.01], [0.17, 0], [-0.09, 0.11], [0.09, 0.11], [-0.09, -0.1], [0.09, -0.1]]) oval(k, P, u + a * L, v + b * L, L * 0.07, L * 0.05, 0, d + 0.009, 0xa48c58, 6);
  oval(k, P, u + L * 0.51, v + L * 0.06, L * 0.022, L * 0.022, 0, d + 0.004, 0x1a1c20, 5);
}
function duck(k: Kit, P: Panel, u: number, v: number, L: number, d = 0.012) {
  shard(k, P, [[u - L * 0.3, v + L * 0.06], [u - L * 0.55, v + L * 0.13], [u - L * 0.3, v - L * 0.08]], d, 0x34343a);
  oval(k, P, u - L * 0.05, v, L * 0.36, L * 0.15, 0, d + 0.003, 0xc4c0b6, 12);
  oval(k, P, u + L * 0.2, v + L * 0.01, L * 0.15, L * 0.14, 0, d + 0.006, 0x6e4434, 10);
  oval(k, P, u - L * 0.1, v + L * 0.05, L * 0.22, L * 0.075, 0.1, d + 0.006, 0x8c8272, 8);
  oval(k, P, u - L * 0.1, v + L * 0.01, L * 0.1, L * 0.028, 0.1, d + 0.009, 0x46509a, 6);
  oval(k, P, u + L * 0.24, v + L * 0.14, L * 0.075, L * 0.035, 0, d + 0.008, 0xe8e8e4, 6);
  oval(k, P, u + L * 0.27, v + L * 0.24, L * 0.11, L * 0.1, 0, d + 0.009, 0x2c6a48, 10);
  shard(k, P, [[u + L * 0.35, v + L * 0.27], [u + L * 0.5, v + L * 0.21], [u + L * 0.35, v + L * 0.19]], d + 0.01, 0xd8b040);
  oval(k, P, u + L * 0.31, v + L * 0.27, L * 0.018, L * 0.018, 0, d + 0.012, 0x141414, 5);
}

const ripple = (u: number, v: number) => {
  const wave = Math.sin(u * 2.1 + Math.sin(u * 0.7) * 2.5 + v * 9) * 0.5 + 0.5;
  return mix(mix(0x4c80bc, 0x8cb6dc, wave * 0.8), 0x6aa6b8, noise(u * 1.1, v * 3, 3) * 0.5);
};

function arc(k: Kit, P: Panel, cu: number, cv: number, R: number, w: number, a0: number, a1: number, d: number, col: number, H: number, seg = 10) {
  let p = -1, q = -1;
  for (let i = 0; i <= seg; i++) {
    const a = lerp(a0, a1, i / seg), ww = w * Math.sin((Math.PI * (i + 0.5)) / (seg + 1)), c = Math.cos(a), s = Math.sin(a);
    const A = dot(k, P, cu + c * (R - ww), clamp(cv + s * (R - ww), 0.005, H - 0.005), d, col, 1), B = dot(k, P, cu + c * (R + ww), clamp(cv + s * (R + ww), 0.005, H - 0.005), d, col, 1.05);
    if (i) quad4(k, p, q, B, A);
    p = A; q = B;
  }
}

function mosaic(o: Sink, P: Panel, W: number, H: number) {
  const tile = (k: Kit, u0: number, v0: number, u1: number, v1: number, d: number, col: number, s: number) =>
    quad4(k, dot(k, P, u0, v0, d, col, s), dot(k, P, u1, v0, d, col, s), dot(k, P, u1, v1, d, col, s), dot(k, P, u0, v1, d, col, s));
  const base = o.flat.paint('matte', 0x5a8cc0, 1, 0.1), n = o.near ? 1 : Math.ceil(W / (o.lod ? 3 : 0.5));
  for (let i = 0; i < n; i++) tile(base, (W * i) / n, 0, (W * (i + 1)) / n, H, 0.004, o.near ? 0x7c90a4 : ripple((W * i) / n, H / 2), 0.95);
  if (!o.near) return;
  const r = rng(77), m = P.at(W / 2, 0, 0), k = o.fine(m[0], m[2]).paint('matte', 0x5a8cc0, 1, 0.1);
  const nv = 6, nu = Math.round(W / (H / nv));
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const u0 = (W * i) / nu, v0 = (H * j) / nv, g = 0.0025;
    tile(k, u0 + g, v0 + g, (W * (i + 1)) / nu - g, (H * (j + 1)) / nv - g, 0.008, ripple(u0, v0), span(r, 0.9, 1.1));
  }
  const pal = [[0xc86a4a, 0xe0c080], [0xd0a050, 0x98603a], [0x84a070, 0x4a6450], [0xc8c0b0, 0x707a84], [0xd09a98, 0xa05a68]];
  const slots = Math.max(1, Math.floor(W / 1.15)), S = Math.min(0.5, H * 0.95);
  for (let i = 0; i < slots; i++) {
    const u = ((i + 0.5) / slots) * W + span(r, -0.08, 0.08), kind = i % 5;
    arc(k, P, u, H * 0.5, H * 0.44, 0.018, 0.3 + i, 2.6 + i, 0.01, 0xb4d0e8, H);
    arc(k, P, u, H * 0.5, H * 0.36, 0.012, 3.4 + i, 5.4 + i, 0.01, 0x3c6ca8, H);
    for (let j = 0; j < 3; j++) { const a = ((i + 0.95) / slots) * W - 0.12 + j * 0.05, hh = H * span(r, 0.3, 0.55); if (a < W - 0.1) shard(k, P, [[a, 0.01], [a + 0.035, 0.01], [a + span(r, -0.06, 0.08), hh]], 0.011, 0x5c8a68); }
    if (kind === 0) duck(k, P, u, H * 0.46, S * 0.95);
    else if (kind === 2) turtle(k, P, u, H * 0.5, S);
    else { const [a, b] = pick(r, pal); fish(k, P, u, H * span(r, 0.4, 0.6), S * span(r, 0.8, 1), r() < 0.5 ? 1 : -1, a, b); }
    if (i < slots - 1) { const [a, b] = pick(r, pal); fish(k, P, ((i + 1) / slots) * W, H * 0.74, 0.18, i % 2 ? 1 : -1, a, b); }
    for (let j = 0; j < 3; j++) oval(k, P, clamp(u + span(r, -0.5, 0.5), 0.05, W - 0.05), H * span(r, 0.15, 0.9), 0.012, 0.012, 0, 0.011, 0xd4e4ee, 5);
  }
}

const RAIL = 0x73785c;
function guardRail(o: Sink, line: P3[], h = 1.0) {
  const k = o.mid.paint('painted', RAIL, 1, 0.3), up = (p: P3, y: number) => [p[0], p[1] + y, p[2]];
  if (o.lod) { for (let i = 0; i + 1 < line.length; i++) k.strut(up(line[i], h), up(line[i + 1], h), 0.06); return; }
  k.pipe(line.map((p) => up(p, h)), 0.03, 8, true);
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i], b = line[i + 1], len = Math.hypot(b[0] - a[0], b[2] - a[2]);
    if (len < 0.1) continue;
    const at = (t: number, y = 0) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t) + y, lerp(a[2], b[2], t)];
    const yaw = Math.atan2(b[0] - a[0], b[2] - a[2]), bays = Math.max(1, Math.round(len / 1.8));
    k.strut(at(0, h - 0.11), at(1, h - 0.11), 0.04, 0.04);
    k.strut(at(0, 0.12), at(1, 0.12), 0.04, 0.04);
    for (let j = i ? 1 : 0; j <= bays; j++) {
      const p = at(j / bays);
      k.frame(p[0], p[1], p[2], yaw).box(0, -0.01, 0, 0.05, h + 0.01, 0.05);
      k.box(0, -0.01, 0, 0.14, 0.025, 0.14);
      k.frame(0, 0, 0, 0);
    }
    if (!o.near) continue;
    const per = Math.max(1, Math.round(len / bays / 0.13));
    for (let j = 0; j < bays; j++) {
      const m = at((j + 0.5) / bays), f = o.fine(m[0], m[2]).paint('painted', RAIL, 1, 0.3);
      for (let q = 1; q < per; q++) { const t = (j + q / per) / bays; f.tube(at(t, 0.12), at(t, h - 0.11), 0.011, 4); }
    }
  }
}

function outfall(o: Sink, p: P3, n: number[], R = 0.26) {
  if (!o.near) return;
  const k = o.fine(p[0], p[2]), t = [-n[1], n[0]], seg = 14;
  const at = (a: number, r: number, d: number, nr: number, nd: number, col: number, s: number) => {
    const c = Math.cos(a), u = Math.sin(a);
    k.shade(col, s);
    return k.v(p[0] + t[0] * c * r + n[0] * d, p[1] + u * r, p[2] + t[1] * c * r + n[1] * d, t[0] * c * nr + n[0] * nd, u * nr, t[1] * c * nr + n[1] * nd, a * R, d + r);
  };
  const C = 0xf0ece4;
  k.paint('concrete', C, 1.1, 0.4);
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * 6.2832, b = ((i + 1) / seg) * 6.2832, ri = R * 0.8;
    quad4(k, at(a, R, -0.3, 1, 0, C, 0.6), at(b, R, -0.3, 1, 0, C, 0.6), at(b, R, 0, 1, 0, C, 1.05), at(a, R, 0, 1, 0, C, 1.05));
    quad4(k, at(a, R, 0, 0, 1, C, 1.15), at(b, R, 0, 0, 1, C, 1.15), at(b, ri, 0, 0, 1, C, 1.1), at(a, ri, 0, 0, 1, C, 1.1));
    quad4(k, at(a, ri, 0, -1, 0, C, 0.7), at(b, ri, 0, -1, 0, C, 0.7), at(b, ri, -0.16, -1, 0, C, 0.12), at(a, ri, -0.16, -1, 0, C, 0.12));
  }
  k.paint('matte', 0x0c0c0a, 1, 0);
  const m = at(0, 0, -0.16, 0, 1, 0x0c0c0a, 1);
  for (let i = 0; i < seg; i++) tri(k, m, at((i / seg) * 6.2832, R * 0.8, -0.16, 0, 1, 0x0c0c0a, 1), at(((i + 1) / seg) * 6.2832, R * 0.8, -0.16, 0, 1, 0x0c0c0a, 1));
}


type Kind = Parameters<Creek['copies']>[0][number]['kind'];
type Planting = Parameters<Creek['copies']>[0];

interface Lay {
  finish: Finish | ((j: number, i: number) => Finish);
  shade?: (i: number, j: number) => number;
  trees?: boolean;
  key?: string;
  solid?: (y: number) => number;
  keep?: number[];
  tail?: { finish: Finish; from: (j: number) => number };
}

class Loft {
  g: P3[][];
  ring: XZ[];
  constructor(g: P3[][]) {
    this.g = g;
    const n = g.length - 1, m = g[0].length - 1, xz = (p: P3): XZ => [p[0], p[2]];
    this.ring = [...g.map((r) => xz(r[0])), ...g[n].slice(1, m).map(xz), ...g.map((r) => xz(r[m])).reverse(), ...g[0].slice(1, m).reverse().map(xz)];
  }
  static between(A: XZ[], B: XZ[], n: number, m: number, y: (x: number, z: number, u: number, v: number) => number, S?: XZ[], E?: XZ[]) {
    const a = resample(A, n), b = resample(B, n), s = S && resample(S, m), e = E && resample(E, m);
    return new Loft(a.map((p, i) => Array.from({ length: m + 1 }, (_, j) => {
      const u = i / n, v = j / m;
      let x = lerp(p[0], b[i][0], v), z = lerp(p[1], b[i][1], v);
      if (s) { x += (s[j][0] - lerp(a[0][0], b[0][0], v)) * (1 - u); z += (s[j][1] - lerp(a[0][1], b[0][1], v)) * (1 - u); }
      if (e) { x += (e[j][0] - lerp(a[n][0], b[n][0], v)) * u; z += (e[j][1] - lerp(a[n][1], b[n][1], v)) * u; }
      return [x, y(x, z, u, v), z];
    })));
  }
  at(u: number, v: number): P3 {
    const n = this.g.length - 1, m = this.g[0].length - 1, fu = clamp(u, 0, 1) * n, fv = clamp(v, 0, 1) * m, i = Math.min(n - 1, Math.floor(fu)), j = Math.min(m - 1, Math.floor(fv));
    return [0, 1, 2].map((e) => lerp(lerp(this.g[i][j][e], this.g[i][j + 1][e], fv - j), lerp(this.g[i + 1][j][e], this.g[i + 1][j + 1][e], fv - j), fu - i));
  }
  col(j: number) { return this.g.map((r) => r[j]); }
  row(i: number) { return this.g[i < 0 ? this.g.length + i : i]; }

  lay(c: Creek, o: Lay) {
    const g = this.g, n = g.length - 1, m = g[0].length - 1, pos: number[] = [], idx: number[] = [];
    g.forEach((r, i) => r.forEach((p, j) => {
      pos.push(p[0], o.solid ? o.solid(p[1]) : p[1], p[2]);
      if (i && j) { const d = i * (m + 1) + j, a = d - m - 2; idx.push(a, a + 1, d, a, d, d - 1); }
    }));
    for (let i = 0; i < idx.length; i += 3) {
      const [a, b, d] = [idx[i] * 3, idx[i + 1] * 3, idx[i + 2] * 3];
      if ((pos[b] - pos[a]) * (pos[d + 2] - pos[a + 2]) - (pos[b + 2] - pos[a + 2]) * (pos[d] - pos[a]) > 0) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
    }
    const fin = (j: number, i = n >> 1) => (typeof o.finish === 'function' ? o.finish(j, i) : o.finish);
    c.reshape({ ring: this.ring, pos, idx, finish: null, edge: null, trees: o.trees ?? false, key: o.key ?? fin(m - 1).ground ?? 'concrete' });
    const N = g.map((r, i) => r.map((_, j) => {
      const a = g[Math.max(0, i - 1)][j], b = g[Math.min(n, i + 1)][j], p = r[Math.max(0, j - 1)], q = r[Math.min(m, j + 1)];
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], v = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
      let w = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const l = (Math.hypot(w[0], w[1], w[2]) || 1) * (w[1] < 0 ? -1 : 1);
      w = w.map((e) => e / l);
      return w[1] > 0.1 ? w : [0, 1, 0];
    }));
    const mid = g[n >> 1][m >> 1];
    c.draw(mid[0], mid[2], (s) => {
      const thin = (len: number, step: number, keep: number[] = []) => {
        const out = new Set([0, len, ...keep]);
        for (let i = step; i < len; i += step) out.add(i);
        return [...out].sort((a, b) => a - b);
      };
      const I = thin(n, s.lod ? 4 : 1), J = thin(m, s.lod ? 3 : 1, o.keep);
      for (let b = 0; b + 1 < J.length; b++) {
        const j0 = J[b], j1 = J[b + 1];
        if (o.tail) {
          const T = o.tail, cutAt = [j0, j1].map((j) => clamp(T.from(j), 0.05, 0.98) * n);
          const vert = (f: Finish, j: number, t: number) => {
            const i = Math.min(n - 1, Math.floor(t)), p = [0, 1, 2].map((e) => lerp(g[i][j][e], g[i + 1][j][e], t - i)), q = [0, 1, 2].map((e) => lerp(N[i][j][e], N[i + 1][j][e], t - i));
            return surface(s, f, p[0], p[2], o.shade ? o.shade(i, j) : 1).v(p[0], p[1], p[2], q[0], q[1], q[2], p[0], p[2]);
          };
          for (const [f, lo, hi] of [[fin(j0), [0, 0], cutAt], [T.finish, cutAt, [n, n]]] as [Finish, number[], number[]][]) {
            const mesh = f.ground !== undefined ? s.world.g : s.flat, span2 = Math.max(hi[0] - lo[0], hi[1] - lo[1]), k = Math.max(1, Math.round(span2 / (s.lod ? 5 : 1.5)));
            let prev: number[] = [];
            for (let a = 0; a <= k; a++) {
              const cur = [vert(f, j0, lerp(lo[0], hi[0], a / k)), vert(f, j1, lerp(lo[1], hi[1], a / k))];
              if (a) { mesh.up(prev[0], prev[1], cur[1]); mesh.up(prev[0], cur[1], cur[0]); }
              prev = cur;
            }
          }
          continue;
        }
        let prev: number[] = [], was: Finish | undefined;
        for (let a = 0; a + 1 < I.length; a++) {
          const f = fin(j0, I[a]);
          const pair = (i: number) => [j0, j1].map((j) => {
            const p = g[i][j], q = N[i][j], mesh = surface(s, f, p[0], p[2], o.shade ? o.shade(i, j) : 1);
            return mesh.v(p[0], p[1], p[2], q[0], q[1], q[2], p[0], p[2]);
          });
          if (f !== was) prev = pair(I[a]);
          const cur = pair(I[a + 1]), mesh = f.ground !== undefined ? s.world.g : s.flat;
          mesh.up(prev[0], prev[1], cur[1]); mesh.up(prev[0], cur[1], cur[0]);
          prev = cur; was = f;
        }
      }
    });
    return this;
  }
}

function skirt(c: Creek, edge: P3[], out: (i: number) => XZ, f: Finish, drop: number | ((p: P3) => number) = 0.4, both = false) {
  const m = edge[edge.length >> 1];
  c.draw(m[0], m[2], (o) => {
    const k = f.ground !== undefined ? surface(o, f, m[0], m[2], 0.8) : paint(o.flat, f, 0.8), step = o.lod ? 4 : 1;
    for (let i = 0; i < edge.length - 1; i += step) {
      const a = edge[i], b = edge[Math.min(edge.length - 1, i + step)], d = out(i);
      const lo = (p: P3) => [p[0], typeof drop === 'number' ? p[1] - drop : Math.min(p[1], drop(p)) - 0.2, p[2]];
      const q = [lo(a), lo(b), b, a], uv = q.map((p) => [p[0] * d[1] - p[2] * d[0], p[1]]);
      quad(k, q, [d[0], 0, d[1]], uv);
      if (both) quad(k, q, [-d[0], 0, -d[1]], uv);
    }
  });
}

function lipOver(c: Creek, edge: P3[], out: (i: number) => XZ, f: Finish, w = 0.35) {
  const m = edge[edge.length >> 1];
  c.draw(m[0], m[2], (o) => {
    const step = o.lod ? 4 : 1;
    for (let i = 0; i < edge.length - 1; i += step) {
      const j = Math.min(edge.length - 1, i + step), far = (k: number) => { const p = edge[k], d = out(k), x = p[0] + d[0] * w, z = p[2] + d[1] * w; return [x, c.grade(x, z) - 0.02, z]; };
      const q = [edge[i], edge[j], far(j), far(i)], mesh = surface(o, f, q[0][0], q[0][2]);
      quad(mesh, q, [0, 1, 0], q.map((p) => [p[0], p[2]]));
    }
  });
}

function fringe(c: Creek, edge: P3[], toward: P3[], f: Finish, reach: number, seed: number) {
  const m = edge[edge.length >> 1];
  c.draw(m[0], m[2], (o) => {
    if (!o.near) return;
    const r = rng(seed), v = (p: P3, k = 1) => surface(o, f, p[0], p[2], k).v(p[0], p[1] + 0.012, p[2], 0, 1, 0, p[0], p[2]);
    let prev: number[] | undefined;
    for (let i = 0; i + 1 < edge.length; i++) {
      const n = Math.max(1, Math.round(Math.hypot(edge[i + 1][0] - edge[i][0], edge[i + 1][2] - edge[i][2]) / 0.16));
      for (let j = i ? 1 : 0; j <= n; j++) {
        const a = [0, 1, 2].map((e) => lerp(edge[i][e], edge[i + 1][e], j / n)), b = [0, 1, 2].map((e) => lerp(toward[i][e], toward[i + 1][e], j / n));
        const l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, t = Math.min(0.8, (reach * (0.15 + 0.85 * r()) * (0.4 + 1.2 * noise(a[0] * 0.8, a[2] * 0.8, seed))) / l);
        const cur = [v(a), v([0, 1, 2].map((e) => lerp(a[e], b[e], t)), 0.85)];
        if (prev) { o.world.g.up(prev[0], prev[1], cur[1]); o.world.g.up(prev[0], cur[1], cur[0]); }
        prev = cur;
      }
    }
  });
}

const CORE: Finish = { layer: 'stone', tint: 0xc8c2b8, k: 0.75, wear: 0.5 };
const BED: Finish = { layer: 'ballast', tint: 0xb0a898, k: 0.65, wear: 0.3 };
const MULCH: Finish = { layer: 'earth', ground: 'mulch', tint: 0xd8dcd8, k: 1.05 };
const GRAVEL: Finish = { layer: 'ballast', tint: 0xf0dcc0, k: 0.95, wear: 0.1 };
const GRASS: Finish = FINISH.grass;
const LEAFY: Finish = { layer: 'turf', ground: 'grass', tint: 0x9cb070, k: 0.62 };

function toPath(c: Creek, p: XZ, d: XZ, max: number, pad = 0.05) {
  for (let s = 0.2; s < max; s += 0.05) if (c.onWay(p[0] + d[0] * s, p[1] + d[1] * s, pad)) return s;
  return max;
}

function zAt(p: XZ[], x: number) {
  for (let i = 1; i < p.length; i++) if (x <= p[i][0] || i === p.length - 1) return lerp(p[i - 1][1], p[i][1], clamp((x - p[i - 1][0]) / (p[i][0] - p[i - 1][0] || 1), 0, 1));
  return p[0][1];
}


const HX = -131.2;
const ZS = -405.9, ZN = -412.3;
const PIER = 0.75;
const BARREL = 2.0;
const CLEAR = 2.75;
const THICK = 0.5;
const OUT = -432.6;
export const EXIT_X = -106;

const bar = (x: number) => {
  const lobes = 1.35 + 0.45 * Math.sin(x * 0.75 + 1) + 0.25 * Math.sin(x * 1.9) + 0.5 * (noise(x * 2.2, 5, 6) - 0.5);
  return smooth(-119, -114, x) * (1 - smooth(-102, -98, x)) * lobes;
};

let plan: ReturnType<typeof layout> | undefined;
function layout() {
  const S = stretchesOf('nc-wright')[0], secs = sections(S, { active: true }, 'lowered'), end = secs[secs.length - 1];
  const L = end.halves[0], R = end.halves[1], level = end.level;
  const south = across(end.st, R.o[SHORE]), north = across(end.st, -L.o[SHORE]);
  const S0 = curve([[HX, ZS], [-128.5, -407.1], [-125.5, -408.5], [-122, -409.9], [-118, -411.1], [-113, -411.9], [-106, -412.2], [-100, -412.3], south], 1.2);
  const N0 = curve([[HX, ZN], [-128.8, -413.3], [-126, -414.9], [-123, -416.5], [-119.8, -417.9], [-116, -418.9], [-111, -419.35], [-103, -419.47], north], 1.2);
  return { end, L, R, level, S0, N0, X: end.st.x };
}
const site = () => (plan ??= layout());

const ROCKS: [number, number, number][] = [[-126.2, -413.9, 0.35], [-125.5, -414.6, 0.22], [-120.4, -411.3, 0.3], [-108.5, -414.6, 0.32], [-107.8, -414.9, 0.2], [-110.5, -418.5, 0.3], [-114.5, -418.2, 0.25]];

function channel(d: Channel): Partial<Channel> {
  const { S0, N0, X, level } = site(), s = S0[S0.length - 1], n = N0[N0.length - 1];
  const ring: XZ[] = [[HX - BARREL, ZS - PIER], [HX, ZS - PIER], ...S0, [X + 0.5, s[1]], [X + 0.5, n[1]], ...N0.slice().reverse(), [HX, ZN + PIER], [HX - BARREL, ZN + PIER]];
  const first = d.course[0], last = d.course[d.course.length - 1], before = d.course[d.course.length - 2];
  const at = (x: number, rough: number, speed: number) => ({ at: [x, (zAt(S0, x) + zAt(N0, x)) / 2] as XZ, level: Math.max(level, lerp(first.level, level, (x - HX) / (X - HX))), depth: 0.4, speed, rough });
  const barEdge = S0.filter((p) => bar(p[0]) > 0.3).map((p): XZ => [p[0], p[1] - bar(p[0]) * 0.8]);
  return {
    outline: [area(ring) < 0 ? ring.reverse() : ring],
    replaces: [[HX - 3, -402], [-118, -406], [X, -410], [X, -423], [-118, -422], [HX - 3, -415]],
    course: [{ ...at(HX, 0.4, 0.45), at: [HX - BARREL, (ZS + ZN) / 2] }, at(HX, 0.4, 0.45), at(-124, 0.25, 0.3), at(-114, 0.15, 0.25), at(-104, 0.15, 0.25), before, last],
    edge: 'stone',
    edges: [{ edge: 'natural', line: barEdge }],
    rocks: ROCKS.map(([x, z, r]) => ({ at: [x, z] as XZ, r, top: level + r * 0.4 })),
    covers: [{ outline: [[HX - BARREL - 0.5, ZS + 0.5], [HX + 0.2, ZS + 0.5], [HX + 0.2, ZN - 0.5], [HX - BARREL - 0.5, ZN - 0.5]], under: level + CLEAR, top: level + 4.2 }],
  };
}

function lowered(c: Creek) {
  const { end, L: SL, R: SR, level: W, S0, N0, X } = site();
  const G = (x: number, z: number) => c.grade(x, z);
  const look: Look = { water: W };
  c.run.ownEnd(0, { collide: false });
  c.clipWalls((x, z) => x < X && x > -140 && z > -436 && z < -400);
  for (const it of c.items(20)) if (it.inferred && it.x > -133.5 && it.x < X && it.z > -434 && it.z < -402) c.remove(it);

  const south = new Line(S0), north = new Line(N0);
  const plants: Planting = [];
  const R = c.rng('plants');
  const put = (kind: Kind, x: number, z: number, s = 1, tall = 1, color?: number, sink = 0.04) =>
    plants.push({ kind, x, z, y: c.ground(x, z) - sink, sx: s, sy: s * tall, sz: s, ...(color ? { color } : {}) });

  const under: XZ[] = [...c.run.secs.map((q) => across(q.st, -q.halves[0].o[RIM] - 0.1)), ...c.run.secs.slice().reverse().map((q) => across(q.st, q.halves[1].o[RIM] + 0.1))];
  c.reshape({ ring: under, y: W - 0.3, finish: null, edge: null, trees: false, collide: false });

  const bed = W - 0.4, seamBed = SL.y[0];
  const rows = 64, cols = [0, 0.45, 0.8, 1.15, 1.8, -0.45, -0.65, -0.85, -1];
  const bedL = new Loft(Array.from({ length: rows + 1 }, (_, i) => {
    const x = lerp(HX, X, i / rows), zs = zAt(S0, x), zn = zAt(N0, x), w = zs - zn, b = bar(x), e = Math.max(b, 0.5);
    const floor = lerp(bed, seamBed, smooth(X - 6, X, x));
    return cols.map((q, j) => {
      const d = q >= 0 ? (j === 1 ? q * e * (0.6 + 0.8 * noise(x * 1.6, 2, 11)) : j < 3 ? q * e : j === 3 ? e + 0.15 + 0.5 * noise(x * 0.9, 4, 12) : e + 1.0) : Math.max(e + 1.2 + (j - 5) * 0.3, -q * w);
      const deep = floor - 0.1 * Math.sin((Math.min(d, w) / w) * Math.PI) * smooth(HX, HX + 6, x) * (1 - smooth(X - 6, X, x));
      const lift = [0.26, 0.17, 0.03, -0.16][j];
      const y = lift === undefined ? deep : lerp(deep, W + lift + 0.12 * (noise(x * 0.8, j * 1.7, 2) - 0.4), smooth(0.1, 0.6, b));
      return [x, y, zs - (j === 0 ? -0.08 : j === cols.length - 1 ? w + 0.08 : Math.min(d, w))];
    });
  }));
  const MUD: Finish = { layer: 'earth', ground: 'dirt', tint: 0xc0b8a0, k: 0.75 };
  const TURF: Finish = { layer: 'turf', ground: 'grass', tint: 0xd0c098, k: 0.72 };
  bedL.lay(c, { finish: (j, i) => (j < 2 && bedL.g[i][j + 1][1] > W + 0.02 ? TURF : j < 3 ? MUD : BED), shade: (i, j) => (j < 4 ? 0.75 + 0.3 * smooth(W - 0.1, W + 0.2, bedL.g[i][j][1]) : 1), key: 'water', solid: (y) => Math.max(y, W - 0.3), keep: [2, 4] });
  const barrel: XZ[] = [[HX - BARREL - 0.05, ZS - PIER + 0.1], [HX + 0.05, ZS - PIER + 0.1], [HX + 0.05, ZN + PIER - 0.1], [HX - BARREL - 0.05, ZN + PIER - 0.1]];
  c.reshape({ ring: barrel, y: bed, finish: BED, edge: null, trees: false });

  const walkX = (z: number) => HX - 0.5 - toPath(c, [HX - 0.5, z], [-1, 0], 4, 0);
  const walkY = (z: number) => G(walkX(z), z) + 0.025;
  const deck = walkY(-409);

  const NS = 32;
  const upper: XZ[] = Array.from({ length: NS + 1 }, (_, i) => (i === NS ? S0[S0.length - 1] : south.pt((south.len * i) / NS)));
  const reach: number[] = [], dirs: XZ[] = [];
  upper.forEach((p, i) => {
    const [, , dx, dz] = south.at((south.len * i) / NS);
    const t = smooth(0, 4, i) * (1 - smooth(NS - 4, NS, i)), ax = lerp(0, -dz, t), az = lerp(1, dx, t), l = Math.hypot(ax, az);
    const d: XZ = [ax / l, az / l];
    dirs.push(d);
    reach.push(clamp(toPath(c, p, d, 5) + 0.02, 1.0, lerp(2.0, 4.5, smooth(0, 6, i))));
  });
  const back: XZ[] = upper.map((p, i) => [p[0] + dirs[i][0] * reach[i], p[1] + dirs[i][1] * reach[i]]);
  const backL = new Line(back);
  const crest: number[] = upper.map((p, i) => {
    const y = G(back[i][0], back[i][1]) + 0.1;
    const near = Math.max(y, lerp(deck - 0.05, y, smooth(0, 14, i)));
    return lerp(near, SR.y[RIM], smooth(X - 8, X - 0.5, p[0]));
  });
  const crestAt = (s: number) => { const f = clamp(s / south.len, 0, 1) * NS, i = Math.min(NS - 1, Math.floor(f)); return lerp(crest[i], crest[i + 1], f - i); };
  const sCols = [0, 0.25, 0.6, 0.88, 1];
  const southBank = new Loft(upper.map((p, i) => sCols.map((v, j) => {
    const x = lerp(p[0], back[i][0], v), z = lerp(p[1], back[i][1], v);
    const y = lerp(crest[i], G(back[i][0], back[i][1]), v);
    return [x, j === 1 ? lerp(y, SR.y[RIM], smooth(X - 8, X - 0.5, p[0])) : y, z];
  }))).lay(c, { finish: MULCH, shade: (i, j) => (j === 0 ? 0.7 : j === 4 ? 0.65 : 0.85 + 0.3 * noise(i * 0.4, j, 23)) });
  skirt(c, southBank.col(4), (i) => dirs[i], MULCH, 0.3);
  lipOver(c, southBank.col(4), (i) => dirs[i], MULCH, 0.25);
  fringe(c, southBank.col(4), southBank.col(4).map((p, i) => [p[0] + dirs[i][0] * 0.5, G(p[0] + dirs[i][0] * 0.5, p[2] + dirs[i][1] * 0.5) + 0.02, p[2] + dirs[i][1] * 0.5]), MULCH, 0.1, 9);
  skirt(c, southBank.row(0), () => [-1, 0], MULCH, (p) => G(p[0] - 0.2, p[2]) - 0.1, true);
  lipOver(c, southBank.row(0), () => [-1, 0], GRASS, 0.4);
  skirt(c, southBank.row(-1), () => [1, 0], CORE, (p) => Math.min(G(p[0], p[2]), p[1] - 0.2), true);
  const drain = [11.5, W + 0.75, 0.24];
  addWall(c, { line: south, side: -1, seed: 11, cap: 0.55, holes: [drain], foot: () => W - 0.3, top: (s) => crestAt(s) + 0.04 }, look);
  {
    const [x, z, dx, dz] = south.at(drain[0]), n = [dz, -dx];
    c.draw(x, z, (o) => outfall(o, [x + n[0] * 0.08, drain[1], z + n[1] * 0.08], n, 0.27));
  }

  const sN = (x: number) => north.project(x, zAt(N0, x))[0];
  const sA = sN(-126.4), sB = sN(-122.8), sC = sN(-119.2);
  const w1 = curve([north.pt(sA), [-124.4, -417.2], [-122.8, -419.6], [-122.2, -422.5], [-122.2, -426.5], [-122.3, OUT]], 1);
  const w2 = curve([north.pt(sB), [-120.9, -418.6], [-119.4, -421], [-118.8, -424], [-118.7, -428], [-118.7, OUT]], 1);
  const w3 = curve([north.pt(sC), [-117.6, -420.6], [-116.2, -422.6], [-115.5, -425.5], [-115.5, -429], [-115.6, OUT]], 1);

  const high = (x: number, z: number) => {
    const g = G(x, z), want = Math.max(g, deck - 0.05 - 0.015 * (x - HX));
    return lerp(want, g, smooth(-424, OUT, z));
  };
  const lip = SL.y[3];
  const bowl = (x: number, z: number) => {
    const d = zAt(N0, x) - z, far = zAt(N0, x) - OUT, t = clamp((d - 2.2) / (far - 2.2), 0, 1);
    const own = lerp(lip + 0.04 * Math.min(d, 2.2), G(x, OUT), lerp(t * 0.3 + t * t * 0.7, t * 0.6 + t * t * (3 - 2 * t) * 0.4, smooth(-117, -108, x)));
    const o = end.st.z - z, seam = o <= SL.o[RIM] ? heightOn(SL, Math.max(o, SL.o[SHORE] + 0.01)) : G(x, z);
    return lerp(own, seam, smooth(X - 12, X, x));
  };
  const fade = (z: number) => smooth(-424.5, -431, z);
  const tier = (share: number) => (x: number, z: number) => {
    const h = high(x, z), y = lerp(lip + 0.1, deck - 0.15, share) + 0.03 * Math.max(0, -420 - z);
    return lerp(Math.min(y, h), h, fade(z));
  };
  const t1 = tier(0.68), t2 = tier(0.4);
  const bowlW = (x: number, z: number) => lerp(bowl(x, z), Math.max(bowl(x, z), t2(x, z)), fade(z) * (1 - smooth(-116, -107, x)));
  const nose = (v: number) => 0.62 + 0.1 * Math.sin(v * Math.PI) + 0.05 * (noise(v * 5, 3, 4) - 0.5);
  const region = (Lw: XZ[], Rw: XZ[], a: number, b: number, n: number, m: number, y: (x: number, z: number) => number, f: Finish) => {
    const l = Loft.between(Lw, Rw, n, m, (x, z, u) => (u === 1 ? G(x, z) : y(x, z)), north.slice(a, b));
    return l.lay(c, { finish: f, shade: (_, j) => (j === 0 && f !== GRASS ? 0.65 : 1), key: 'grass', ...(f !== GRASS ? { tail: { finish: GRASS, from: (j: number) => nose(j / m) } } : {}) });
  };
  const r0 = region([[HX, ZN], [HX, OUT]], w1, 0, sA, 14, 6, high, GRASS);
  const r1 = region(w1, w2, sA, sB, 14, 6, t1, LEAFY);
  const r2 = region(w2, w3, sB, sC, 12, 6, t2, LEAFY);
  skirt(c, r0.col(0), () => [-1, 0], GRASS, (p) => G(p[0], p[2]), true);
  lipOver(c, r0.col(0).filter((p) => p[2] < ZN - 4.5), () => [-1, 0], GRASS);
  for (const r of [r0, r1, r2]) lipOver(c, r.row(-1), () => [0, -1], GRASS);

  const NB = 36, bCols = [0, 0.4, 1.1, 2.4, 3.8, 5, 6.5, 8.0, 9.5, 11, -1], side = new Line(w3), wEnd = w3[w3.length - 1];
  const r3 = new Loft(Array.from({ length: NB + 1 }, (_, i) => {
    const u = i / NB, p = north.pt(lerp(sC, north.len, u)), top: XZ = [lerp(wEnd[0], X, u), OUT], len = dist(p, top);
    return bCols.map((q, j) => {
      const wob = j === 2 ? 0.14 * Math.sin(p[0] * 0.6) + 0.12 * (noise(p[0] * 1.3, 7, 3) - 0.5) - 0.62 * smooth(X - 8, X - 1, p[0]) : 0;
      const v = q < 0 ? 1 : Math.min((q + wob) / len, 1 - (bCols.length - 1 - j) * 0.02);
      const e = side.pt(v * side.len), k = (1 - u) ** 2;
      const x = i === NB ? X : lerp(p[0], top[0], v) + (e[0] - lerp(w3[0][0], wEnd[0], v)) * k, z = lerp(p[1], top[1], v) + (e[1] - lerp(w3[0][1], wEnd[1], v)) * k;
      return [x, q < 0 ? G(x, z) : bowlW(x, z), z];
    });
  })).lay(c, { finish: (j) => (j < 2 ? GRAVEL : GRASS), trees: true, keep: [2, 7] });
  fringe(c, r3.col(2).slice(1, NB - 4), r3.col(1).slice(1, NB - 4), GRASS, 0.3, 5);
  lipOver(c, r3.col(bCols.length - 1), () => [0, -1], GRASS);
  skirt(c, r3.row(-1), () => [1, 0], GRASS, 0.4, true);

  const probe = (l: Line, s: number, d: number) => { const p = l.pt(clamp(s, 0.2, l.len - 0.05), d); return c.ground(p[0], p[1]); };
  const cutsN = [0, sA, sB, sC, north.len];
  for (let i = 0; i < 4; i++) {
    const a = cutsN[i], b = cutsN[i + 1], l = new Line(north.slice(a, b));
    const behind = (s: number) => probe(north, a + clamp(s, 0.5, b - a - 0.5), -0.4);
    let level = -Infinity; for (let s = 0; s <= l.len; s += 0.5) level = Math.max(level, behind(s));
    addWall(c, { line: l, side: 1, seed: 20 + i, cap: 0.5, foot: () => W - 0.3, top: (s) => (i < 3 ? level : (s < 4 ? Math.min(behind(s), bowl(north.pt(a + s)[0] + 3, north.pt(a + s)[1] - 0.4)) : behind(s))) + 0.04 }, look);
  }
  [w1, w2, w3].forEach((w, i) => {
    const l = new Line(w);
    let stop = l.len;
    for (let s = 3; s < l.len; s += 0.25) if (probe(l, s, -0.3) - probe(l, s, 0.3) < 0.16) { stop = s; break; }
    const cut = new Line(l.slice(0, stop));
    addWall(c, { line: cut, side: 1, seed: 30 + i, cap: 0.5, ends: [true, false], foot: (s) => probe(cut, Math.max(s, 0.4), 0.3) - 0.1, top: (s) => probe(cut, Math.max(s, 0.4), -0.3) + 0.05 - 0.2 * smooth(stop - 1.5, stop, s) }, look);
    if (stop < l.len - 0.5) skirt(c, resample(l.slice(stop, l.len), 6).map((p, k) => [p[0], probe(l, lerp(stop, l.len, k / 6), -0.1), p[1]]), () => [1, 0], GRASS, 0.4, true);
  });

  const ez = zAt(N0, EXIT_X), exW = 2.0, exRun = 0.42, exFoot = W - 0.3, exTop = bowl(EXIT_X, ez - 0.4) + 0.04;
  const nSteps = Math.ceil((exTop - exFoot) / 0.24), rise = (exTop - exFoot) / nSteps, ex0 = -(nSteps - 1) * exRun - 0.1;
  const E3 = (x: number, d: number, y: number): P3 => [EXIT_X + x, y, ez - d];
  const rampY = (d: number) => lerp(exFoot, exTop, clamp((d - ex0 + exRun * 0.6) / (-ex0 + exRun * 0.6 + 0.1), 0, 1));
  {
    const ds = [ex0 - exRun * 0.6 - 0.1, ex0 - exRun * 0.6, 0.1, 0.4], pos: number[] = [], idx: number[] = [];
    ds.forEach((d, i) => { pos.push(...E3(-exW / 2, d, rampY(d)), ...E3(exW / 2, d, rampY(d))); if (i) idx.push(2 * i - 2, 2 * i - 1, 2 * i + 1, 2 * i - 2, 2 * i + 1, 2 * i); });
    c.mesh(pos, idx);
  }
  c.draw(EXIT_X, ez + 1, (o) => {
    const q = rng(55);
    for (let i = 0; i < nSteps - 1; i++) {
      const a = ex0 + i * exRun, y = exFoot + (i + 1) * rise, h = exW / 2 + 0.25 + i * 0.12, inset = o.near ? 0.08 : 0, lo = W - 0.45;
      const k = o.mid.paint(STONE, 0xd8d4cc, 0.7, 0.5), s = h - inset, f = a + inset, t = y - inset, g = o.near ? 0.3 : 0.8;
      face(k, [E3(-s, f, lo), E3(s, f, lo), E3(s, f, t), E3(-s, f, t)], [0, 0, 1], 0xd8d4cc, [g * 0.6, g * 0.6, g, g]);
      face(k, [E3(-s, f, t), E3(s, f, t), E3(s, 0.1, t), E3(-s, 0.1, t)], [0, 1, 0], 0xd8d4cc, [g, g, g, g]);
      for (const e of [-1, 1]) face(k, [E3(e * s, f, lo), E3(e * s, 0.1, lo), E3(e * s, 0.1, t), E3(e * s, f, t)], [e, 0, 0], 0xd8d4cc, [g * 0.6, g * 0.6, g, g]);
      if (!o.near) continue;
      const n = i % 2 ? 3 : 2, cuts = [-h];
      for (let j = 1; j < n; j++) cuts.push(lerp(-h, h, j / n) + span(q, -0.2, 0.2));
      cuts.push(h);
      for (let j = 0; j < n; j++) {
        const m = E3((cuts[j] + cuts[j + 1]) / 2, a + span(q, -0.03, 0.03), y + span(q, -0.01, 0.01));
        capstone(o.fine(m[0], m[2]), q, look, m, [1, 0], [0, 1], cuts[j + 1] - cuts[j] - 0.015, exRun + 0.25, 0.02, 0, rise + 0.06);
      }
      for (const e of [-1, 1]) for (let j = 0; j < i; j++) {
        const d0 = a + 0.12, d1 = a + exRun + 0.1, m = E3(e * (h - 0.06), (d0 + d1) / 2, exFoot + j * rise - 0.02);
        slab(o.fine(m[0], m[2]), q, look, m, [0, -e], [e, 0], d1 - d0 + 0.1, rise, 0.3, 0.02);
      }
    }
  });

  if (c.run.ends[1].closed) {
    c.run.ownEnd(1);
    const zn = N0[N0.length - 1][1], zs = S0[S0.length - 1][1];
    const o0 = zs + 0.6, across1 = new Line([[X, o0], [X, zn - 8.5]]), inCut = (z: number) => z < zs + 0.08 && z > zn - 0.08;
    let weir = lip + 0.04; for (let z = zs - 0.2; z > zn + 0.2; z -= 0.5) weir = Math.max(weir, G(X + 0.3, z) + 0.08);
    const hiAt = (s: number) => { const z = o0 - s; return z > zn - 0.2 ? weir : Math.max(G(X + 0.3, z), c.ground(X - 0.1, z)) + 0.06; };
    addWall(c, { line: across1, side: -1, seed: 60, size: 1.25, cap: 0.6, cuts: [0.5, 0.54, o0 - zn - 0.06, o0 - zn + 0.06, o0 - zn + 0.1], foot: (s) => (inCut(o0 - s) ? W - 0.3 : c.ground(X - 0.1, o0 - s) - 0.1), top: hiAt }, look);
    const ledge = lerp(W, weir, 0.5);
    addWall(c, { line: new Line([[X - 0.7, zs + 0.1], [X - 0.7, zn - 0.1]]), side: -1, seed: 61, cap: 0.85, foot: () => W - 0.3, top: () => ledge }, look);
    c.platform([[X - 0.7, zs], [X, zs], [X, zn], [X - 0.7, zn]], ledge);
  }

  const z0 = ZS + 1.6, z1 = ZN - 5.2;
  const crown = W + CLEAR, top = Math.max(deck, walkY(z0), walkY(z1)) + 0.62;
  headwall(c, { z0, z1, crown, top, deck, look, street: walkY, edge: walkX });

  c.draw(-112, -416, (o) => {
    if (!o.near) return;
    const q = rng(91);
    for (const [x, z, r] of ROCKS) cobble(o.fine(x, z), q, x, W - 0.05, z, r, 0.55);
    for (let i = 0; i < 40; i++) {
      const x = span(q, -120, -97.5), b = bar(x);
      if (b < 0.3) continue;
      const d = b * span(q, 0.7, 1.05) + span(q, 0, 0.5), z = zAt(S0, x) - d;
      cobble(o.fine(x, z), q, x, W - span(q, 0, 0.08), z, span(q, 0.1, 0.26), 0.5);
    }
    for (let i = 0; i < 12; i++) {
      const x = span(q, -129, -108), z = i % 2 ? zAt(N0, x) + span(q, 0.3, 1.6) : zAt(S0, x) - bar(x) - span(q, 0.4, 1.8);
      cobble(o.fine(x, z), q, x, bed - 0.05, z, span(q, 0.15, 0.4), 0.6, 0.8);
    }
    for (let i = 0; i < 30; i++) {
      const p = r3.at(span(q, 0.08, 0.8), span(q, 1.3, 2.0) / (bCols.length - 1));
      cobble(o.fine(p[0], p[2]), q, p[0], p[1] - 0.02, p[2], span(q, 0.07, 0.15), 0.4);
    }
  });

   
  const fit = (kind: Kind, x: number, z: number, w: number, h: number, d = w, yaw?: number, lift = -0.04, color?: number) => {
    const S = SIZE[kind];
    plants.push({ kind, x, z, y: c.ground(x, z) + lift, sx: w / S[0], sy: h / S[1], sz: d / S[2], ...(yaw === undefined ? {} : { yaw }), ...(color === undefined ? {} : { color }) });
  };
  const spot = (s: number, off: number): [number, number, number] => {
    const a = south.pt(s), b = backL.pt(backL.project(a[0], a[1])[0]), d = dist(a, b), v = clamp(1 - off / d, Math.min(0.85, 1.0 / d), 0.85);
    return [lerp(a[0], b[0], v), lerp(a[1], b[1], v), d];
  };
  for (let s = 1.4, g = 0; s < south.len - 1.2; g++) {
    const [x, z, d] = spot(s, span(R, 0.8, 1.3)), kind = g % 5;
    if (kind === 2) fit('fern', x, z, 1.1, 0.65);
    else if (kind === 4) fit('fountain', x, z, 1.0, span(R, 0.75, 0.95));
    else {
      const h = span(R, 0.85, 1.25), [u, v] = spot(s + 0.4, span(R, 0.7, 1.2));
      fit('viburnum', x, z, h * span(R, 0.7, 0.85), h, h * 0.75);
      if (kind !== 1) fit('viburnum', u, v, h * 0.6, h * 0.68);
    }
    if (d > 3.6 && g % 2) { const p = south.pt(s + 0.6, 1.5); fit('fern', p[0], p[1], 1.1, 0.6); }
    s += g % 3 === 2 ? span(R, 2.2, 3.2) : span(R, 1.4, 2.0);
  }
  for (const [t, n, seed] of [[r1, 8, 7], [r2, 7, 19]] as [Loft, number, number][]) {
    for (let i = 0; i < n; i++) for (const v of [0.28, 0.62]) {
      const u = 0.07 + ((i + (v > 0.5 ? 0.5 : 0)) / n) * 0.6;
      if (u > nose(v)) continue;
      const p = t.at(u, v + span(R, -0.04, 0.04)), m = noise(i * 0.55 + v * 2.5, n, seed);
      fit('cover', p[0], p[2], 2.1, lerp(0.18, 0.45, clamp((m - 0.3) * 2.5, 0, 1)), 2.1, undefined, -0.02);
      if (i === 0 && v < 0.5) fit('reed', p[0], p[2], 1.0, 1.3);
      else if (m > 0.6) fit('fountain', p[0], p[2], span(R, 1.1, 1.4), span(R, 0.6, 0.85));
      else if (m > 0.47) fit('fern', p[0] + 0.2, p[2] - 0.3, span(R, 1.0, 1.25), span(R, 0.5, 0.6));
      else if (m < 0.4) fit('drift_salvia', p[0], p[2], 1.7, 0.6, 1.5, undefined, -0.04, 0x90b050);
    }
  }
  for (const [w, at] of [[w1, [3.2, 7.8]], [w2, [2.8, 5.6, 8.6]], [w3, [2.4, 4.6, 7.2]]] as [XZ[], number[]][]) {
    const l = new Line(w);
    for (const s of at) {
      const [x, z, dx, dz] = l.at(s), yaw = Math.atan2(dx, dz), g = l.pt(s, -0.7), y = c.ground(g[0], g[1]);
      const p = l.pt(s, -0.35);
      plants.push({ kind: 'cover', x: p[0], z: p[1], y: y + 0.07, yaw, sx: 0.45, sy: 1.6, sz: 0.7 });
      plants.push({ kind: 'trail', x: p[0], z: p[1], y: y + 0.08, yaw, sx: 1.1, sy: 1.2, sz: 1.5 });
    }
  }
  for (let x = -118; x < -98.8; x += span(R, 0.85, 1.25)) {
    const b = bar(x);
    if (b < 0.5) continue;
    const z0 = zAt(S0, x), tall = Math.sin(x * 0.9 + 0.5) + noise(x, 3, 17) - 0.5 > 0.45;
    if (tall) put('reed', x, z0 - b * span(R, 0.35, 0.75), span(R, 1.0, 1.35), span(R, 0.75, 1.0), undefined, 0.1);
    else put('fountain', x, z0 - b * span(R, 0.25, 0.55), span(R, 1.1, 1.6), span(R, 0.5, 0.75), undefined, 0.08);
    if (b > 1.5 && R() < 0.5) put(R() < 0.3 ? 'reed' : 'fountain', x + 0.4, z0 - b * span(R, 0.7, 0.9), span(R, 0.7, 1.1), span(R, 0.5, 0.75), undefined, 0.1);
  }
  for (const [s, y] of [[6.5, 1.1], [14, 1.3], [16.2, 0.9], [25.2, 1.05], [33, 0.8]]) {
    const p = south.pt(s, -0.12);
    plants.push({ kind: 'fern', x: p[0], z: p[1], y: W + y, sx: 0.5, sy: 0.55, sz: 0.5 });
  }
  for (const [s, d, k] of [[2.8, 1.5, 1.0], [3.3, 0.8, 1.3], [4.3, 1.2, 1.4], [5.0, 0.7, 1.1], [5.4, 1.8, 1.0], [6.3, 0.9, 1.2], [7.6, 0.7, 0.9]]) {
    const p = side.pt(s, d);
    put(k > 1.15 ? 'reed' : 'fountain', p[0], p[1], k * 0.85, k > 1.15 ? 1.05 : 0.95, undefined, 0.12);
  }
  for (const u of [0.2, 0.3, 0.33, 0.47, 0.68, 0.71]) { const p = r3.at(u, 1.95 / (bCols.length - 1)); fit('fountain', p[0], p[2], span(R, 0.6, 0.8), 0.32, 0.7, undefined, -0.05); }
  for (const [x, z, k] of [[-102.6, -422.6, 1.0], [-101.9, -423.1, 0.8], [-103.3, -423.2, 0.9], [-102.4, -423.8, 0.7]]) put(k > 0.95 ? 'reed' : 'fountain', x, z, k, 1.0, undefined, 0.12);
  for (const [x, z, s] of [[-129.8, -416.2, 0.7], [-128.6, -417.2, 0.6], [-124.4, -421.5, 0.75], [-124.3, -428.5, 0.75]]) put('yew', x, z, s);
  c.copies(plants);
  c.trees((t) => { if (t.x < X && t.x > -134 && t.z > OUT - 0.5 && t.z < -402 && (t.x < -113 || t.z > zAt(N0, t.x) - 5)) t.remove(); });
  c.tree(-128, -423.8, { species: 'spruce', height: 5 });
  c.tree(-111.5, -431, { species: 'redbud', height: 6 });
  c.tree(-105.5, -433.2, { species: 'locust', height: 7.5 });
}

function headwall(c: Creek, H: { z0: number; z1: number; crown: number; top: number; deck: number; look: Look; street: (z: number) => number; edge: (z: number) => number }) {
  const { z0, z1, crown, top, look } = H, W = look.water, m0 = ZS - PIER, m1 = ZN + PIER, fl = W - 0.5, len = z0 - z1, zm = (z0 + z1) / 2;
  const back = HX - THICK;
  c.wall([[HX - THICK / 2, top - 0.7, z0], [HX - THICK / 2, top - 0.7, z1]], 1.8, THICK, 'railing');
  c.box(HX - 0.45, fl, (m0 + m1) / 2, 0.3, crown - fl + 0.2, m0 - m1 + 0.6, 0, 'wall');

  for (const [a, b, seed] of [[ZS + 0.1, m0, 41], [m1, ZN - 0.1, 42]]) {
    addWall(c, { line: new Line([[HX + 0.12, a], [HX + 0.12, b]]), side: 1, seed, bare: true, size: 0.8, foot: () => W - 0.3, top: () => crown }, look);
  }

  const n = 10, pave = Array.from({ length: n + 1 }, (_, i) => {
    const z = lerp(z0, z1, i / n), x = H.edge(z) - 0.03, y = H.street(z);
    return [[x, y, z], [back + 0.05, Math.max(y, H.deck), z]];
  });
  const apron: XZ[] = [...pave.map((r): XZ => [r[0][0], r[0][2]]), [back + 0.05, z1], [back + 0.05, z0]];
  const idx: number[] = [];
  for (let i = 0; i < n; i++) idx.push(2 * i, 2 * i + 1, 2 * i + 3, 2 * i, 2 * i + 3, 2 * i + 2);
  c.mesh(pave.flat(2), idx);
  c.clearGrass(apron); c.clearPlants(apron);

  c.draw(HX, zm, (o) => {
    const g = surface(o, { layer: 'concrete', ground: 'sidewalk' }, HX, zm);
    for (let i = 0; i < n; i += o.lod ? 5 : 1) {
      const j = Math.min(n, i + (o.lod ? 5 : 1)), v = (p: P3) => g.v(p[0], p[1], p[2], 0, 1, 0, p[2], p[0]);
      const a = v(pave[i][0]), b = v(pave[i][1]), d = v(pave[j][1]), e = v(pave[j][0]);
      g.up(a, b, d); g.up(a, d, e);
    }
    const k = o.big, C = 0xe8e0d0, E = [1, 0, 0], Wn = [-1, 0, 0];
    const wallX = (x: number, za: number, zb: number, ya: number, yb: number, nrm: P3, tint: number, lo: number, hi: number) =>
      face(k, [[x, ya, za], [x, ya, zb], [x, yb, zb], [x, yb, za]], nrm, tint, [lo, lo, hi, hi]);
    const wallZ = (z: number, xa: number, xb: number, ya: number, yb: number, s: number, tint: number, ka: number, kb: number) =>
      face(k, [[xa, ya, z], [xb, ya, z], [xb, yb, z], [xa, yb, z]], [0, 0, s], tint, [ka, kb, kb, ka]);
    const slabY = (y: number, xa: number, xb: number, za: number, zb: number, s: number, tint: number, ka: number, kb: number) =>
      face(k, [[xa, y, za], [xb, y, za], [xb, y, zb], [xa, y, zb]], [0, s, 0], tint, [ka, kb, kb, ka]);

    k.paint('concrete', C, 1, 0.5);
    wallX(HX, z0, z1, crown, top, E, C, 0.85, 1.05);
    wallX(HX, z0, m0, c.ground(HX + 0.3, z0 - 0.2) - 0.5, crown, E, C, 0.7, 0.9);
    wallX(HX, m1, z1, Math.min(c.ground(HX + 0.3, ZN - 0.5), c.ground(HX + 0.3, z1 + 0.2)) - 0.5, crown, E, C, 0.7, 0.9);
    wallX(back, z0, z1, H.deck - 0.4, top, Wn, C, 0.75, 1.05);
    for (const [z, s] of [[z0, 1], [z1, -1]]) {
      wallZ(z, back, HX, Math.min(H.deck, c.ground(HX + 0.3, z)) - 0.5, top + 0.08, s, C, 0.9, 0.9);
      const r = pave[s > 0 ? 0 : n];
      face(k, [[r[0][0], r[0][1] - 0.4, z], [r[1][0], r[1][1] - 0.4, z], r[1], r[0]], [0, 0, s], C, [0.6, 0.6, 0.9, 0.9]);
    }
    const cp = o.mid.paint('concrete', 0xf4eee4, 1.1, 0.3);
    cp.block([HX - THICK / 2, top + 0.04, zm], [1, 0, 0], [0, 1, 0], [0, 0, 1], THICK / 2 + 0.05, 0.05, len / 2 + 0.05, o.near ? 0.02 : 0, !o.lod);

    const L = 0xf8ecd4, lh = 0.8, out = 0.22;
    k.paint('concrete', L, 1.15, 0.35);
    k.block([HX + out / 2 - 0.05, crown + lh / 2, (m0 + m1) / 2], [1, 0, 0], [0, 1, 0], [0, 0, 1], out / 2 + 0.05, lh / 2, (m0 - m1) / 2 + 0.45, o.near ? 0.03 : 0, true);

    const D = 0xa8a294, rings = o.lod ? [0, BARREL] : [0, 0.6, BARREL], dk = (d: number) => lerp(0.6, 0.05, (d / BARREL) ** 0.6);
    k.paint('concrete', D, 0.6, 0.8);
    for (let i = 0; i + 1 < rings.length; i++) {
      const xa = HX + 0.1 - rings[i] - (i ? 0.1 : 0), xb = HX - rings[i + 1], ka = dk(rings[i]), kb = dk(rings[i + 1]);
      slabY(crown - 0.005, xa, xb, m0, m1, -1, D, ka * 0.8, kb * 0.8);
      wallZ(m0, xa, xb, fl, crown, -1, D, ka, kb);
      wallZ(m1, xa, xb, fl, crown, 1, D, ka, kb);
    }
    k.paint('matte', 0x0b0c0b, 1, 0);
    wallX(HX - BARREL, m0, m1, fl, crown, E, 0x0b0c0b, 1, 1);

    if (!o.lod) {
      const f = (o.near ? o.fine(HX, (m0 + m1) / 2) : o.mid).paint('painted', 0x5c5848, 0.8, 0.6), sx = HX - 0.4, low = W + 1.25;
      if (o.near) {
        for (let y = crown - 0.14; y > low; y -= 0.2) f.block([sx, y, (m0 + m1) / 2], [0.8, 0.6, 0], [-0.6, 0.8, 0], [0, 0, 1], 0.07, 0.02, (m0 - m1) / 2, 0, true);
        for (let i = 1; i < 4; i++) f.strut([sx + 0.06, low, lerp(m0, m1, i / 4)], [sx + 0.06, crown, lerp(m0, m1, i / 4)], 0.06, 0.06);
      } else face(f, [[sx, low, m0], [sx, low, m1], [sx, crown, m1], [sx, crown, m0]], E, 0x5c5848, [0.5, 0.5, 0.6, 0.6]);
      o.mid.paint('painted', 0x4c4a40, 0.8, 0.6).strut([sx + 0.04, low, m0], [sx + 0.04, low, m1], 0.1, 0.12);
      if (o.near) {
        const j = o.fine(HX, zm).paint('concrete', 0x6a665e, 0.5, 0.5);
        for (let z = z0 - 2.4; z > z1 + 0.5; z -= 2.4) face(j, [[HX + 0.004, crown + lh, z], [HX + 0.004, crown + lh, z - 0.02], [HX + 0.004, top, z - 0.02], [HX + 0.004, top, z]], E, 0x6a665e, [0.5, 0.5, 0.5, 0.5]);
        for (let z = m0 - 0.4; z > m1; z -= 1.0) for (const y of [crown + 0.22, crown + 0.58]) face(j, [[HX + out + 0.004, y, z], [HX + out + 0.004, y, z - 0.035], [HX + out + 0.004, y + 0.035, z - 0.035], [HX + out + 0.004, y + 0.035, z]], E, 0x6a665e, [0.4, 0.4, 0.4, 0.4]);
      }
    }

    let hiG = -Infinity; for (const r of pave) hiG = Math.max(hiG, r[1][1]);
    const v0 = hiG + 0.05, hgt = top - 0.05 - v0, u0 = z1 + 0.2;
    mosaic(o, { at: (u, v, d) => [back - d, v0 + v, u0 + u], n: () => [-1, 0] }, len - 0.4, hgt);
    guardRail(o, [[HX - THICK / 2, top + 0.09, z0 - 0.15], [HX - THICK / 2, top + 0.09, z1 + 0.15]], 0.95);
  });
}

export const segment: Segment = {
  active: true,
  mode: 'lowered',
  lining: false,
  exits: false,
  guards: false,
  banks: [{ side: 'both', mode: 'lowered', profile: { edge: 'stone', shift: -0.6, run: 0.2 } }],
  water: { depth: 0.4, speed: 0.25, channel },
  build(c) { if (c.mode === 'lowered') lowered(c); },
};
