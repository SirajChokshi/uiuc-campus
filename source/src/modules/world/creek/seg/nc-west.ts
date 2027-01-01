
import type { Mesh } from '../../mesh.ts';
import { L as LAYER, SLAB } from '../../surfaces.ts';
import { Line, clamp, lerp, noise, rng, smooth } from '../../util.ts';
import { RIM, SHORE, heightOn, type Half } from '../course.ts';
import { DISCS } from '../seams.ts';
import { FINISH, surface, type Bridge, type Copy, type Creek, type Finish, type Kit, type Run, type Segment, type Sink, type V3, type XZ } from '../kit/index.ts';

type V = number[];

const BRIDGE = 'osm:way/137624117', DISC = DISCS[BRIDGE] ?? { at: [-37.95, -420.8], r: 5.65, walk: 4.6 };
const [CX, CZ] = DISC.at, RAD = DISC.r;
const BAND = 0.28, FASCIA = 0.52, DEEP = BAND + FASCIA;
const onArc = (a: number, r = RAD): XZ => [CX + Math.cos(a) * r, CZ + Math.sin(a) * r];
const arc = (a0: number, a1: number, n: number, r = RAD): XZ[] => Array.from({ length: n + 1 }, (_, i) => onArc(lerp(a0, a1, i / n), r));

export const segment: Segment = {
  active: true,
  mode: 'lowered',
  lining: false,
  water: { depth: 0.4, speed: 0.2, covers: [{ outline: arc(0, Math.PI * 2, 16).slice(0, 16), under: -2.47, top: -1.67 }] },
  build(c) { if (c.mode === 'lowered') build(c); },
};

const STONE = 'rockface';
const STEEL = 0x7d8578;
const GRASS: Finish = FINISH.grass;
const MULCH: Finish = { layer: 'earth', ground: 'mulch', tint: 0xe8ecf4, k: 0.95 };
const SOIL: Finish = { layer: 'turf', ground: 'grass', tint: 0xc4d8a0, k: 0.85 };
const BED: Finish = { layer: 'ballast', k: 0.6 };

 
interface Prof { d: number[]; y: number[]; yb: number[]; run: number; top: number; sag: number; dip: number; flat: number }
type Key = [number, number, number, number, number, number, number, number];

const fromKey = (k: number[], L: number, H: number, w2 = 0.45): Prof => {
  const [, h0, w0, b0, h1, w1, h2, run] = k, Y = (f: number) => L + f * H;
  return { d: [0, w0, w0 + w1, w0 + w1 + w2], y: [Y(h0), Y(h1), Y(h2)], yb: [Y(h0 + b0), Y(h1), Y(h2)], run, top: Y(1), sag: -0.1 * Math.max(0, (1 - h2) * H), dip: -0.12 * b0 * H, flat: 0.5 };
};
const mixProf = (a: Prof, b: Prof, t: number): Prof => {
  const m = (p: number[], q: number[]) => p.map((v, i) => lerp(v, q[i], t));
  return { d: m(a.d, b.d), y: m(a.y, b.y), yb: m(a.yb, b.yb), run: lerp(a.run, b.run, t), top: lerp(a.top, b.top, t), sag: lerp(a.sag, b.sag, t), dip: lerp(a.dip, b.dip, t), flat: lerp(a.flat, b.flat, t) };
};
const isBowl = (h: Half) => {
  let n = 0;
  for (let j = SHORE; j < RIM; j++) if (h.riser[j] && h.y[j + 1] - h.y[j] > 0.01) n++;
  return n === 1 && h.o[RIM] - h.o[SHORE] > 4;
};

function seamProf(h: Half, bowlAt: number[]): Prof {
  const o0 = h.o[SHORE], d: number[] = [], y: number[] = [];
  for (let j = SHORE; j < RIM; j++) if (h.riser[j] && h.y[j + 1] - h.y[j] > 0.01 && d.length < 3) { d.push(h.o[j] - o0); y.push(h.y[j + 1]); }
  if (!d.length) { d.push(0); y.push(h.y[SHORE]); }
  const rim = h.o[RIM] - o0, last = d.length - 1, H = (q: number) => heightOn(h, o0 + q);
  let back = d[last];
  for (let j = SHORE; j < RIM; j++) if (Math.abs(h.o[j] - o0 - back) < 1e-6 && Math.abs(h.y[j] - y[last]) < 1e-3 && Math.abs(h.y[j + 1] - y[last]) < 1e-3) back = h.o[j + 1] - o0;
  if (isBowl(h)) {
    const a = clamp(bowlAt[1], back + 0.5, rim - 1.6), b = clamp(bowlAt[2], a + 0.3, rim - 0.3);
    return { d: [0, a, b, b], y: [y[0], H(a), H(b)], yb: [H(a), H(b), H(b)], run: Math.max(0.3, rim - b), top: h.y[RIM], sag: 0, dip: 0, flat: back };
  }
  if (d.length === 1) {
    return { d: [0, 0, 0, Math.max(back, rim)], y: [lerp(h.y[SHORE], y[0], 0.4), lerp(h.y[SHORE], y[0], 0.7), y[0]], yb: [lerp(h.y[SHORE], y[0], 0.4), lerp(h.y[SHORE], y[0], 0.7), y[0]], run: 2, top: y[0], sag: 0, dip: 0, flat: 0.5 };
  }
  while (d.length < 3) { d.push(back); y.push(y[last]); }
  d.push(Math.max(back, rim, d[2] + 0.01));
  return { d, y, yb: y.slice(), run: 2, top: h.y[RIM], sag: 0, dip: 0, flat: 0.5 };
}

const SPAN_N: Key = [0, 0.4, 0, 0, 0.7, 0, 1, 3];
const SPAN_S: Key = [0, 0.4, 0, 0, 0.7, 0, 1, 3];
const NW: Key[] = [
  SPAN_N,
  [1.0, 0.38, 0.7, 0, 0.7, 0.7, 1, 3],
  [2.2, 0.3, 1.3, 0, 0.64, 1.4, 0.97, 3],
  [3.4, 0.25, 2.2, 0.02, 0.6, 1.7, 0.94, 3],
  [4.6, 0.24, 3.3, 0.08, 0.6, 1.9, 0.92, 3],
  [5.8, 0.24, 4.5, 0.16, 0.64, 2.0, 0.92, 3],
  [7.2, 0.24, 5.5, 0.26, 0.67, 2.0, 0.93, 3],
  [9, 0.24, 6.0, 0.32, 0.7, 1.8, 0.94, 3],
];
const NE: Key[] = [
  SPAN_N,
  [1.0, 0.38, 0.8, 0, 0.69, 0.8, 1, 3],
  [2.6, 0.34, 1.7, 0, 0.67, 1.7, 1, 3],
  [4.5, 0.33, 1.9, 0, 0.67, 1.9, 1, 3],
  [8, 0.33, 1.8, 0, 0.67, 1.8, 1, 3],
];
const SW: Key[] = [SPAN_S, [15, 0.4, 0, 0, 0.7, 0, 1, 3]];
const SE: Key[] = [
  SPAN_S,
  [1.4, 0.32, 0.8, 0, 0.67, 0.7, 1, 3],
  [3.4, 0.3, 1.8, 0, 0.66, 1.3, 1, 3],
  [5.5, 0.32, 1.9, 0, 0.66, 1.8, 1, 3],
  [9, 0.33, 1.8, 0, 0.67, 1.8, 1, 3],
];

function keyed(keys: Key[], u: number): number[] {
  if (u <= keys[0][0]) return keys[0];
  const n = keys.length;
  for (let i = 0; i + 1 < n; i++) {
    const a = keys[i], b = keys[i + 1];
    if (u > b[0]) continue;
    const p = keys[Math.max(0, i - 1)], q = keys[Math.min(n - 1, i + 2)], w = b[0] - a[0], t = (u - a[0]) / w, t2 = t * t, t3 = t2 * t;
    return a.map((A, j) => {
      const B = b[j], m0 = i ? ((B - p[j]) / (b[0] - p[0])) * w : 0, m1 = i + 2 < n ? ((q[j] - A) / (q[0] - a[0])) * w : 0;
      return clamp((2 * t3 - 3 * t2 + 1) * A + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * B + (t3 - t2) * m1, Math.min(A, B), Math.max(A, B));
    });
  }
  return keys[n - 1];
}

const TIERS = 3, SUB = 2, BEDN = 3, LAWN = 4;
const topRow = (t: number) => 3 + t * (SUB + 1);
const T0 = 3, S0 = topRow(TIERS) - 1, B1 = S0 + BEDN, ROWS = B1 + 1 + LAWN;
const isRiser = (j: number) => j === 1 || (j >= 2 && j < S0 && (j - 2) % (SUB + 1) === 0);
const tierOf = (j: number) => Math.floor((j - T0) / (SUB + 1));

interface Frame { x: number; z: number; nx: number; nz: number; L: number; shore: number; rim: number; bed: number }
interface Col extends Frame { s: number; u: number; west: boolean; d: number[]; y: number[] }

const GROVE: XZ[] = [[-34.6, -431.0], [-43.2, -412.2], [-32.4, -414.2]];
function bedDepth(k: number, west: boolean, u: number) {
  if (!k && west) return 0;
  const reach = k ? (west ? 8 : 7.5) : 5, deep = k ? (west ? 4.6 : 6) : 4.6;
  const t = clamp(u / reach, 0, 1);
  return deep * Math.sqrt(Math.max(0, 1 - t * t));
}

class Ground {
  cols: Col[][] = [[], []];
  span: [number, number][] = [];
  r: Run;
  constructor(c: Creek, deck: Deck) {
    const r = (this.r = c.run);
    const keep = c.items(20).filter((it) => !it.inferred).map((it) => [it.x, it.z]);
    for (const k of [0, 1]) {
      let a = -1, b = -1;
      for (let s = 0; s <= r.len; s += 0.05) { const [x, z] = xz(this.frame(s, k), 0); if (Math.hypot(x - CX, z - CZ) < RAD - 0.15) { if (a < 0) a = s; b = s; } }
      if (a < 0) throw new Error('deck misses the channel');
      this.span.push([a, b]);
      const ends = [r.secs[0].halves[k], r.secs[r.secs.length - 1].halves[k]];
      const ss: number[] = [];
      const fill = (s0: number, s1: number, step: number) => { const n = Math.max(1, Math.ceil((s1 - s0) / step)); for (let i = 0; i < n; i++) ss.push(lerp(s0, s1, i / n)); };
      fill(0, a, k ? 0.8 : 0.4); fill(a, b, 1.4); fill(b, r.len, 0.6); ss.push(r.len);
      const reach = ss.map((s) => {
        const f = this.frame(s, k);
        let e = k ? 10 : 13;
        for (let d = 1; d < e; d += 0.25) {
          const [x, z] = xz(f, d);
          if (keep.some(([px, pz]) => Math.hypot(px - x, pz - z) < 1.2) || (Math.abs(x - deck.axis(z)) > 3.6 && c.onWay(x, z, 0.5))) { e = d; break; }
        }
        return e;
      });
      const soft = ss.map((s) => { let m = Infinity; ss.forEach((q, i) => { m = Math.min(m, reach[i] + Math.max(0, Math.abs(q - s) - 0.5) * 0.8); }); return m; });
      ss.forEach((s, ci) => {
        const f = this.frame(s, k), west = s < (a + b) / 2, u = west ? a - s : s - b;
        const keys = k ? (west ? SW : SE) : (west ? NW : NE), K = keyed(keys, Math.max(0, u));
        const [sx, sz] = xz(f, 0), under = deck.y(sx, sz) - 0.04;
        const [gx, gz] = xz(f, K[2] + K[5] + 2.5), lawn = c.grade(gx, gz);
        const H = lerp(lawn, under, 1 - smooth(0.5, west ? 8 : 6, u)) - f.L;
        let p = fromKey(K, f.L, H);
        const e = west ? 0 : 1, far = west ? s : r.len - s, E = ends[e];
        const bowl = isBowl(E), w = smooth(bowl ? 3.8 : 0, bowl ? 8.6 : west ? 5 : 3.2, far);
        p = mixProf(seamProf(E, p.d), p, w);
        const exact = (dd: number, h: number) => (w < 1 && bowl ? lerp(heightOn(E, dd + E.o[SHORE]), h, w) : h);
        const d = [-f.shore, 0, 0], y = [f.bed, f.bed, f.L];
        for (let i = 0; i < TIERS; i++) for (let m = 0; m <= SUB; m++) {
          const W = p.d[i + 1] - p.d[i], lead = i ? W / 2 : Math.min(p.flat, W / 2), dd = p.d[i] + (m === 0 ? 0 : m === SUB ? W : lead), v = m / SUB;
          let h = i ? lerp(p.y[i], p.yb[i], v) : m < SUB ? p.y[i] + p.dip : p.yb[i];
          if (m && m < SUB) h = exact(dd, h);
          d.push(dd); y.push(h);
        }
        const d3 = p.d[3], end = Math.max(soft[ci], d3 + 1.2, f.rim - f.shore + 0.5);
        const run = Math.max(0.3, Math.min(p.run, end - d3));
        const bd = clamp(bedDepth(k, west, u) * smooth(0.5, 3, far), 0, Math.max(0, end - d3 - 0.8));
        const at = (dd: number) => {
          const v = (dd - d3) / (end - d3), [x, z] = xz(f, dd), g = c.grade(x, z), q = clamp((dd - d3) / run, 0, 1);
          let h = lerp(p.yb[2], p.top, q) + p.sag * 4 * q * (1 - q);
          h = lerp(h, g, smooth(0.2, 1, v));
          const off = deck.away(x, z);
          h = lerp(h, deck.y(x, z) - 0.05, (1 - smooth(0.3, 3.5, off)) * (off < 0.3 ? 1 : 1 - smooth(0.6, 1, v)));
          if (w < 1) { const o = dd + E.o[SHORE]; h = lerp(o <= E.o[RIM] ? heightOn(E, o) : g, h, w); }
          return h;
        };
        for (let i = 1; i <= BEDN; i++) { const dd = d3 + (bd * i) / BEDN; d.push(dd); y.push(at(dd)); }
        for (let i = 1; i <= LAWN; i++) {
          const dd = lerp(d3 + bd, end, i / LAWN), [x, z] = xz(f, dd);
          d.push(dd); y.push(i === LAWN ? c.grade(x, z) : at(dd));
        }
        for (let j = S0 - SUB; j < B1; j++) if (d[B1] - d[j] < 0.02) y[j] = y[B1];
        this.cols[k].push({ ...f, s, u, west, d, y });
      });
    }
  }
  frame(s: number, k: number): Frame {
    const q = this.r.secs;
    let i = 0;
    while (i < q.length - 2 && q[i + 1].s < s) i++;
    const A = q[i], B = q[i + 1], t = clamp((s - A.s) / (B.s - A.s), 0, 1), g = k ? 1 : -1, ha = A.halves[k], hb = B.halves[k], m = (p: number, r: number) => lerp(p, r, t);
    return { x: m(A.st.x, B.st.x), z: m(A.st.z, B.st.z), nx: m(A.st.nx, B.st.nx) * g, nz: m(A.st.nz, B.st.nz) * g, L: m(A.level, B.level),
      shore: m(ha.o[SHORE], hb.o[SHORE]), rim: Math.max(ha.o[RIM], hb.o[RIM]), bed: m(ha.y[0], hb.y[0]) };
  }
  at(k: number, s: number): Col {
    const C = this.cols[k];
    let i = 0;
    while (i < C.length - 2 && C[i + 1].s < s) i++;
    const A = C[i], B = C[i + 1], t = clamp((s - A.s) / (B.s - A.s || 1), 0, 1), m = (p: number, q: number) => lerp(p, q, t);
    return { ...(t < 0.5 ? A : B), s, u: m(A.u, B.u), x: m(A.x, B.x), z: m(A.z, B.z), nx: m(A.nx, B.nx), nz: m(A.nz, B.nz), L: m(A.L, B.L), shore: m(A.shore, B.shore), d: A.d.map((v, j) => m(v, B.d[j])), y: A.y.map((v, j) => m(v, B.y[j])) };
  }
}
const xz = (f: Frame, d: number): XZ => [f.x + f.nx * (f.shore + d), f.z + f.nz * (f.shore + d)];
const P3 = (c: Col, j: number, y = c.y[j]): V3 => { const [x, z] = xz(c, c.d[j]); return [x, y, z]; };
const heightAt = (c: Col, d: number) => {
  for (let j = ROWS - 1; j > 0; j--) if (d >= c.d[j - 1] && c.d[j] > c.d[j - 1]) return lerp(c.y[j - 1], c.y[j], clamp((d - c.d[j - 1]) / (c.d[j] - c.d[j - 1]), 0, 1));
  return c.y[0];
};
const treadW = (c: Col, t: number) => c.d[topRow(t) + SUB] - c.d[topRow(t)];

function coverOf(k: number, c: Col, j: number): Finish {
  if (j === 0) return BED;
  if (j >= B1) return GRASS;
  if (!k && c.west) return GRASS;
  if (j >= S0) return MULCH;
  return tierOf(j) < 2 ? SOIL : c.d[B1] - c.d[S0] > 0.05 ? MULCH : GRASS;
}

function drawGround(o: Sink, G: Ground, c: Creek) {
  for (const k of [0, 1]) {
    const all = G.cols[k];
    let C = all;
    if (o.lod) { C = [all[0]]; for (const q of all.slice(1, -1)) if (Math.abs(q.u) < 0.01 || q.s - C[C.length - 1].s > 4.6) C.push(q); C.push(all[all.length - 1]); }
    const rows = o.lod ? [0, 2, 3, 5, 6, 8, 9, B1, B1 + 2, ROWS - 1] : Array.from({ length: ROWS }, (_, j) => j);
    const P = C.map((q) => q.d.map((_, j) => P3(q, j)));
    const N = P.map((row, i) => row.map((_, j) => {
      if (j < T0) return [0, 1, 0];
      const a = P[Math.max(0, i - 1)][j], b = P[Math.min(P.length - 1, i + 1)][j];
      const Q = C[i], open = !k && Q.west && Q.y[topRow(1)] - Q.y[topRow(1) - 1] < 0.12 && Q.y[topRow(2)] - Q.y[topRow(2) - 1] < 0.12;
      let first = j >= topRow(2) ? topRow(2) : topRow(tierOf(j)), last = j >= topRow(2) ? ROWS - 1 : first + SUB;
      if (open) { first = T0; last = ROWS - 1; }
      let lo = Math.max(first, j - 1), hi = Math.min(last, j + 1);
      while (lo > first && C[i].d[j] - C[i].d[lo] < 0.05) lo--;
      while (hi < last && C[i].d[hi] - C[i].d[j] < 0.05) hi++;
      const e = row[lo], f = row[hi];
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [f[0] - e[0], f[1] - e[1], f[2] - e[2]];
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      const l = Math.hypot(n[0], n[1], n[2]);
      if (l < 1e-6) return [0, 1, 0];
      return n.map((v) => (v / l) * (n[1] < 0 ? -1 : 1));
    }));
    for (let i = 0; i + 1 < C.length; i++) for (let r = 0; r + 1 < rows.length; r++) {
      const j = rows[r], j2 = rows[r + 1], A = C[i], B = C[i + 1], q = [P[i][j], P[i + 1][j], P[i + 1][j2], P[i][j2]];
      const mx = (q[0][0] + q[2][0]) / 2, mz = (q[0][2] + q[2][2]) / 2;
      if (isRiser(j)) {
        const rise = Math.max(A.y[j2] - A.y[j], B.y[j2] - B.y[j]);
        if (Math.max(Math.abs(A.y[j2] - A.y[j]), Math.abs(B.y[j2] - B.y[j])) < 1e-4) continue;
        if (j > 2 && rise < 0.14) {
          face(surface(o, coverOf(k, A, j2), mx, mz), q, [-A.nx, 0, -A.nz], q.map((v) => [v[0], v[2]]), [N[i][j], N[i + 1][j], N[i + 1][j2], N[i][j2]]);
          continue;
        }
        const m = o.flat.paint('stone', 0xe8e0d0, o.near ? 0.62 : 0.95, 0.4), n = [-A.nx, 0, -A.nz];
        const sh = (Q: Col, y: number) => (0.6 + 0.4 * smooth(Q.L, Q.L + 0.8, y)) * lerp(0.6, 1, smooth(-2, 0.5, Q.u));
        face(m, q, n, [[A.s, q[0][1]], [B.s, q[1][1]], [B.s, q[2][1]], [A.s, q[3][1]]], undefined, [sh(A, q[0][1]), sh(B, q[1][1]), sh(B, q[2][1]), sh(A, q[3][1])]);
        continue;
      }
      if (A.d[j2] - A.d[j] < 0.005 && B.d[j2] - B.d[j] < 0.005) continue;
      const f = coverOf(k, A.d[j2] - A.d[j] >= B.d[j2] - B.d[j] ? A : B, j), m = surface(o, f, mx, mz);
      const dim = (Q: Col, jj: number) => lerp(0.6, 1, smooth(-2, 0.5, Q.u)) * (f === SOIL && jj === topRow(tierOf(j)) + SUB ? 0.7 : 1);
      face(m, q, [0, 1, 0], q.map((v) => [v[0], v[2]]), j ? [N[i][j], N[i + 1][j], N[i + 1][j2], N[i][j2]] : undefined, [dim(A, j), dim(B, j), dim(B, j2), dim(A, j2)]);
      if (j2 === ROWS - 1 && !o.lod) {
        const lip = (Q: Col, dd: number, up: number) => { const [x, z] = xz(Q, Q.d[ROWS - 1] + dd); return [x, c.grade(x, z) + up, z]; };
        const l = [q[3], q[2], lip(B, 0.5, -0.04), lip(A, 0.5, -0.04)];
        face(surface(o, GRASS, mx, mz), l, [0, 1, 0], l.map((v) => [v[0], v[2]]), l.map((v) => (m.t.flat ? [0, 1, 0] : Array.from(m.t.normal(v[0], v[2])))));
      }
    }
  }
}

function face(m: Mesh, q: V[], n: V, uv: number[][], ns?: V[], ks?: number[]) {
  const [a, b, c, d] = q, u = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], v = [d[0] - b[0], d[1] - b[1], d[2] - b[2]];
  const w = (u[1] * v[2] - u[2] * v[1]) * n[0] + (u[2] * v[0] - u[0] * v[2]) * n[1] + (u[0] * v[1] - u[1] * v[0]) * n[2];
  const i0 = m.n, col = m.c;
  for (let i = 0; i < 4; i++) {
    if (ks) m.c = [col[0] * ks[i], col[1] * ks[i], col[2] * ks[i]];
    const N = ns?.[i] ?? n;
    m.v(q[i][0], q[i][1], q[i][2], N[0], N[1], N[2], uv[i][0], uv[i][1]);
  }
  m.c = col;
  if (w >= 0) m.idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3); else m.idx.push(i0, i0 + 2, i0 + 1, i0, i0 + 3, i0 + 2);
}

function quadK(k: Kit, q: V[], toward: V, tint: number, ks: number[], soft = 0) {
  const u = [q[2][0] - q[0][0], q[2][1] - q[0][1], q[2][2] - q[0][2]], w = [q[3][0] - q[1][0], q[3][1] - q[1][1], q[3][2] - q[1][2]];
  let n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
  const l = Math.hypot(n[0], n[1], n[2]);
  if (l < 1e-9) return;
  const sg = (n[0] * toward[0] + n[1] * toward[1] + n[2] * toward[2] < 0 ? -1 : 1) / l;
  n = [n[0] * sg, n[1] * sg, n[2] * sg];
  const order = sg > 0 ? [0, 1, 2, 3] : [0, 3, 2, 1], flat = Math.abs(n[1]) > 0.75;
  let m = n;
  if (soft) { m = [0, 1, 2].map((i) => n[i] * (1 - soft) + toward[i] * soft); const ml = Math.hypot(m[0], m[1], m[2]) || 1; m = m.map((e) => e / ml); }
  const tl = Math.hypot(n[0], n[2]) || 1, i0 = k.n;
  for (const i of order) {
    const p = q[i];
    k.shade(tint, ks[i]);
    k.v(p[0], p[1], p[2], m[0], m[1], m[2], flat ? p[0] : (p[0] * n[2] - p[2] * n[0]) / tl, flat ? -p[2] : p[1]);
  }
  k.idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
}

const TONES = [0xf4eee4, 0xe6e2da, 0xfff4e2, 0xdcdad4, 0xf0e6d6, 0xfaf8f4, 0xe8dccb];
const DAMP = [0xb8b49a, 0xa9ad92, 0xc0b89e];
const pick = <T>(l: T[], R: () => number) => l[Math.floor(R() * l.length)];

function slab(k: Kit, a: XZ, b: XZ, out: XZ, y0: number, y1: number, depth: number, R: () => number, dim: number, o: { rich?: boolean; tint?: number; rough?: number; under?: boolean } = {}) {
  const h = y1 - y0, L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (h < 0.035 || L < 0.1) return;
  const tx = (b[0] - a[0]) / L, tz = (b[1] - a[1]) / L, rough = o.rough ?? 1;
  const tint = o.tint ?? pick(TONES, R), base = dim * (1.0 + R() * 0.35);
  k.paint(STONE, tint, 1, 0.1 + R() * 0.35);
  k.u0 = R() * 7; k.v0 = R() * 7;
  const P = (s: number, d: number, y: number): V => [a[0] + tx * s + out[0] * d, y, a[1] + tz * s + out[1] * d];
  const F = [out[0], 0, out[1]];
  const bev = Math.min(0.018 + R() * 0.022, h * 0.22), cols = o.rich && L > 0.9 ? 2 : 1;
  const tilt = (R() - 0.5) * 0.09 * rough, roll = (R() - 0.5) * 0.03 * rough;
  const c0 = bev * (0.6 + R() * 2), c1 = bev * (0.6 + R() * 2);
  const lo: V[] = [], hi: V[] = [], top: V[] = [], back: V[] = [], foot: V[] = [], bfoot: V[] = [];
  for (let i = 0; i <= cols; i++) {
    const s = (L * i) / cols, u = i / cols - 0.5;
    const d = (R() - 0.5) * 0.06 * rough + tilt * u, yl = y0 + roll * u, yh = y1 + roll * u - R() * 0.02 * rough;
    const si = s + (i === 0 ? c0 : i === cols ? -c1 : 0);
    lo.push(P(si, d, yl)); hi.push(P(si, d + (R() - 0.4) * 0.035 * rough, yh - bev));
    top.push(P(s, d - bev * 1.4, yh)); back.push(P(s, -depth, yh)); foot.push(P(s, d - bev * 1.4, yl)); bfoot.push(P(s, -depth, yl));
  }
  const kL = base * 0.78, kH = base, kT = base * 1.05;
  for (let i = 0; i < cols; i++) {
    quadK(k, [lo[i], lo[i + 1], hi[i + 1], hi[i]], F, tint, [kL, kL, kH, kH], 0.3);
    quadK(k, [hi[i], hi[i + 1], top[i + 1], top[i]], [F[0], 1, F[2]], tint, [kH, kH, kT, kT], 0.3);
    quadK(k, [top[i], top[i + 1], back[i + 1], back[i]], [0, 1, 0], tint, [kT, kT, kT * 0.6, kT * 0.6]);
    if (o.under) quadK(k, [foot[i], foot[i + 1], bfoot[i + 1], bfoot[i]], [0, -1, 0], tint, [0.5 * base, 0.5 * base, 0.4 * base, 0.4 * base]);
  }
  for (const [i, sg] of [[0, -1], [cols, 1]]) {
    const T = [tx * sg, 0, tz * sg];
    quadK(k, [foot[i], bfoot[i], back[i], top[i]], T, tint, [base * 0.5, base * 0.45, base * 0.75, base * 0.85]);
    quadK(k, [foot[i], lo[i], hi[i], top[i]], [T[0] + F[0], 0, T[2] + F[2]], tint, [base * 0.55, kL, kH, base * 0.9], 0.3);
  }
  k.u0 = k.v0 = 0;
}

function capstone(k: Kit, a: XZ, b: XZ, out: XZ, y0: number, y1: number, depth: number, R: () => number, dim: number) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (L < 0.2) return;
  const tx = (b[0] - a[0]) / L, tz = (b[1] - a[1]) / L;
  const tint = pick(TONES, R), base = dim * (1.15 + R() * 0.3);
  k.paint(STONE, tint, 1, 0.05 + R() * 0.25);
  k.u0 = R() * 7; k.v0 = R() * 7;
  const cut = () => 0.03 + R() * R() * 0.13, j = (m: number) => (R() - 0.5) * m;
  const skew = j(0.08), d0 = depth * (0.85 + R() * 0.3), d1 = depth * (0.85 + R() * 0.3);
  const O = [
    [cut(), -skew], [L * (0.35 + R() * 0.3), j(0.07)], [L - cut(), skew], [L, skew - cut()],
    [L - R() * 0.06, -d1 + cut()], [L - cut() * 1.5, -d1], [L * 0.5 + j(0.3), -(d0 + d1) / 2 + j(0.12)], [cut() * 1.5, -d0], [R() * 0.06, -d0 + cut()], [0, -skew - cut()],
  ];
  const cs = L / 2, cd = -(d0 + d1) / 4, bev = 0.025;
  const W = (s: number, d: number, y: number): V => [a[0] + tx * s + out[0] * d, y, a[1] + tz * s + out[1] * d];
  const lean = j(0.03);
  const Y = (s: number) => y1 + lean * (s / L - 0.5);
  const inner = O.map(([s, d]) => { const l = Math.hypot(cs - s, cd - d) || 1; return W(s + ((cs - s) / l) * bev, d + ((cd - d) / l) * bev, Y(s)); });
  const rim = O.map(([s, d]) => W(s, d, Y(s) - bev)), foot = O.map(([s, d]) => W(s, d - (d > -0.3 ? 0.015 : 0), y0));
  const C = W(cs, cd, y1), i0 = k.n;
  k.shade(tint, base * 1.12);
  for (const p of [C, ...inner]) k.v(p[0], p[1], p[2], 0, 1, 0, p[0], -p[2]);
  const n = O.length, cw = (inner[1][0] - C[0]) * (inner[2][2] - C[2]) - (inner[1][2] - C[2]) * (inner[2][0] - C[0]) > 0;
  for (let i = 0; i < n; i++) {
    const m = (i + 1) % n;
    if (cw) k.idx.push(i0, i0 + 1 + m, i0 + 1 + i); else k.idx.push(i0, i0 + 1 + i, i0 + 1 + m);
    const mx = (rim[i][0] + rim[m][0]) / 2 - C[0], mz = (rim[i][2] + rim[m][2]) / 2 - C[2], ml = Math.hypot(mx, mz) || 1;
    const front = i < 4 || i === n - 1, f = front ? 1 : 0.8;
    quadK(k, [foot[i], foot[m], rim[m], rim[i]], [mx, 0, mz], tint, [base * 0.7 * f, base * 0.7 * f, base * f, base * f], 0.25);
    quadK(k, [rim[i], rim[m], inner[m], inner[i]], [mx / ml, 1, mz / ml], tint, [base * f, base * f, base * 1.12, base * 1.12], 0.3);
    if (front) quadK(k, [foot[i], foot[m], W(O[m][0], -0.3, y0), W(O[i][0], -0.3, y0)], [0, -1, 0], tint, [base * 0.5, base * 0.5, base * 0.4, base * 0.4]);
  }
  k.u0 = k.v0 = 0;
}

const COURSES = (() => { const R = rng(4242), out = [-0.2]; while (out[out.length - 1] < 5) out.push(out[out.length - 1] + (R() < 0.25 ? 0.26 + R() * 0.08 : 0.15 + R() * 0.1)); return out; })();

const joined = (q: Col, t: number) => t > 0 && treadW(q, t - 1) < 0.12;
function crestOf(q: Col, t: number) {
  let i = t;
  while (i < 2 && joined(q, i + 1)) i++;
  return { y: q.y[topRow(i)], t: i, room: i < 2 ? treadW(q, i) : 3 };
}

function layWall(c: Creek, G: Ground, k: number, t: number, deck: Deck) {
  const j = topRow(t) - 1, C = G.cols[k];
  const stands = (q: Col) => !joined(q, t) && crestOf(q, t).y - q.y[j] > 0.1;
  const runs: number[][] = [];
  let cur: number[] = [];
  C.forEach((q, i) => { if (stands(q)) cur.push(i); else if (cur.length) { runs.push(cur); cur = []; } });
  if (cur.length) runs.push(cur);
  runs.forEach((run, ri) => {
    if (run[0] > 0) run.unshift(run[0] - 1);
    if (run[run.length - 1] < C.length - 1) run.push(run[run.length - 1] + 1);
    if (run.length < 2) return;
    const cols = run.map((i) => C[i]), Ln = new Line(cols.map((q) => xz(q, q.d[j])));
    if (Ln.len < 0.4) return;
    const colAt = (s: number) => { const i = Ln.seg(clamp(s, 0, Ln.len)), w = Ln.s[i + 1] - Ln.s[i] || 1; return G.at(k, lerp(cols[i].s, cols[i + 1].s, clamp((s - Ln.s[i]) / w, 0, 1))); };
    const mid = cols[cols.length >> 1], [, , dx, dz] = Ln.at(Ln.len / 2), side = -dz * -mid.nx + dx * -mid.nz > 0 ? 1 : -1;
    const [mx, mz] = Ln.pt(Ln.len / 2), L0 = mid.L;
    const crest = (q: Col) => (joined(q, t) ? q.y[j] : crestOf(q, t).y);
    const nrm = (s0: number, s1: number): XZ => { const a = Ln.pt(s0), b = Ln.pt(s1), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(-(b[1] - a[1]) / l) * side, ((b[0] - a[0]) / l) * side]; };
    const pt = (s: number, off: number, n: XZ): XZ => { const p = Ln.pt(clamp(s, 0, Ln.len)); return [p[0] + n[0] * off, p[1] + n[1] * off]; };
    const light = (q: Col, y: number) => (0.62 + 0.38 * smooth(q.L, q.L + 0.7, y)) * lerp(0.6, 1, smooth(-2.5, 0.5, q.u));

    const R0 = rng(977 + k * 31 + t * 7 + ri), caps: { s0: number; s1: number; top: number; bot: number; on: boolean }[] = [];
    let held = NaN;
    for (let s = 0; s < Ln.len - 0.05;) {
      let len = 0.9 + R0() * 1.0;
      while (len > 0.6 && (Math.abs(crest(colAt(s)) - crest(colAt(s + len))) > 0.14 || bend(Ln, s, s + len) > 0.07)) len *= 0.8;
      let s1 = Math.min(Ln.len, s + len);
      if (Ln.len - s1 < 0.4) s1 = Ln.len;
      const A = colAt(s + 0.02), B = colAt(s1 - 0.02), M = colAt((s + s1) / 2), hiC = Math.max(crest(A), crest(B), crest(M)), mean = (crest(A) + crest(B)) / 2;
      const on = M.u > 0.15 && (t ? Math.min(crest(A) - A.y[j], crest(B) - B.y[j]) > 0.2 : crest(M) - M.y[j] > 0.16);
      let top = Math.max(mean + 0.04, hiC + 0.01);
      if (held >= hiC && held - top < 0.08) top = held;
      held = top;
      caps.push({ s0: s, s1, top, bot: on ? top - 0.18 : t && M.u > 0.15 ? Math.min(crest(A), crest(B)) - 0.02 : hiC, on });
      s = s1;
    }
    const ceil = (s0: number, s1: number) => { let m = Infinity; for (const q of caps) if (q.s1 > s0 + 0.01 && q.s0 < s1 - 0.01) m = Math.min(m, q.bot); return m; };

    c.draw(mx, mz, (o) => {
      if (o.lod) return;
      const R = rng(31 + k * 17 + t * 5 + ri), rich = o.quality === 'ultra' || o.quality === 'high';
      for (const q of caps) {
        if (!q.on) continue;
        const sm = (q.s0 + q.s1) / 2, M = colAt(sm), n = nrm(q.s0, q.s1), [px, pz] = pt(sm, 0, n), cr = crestOf(M, t);
        const over = 0.11 + R() * 0.06, depth = Math.min(cr.room + over + 0.05, 0.62 + R() * 0.2);
        const a = pt(q.s0 + 0.004, over, n), b = pt(q.s1 - 0.004, over, n);
        const back = (p: XZ, d: number, y: number): V => [p[0] - n[0] * d, y, p[1] - n[1] * d];
        const sh = o.mid.paint(STONE, 0xe8e2d8, 1.3, 0.2), inset = o.near ? 0.06 : 0, ty = q.top - (o.near ? 0.03 : 0), dd = depth - 0.12;
        quadK(sh, [back(a, inset, ty), back(b, inset, ty), back(b, dd, ty), back(a, dd, ty)], [0, 1, 0], 0xe8e2d8, [1.3, 1.3, 1.25, 1.25]);
        if (!o.near) quadK(sh, [back(a, 0, q.bot), back(b, 0, q.bot), back(b, 0, ty), back(a, 0, ty)], [n[0], 0, n[1]], 0xe8e2d8, [0.9, 0.9, 1.1, 1.1]);
        else capstone(o.fine(px, pz), a, b, n, q.bot, q.top, depth, R, light(M, q.top));
      }
      if (!o.near) return;
      const lo = Math.min(...cols.map((q) => q.y[j])) - L0, hi = Math.max(...caps.map((q) => q.bot)) - L0;
      for (let ci = 0; ci + 1 < COURSES.length; ci++) {
        const c0 = COURSES[ci], c1 = COURSES[ci + 1];
        if (c1 < lo - 0.2) continue;
        if (c0 > hi) break;
        const h = c1 - c0, y = L0 + c0;
        for (let s = -R() * 1.0; s < Ln.len;) {
          const len = (0.6 + R() * 1.2) * (h > 0.25 ? 1.2 : 1), s0 = Math.max(0, s);
          let s1 = Math.min(Ln.len, s + len);
          if (Ln.len - s1 < 0.35) s1 = Ln.len;
          while (s1 - s0 > 0.6 && bend(Ln, s0, s1) > 0.08) s1 = s0 + (s1 - s0) * 0.75;
          for (const q of caps) if (q.s1 > s0 + 0.25 && q.s1 < s1 - 0.2 && Math.abs(ceil(s0, q.s1) - ceil(q.s1, s1)) > 0.05 && ceil(s0, s1) < y + h + 0.1) { s1 = q.s1; break; }
          s = s1;
          const sm = (s0 + s1) / 2, A = colAt(s0), B = colAt(s1), M = colAt(sm);
          const foot = Math.min(A.y[j], B.y[j]) - (t ? 0.1 : 0.3), top = ceil(s0, s1);
          if (y + h < foot || y > top - 0.03) continue;
          const n = nrm(s0, s1), [px, pz] = pt(sm, 0, n);
          if (M.u < -0.4 && y > deck.y(px, pz) - DEEP) continue;
          const y1 = top - (y + h) < 0.09 ? top + 0.03 : y + h, y0 = Math.max(y, foot), ym = (y0 + y1) / 2;
          const proud = 0.05 + R() * 0.06 + (R() < 0.12 ? 0.05 : 0), g = 0.005 + R() * 0.012;
          const tint = ym - M.L < 0.45 ? pick(DAMP, R) : undefined, dim = light(M, ym) * (0.88 + 0.12 * smooth(foot, foot + 0.4, y0));
          const f = o.fine(px, pz);
          if (rich && h > 0.25 && R() < 0.3 && y1 - y0 > 0.22) {
            const sp = lerp(y0, y1, 0.4 + R() * 0.2);
            slab(f, pt(s0 + g, proud, n), pt(s1 - g, proud, n), n, y0 + 0.004, sp - 0.005, 0.3, R, dim, { tint });
            slab(f, pt(s0 + g, proud - 0.02, n), pt(s1 - g, proud - 0.02, n), n, sp + 0.004, y1 - 0.006, 0.3, R, dim, { tint });
          } else slab(f, pt(s0 + g, proud, n), pt(s1 - g, proud, n), n, y0 + 0.004, y1 - 0.006, 0.3, R, dim, { rich: rich && M.u > 0, tint });
        }
      }
    });
  });
}
function bend(Ln: Line, s0: number, s1: number) {
  const a = Ln.pt(s0), b = Ln.pt(Math.min(s1, Ln.len)), m = Ln.pt((s0 + Math.min(s1, Ln.len)) / 2);
  return Math.hypot(m[0] - (a[0] + b[0]) / 2, m[1] - (a[1] + b[1]) / 2);
}

function shallows(c: Creek, G: Ground) {
  const R = c.rng('shallows'), list: { a: XZ; b: XZ; n: XZ; y: number; d: number }[] = [];
  for (const k of [0, 1]) for (let s = 1.5; s < G.r.len - 1.5; s += 1.5 + R() * 3) {
    const q = G.at(k, s);
    if (q.u < 2.5 || (!k && s > EXIT[0] - 1.5 && s < EXIT[1] + 1.5)) continue;
    const t: XZ = [-q.nz, q.nx], p = xz(q, -0.15 - R() * 0.3), l = 0.3 + R() * 0.35;
    list.push({ a: [p[0] - t[0] * l, p[1] - t[1] * l], b: [p[0] + t[0] * l, p[1] + t[1] * l], n: [-q.nx, -q.nz], y: q.L + 0.03 + R() * 0.1, d: 0.5 + R() * 0.3 });
  }
  c.draw(CX, CZ, (o) => {
    if (!o.near) return;
    const Q = rng(77);
    for (const r of list) capstone(o.fine(r.a[0], r.a[1]), r.a, r.b, r.n, r.y - 0.4, r.y, r.d, Q, 0.6);
  });
}

const EXIT = [1.6, 3.6];

function exitSteps(c: Creek, G: Ground) {
  const [s0, s1] = EXIT, A = G.at(0, s0), B = G.at(0, s1), M = G.at(0, (s0 + s1) / 2);
  const floor = M.L - 0.3, top = Math.max(A.y[T0], B.y[T0], M.y[T0]) + 0.02, n = Math.ceil((top - floor) / 0.3), rise = (top - floor) / n, go = 0.55;
  const pos: number[] = [], idx: number[] = [];
  const box = (d0: number, d1: number, y: number) => {
    const q = [P3(A, T0, y), P3(B, T0, y), P3(B, T0, y), P3(A, T0, y)];
    [d0, d0, d1, d1].forEach((d, i) => { const [x, z] = xz(i % 3 ? B : A, d); q[i] = [x, y, z]; });
    const i = pos.length / 3;
    for (const p of q) pos.push(...p);
    idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  };
  const front = (i: number) => -(n - 1 - i) * go - 0.15;
  for (let i = 0; i < n; i++) box(front(i), 0.5, floor + rise * (i + 1));
  c.mesh(pos, idx);
  const [mx, mz] = xz(M, 0);
  c.draw(mx, mz, (o) => {
    const R = rng(515), out: XZ = [-M.nx, -M.nz];
    for (let i = 0; i < n; i++) {
      const y = floor + rise * (i + 1), d = front(i), a = xz(A, d), b = xz(B, d), back = 0.45 - d;
      const k = o.mid.paint(STONE, 0xe8e2d8, 1.1, 0.2), at = (Q: Col, dd: number, h: number): V => { const [x, z] = xz(Q, dd); return [x, h, z]; };
      const lo = floor - 0.3, ins = o.near ? 0.05 : 0;
      quadK(k, [at(A, d + ins, y - ins / 2), at(B, d + ins, y - ins / 2), at(B, 0.4, y - ins / 2), at(A, 0.4, y - ins / 2)], [0, 1, 0], 0xe8e2d8, [1.1, 1.1, 1.1, 1.1]);
      quadK(k, [at(A, d + ins, lo), at(B, d + ins, lo), at(B, d + ins, y - ins / 2), at(A, d + ins, y - ins / 2)], [out[0], 0, out[1]], 0xe8e2d8, [0.6, 0.6, 0.9, 0.9]);
      const tx = b[0] - a[0], tz = b[1] - a[1];
      for (const [Q, g] of [[A, -1], [B, 1]] as [Col, number][]) quadK(k, [at(Q, d + ins, lo), at(Q, 0.4, lo), at(Q, 0.4, y - ins / 2), at(Q, d + ins, y - ins / 2)], [tx * g, 0, tz * g], 0xe8e2d8, [0.6, 0.6, 0.9, 0.9]);
      if (o.near) {
        const cutAt = i % 2 ? 0.42 : 0.6, m: XZ = [lerp(a[0], b[0], cutAt), lerp(a[1], b[1], cutAt)], deep = Math.min(back, go + 0.5);
        for (const [p, q] of [[a, m], [m, b]]) capstone(o.fine(mx, mz), p, q, out, y - rise - 0.05, y, deep, R, 0.7 + 0.35 * (i / n));
      }
    }
  });
}

function rimGuard(c: Creek, G: Ground, D: Deck) {
  const line: V3[] = [];
  for (let s = 0.1; s < G.span[1][0] - 1.5; s += 0.5) {
    const q = G.at(1, s), [x, z] = xz(q, 0.3), [bx, bz] = xz(q, 2);
    if ((s > 3 && !c.onWay(bx, bz, 2.5)) || D.on(x, z, 1)) break;
    line.push([x, q.y[topRow(2)], z]);
  }
  if (line.length < 5) return;
  c.wall(line.filter((_, i) => i % 3 === 0 || i === line.length - 1), 1.1, 0.15, 'railing');
  const L = new Line(line.map((p): XZ => [p[0], p[2]]));
  const y = (px: number, pz: number) => { const t = L.project(px, pz)[0], i = L.seg(t); return lerp(line[i][1], line[i + 1][1], clamp((t - L.s[i]) / (L.s[i + 1] - L.s[i] || 1), 0, 1)); };
  c.draw(line[0][0], line[0][2], (o) => guard(o, L.p, y, 1, true));
}

interface Walk { x: number; z: number; hw: number; line?: Line; end: number }

class Deck {
  b: Bridge; z0: number; z1: number; x0: number; x1: number;
  walks: Walk[];
  za: number; zb: number;
  neck = [{ c: CX - 0.45, hw: DISC.walk / 2 }, { c: CX - 0.55, hw: DISC.walk / 2 }];
  grade: (x: number, z: number) => number;
  full: boolean;
  constructor(b: Bridge, c: Creek) {
    this.b = b; this.grade = (x, z) => c.grade(x, z);
    const A = b.at(0), B = b.at(b.len);
    this.x0 = A[0]; this.z0 = A[2]; this.x1 = B[0]; this.z1 = B[2];
    this.walks = [[this.x0, this.z0], [this.x1, this.z1]].map(([x, z]) => {
      for (const h of c.M.g.near(x, z, 1, (e) => !e.hidden && !e.bridge && e.cls === 'walk')) {
        const l = h.e.line;
        for (const end of [0, 1]) { const p = l.p[end ? l.p.length - 1 : 0]; if (Math.hypot(p[0] - x, p[1] - z) < 0.3) return { x, z, hw: h.e.hw, line: l, end }; }
      }
      return { x, z, hw: b.half[0], end: 0 };
    });
    const [N, S] = this.walks;
    if (S.hw > 1.8) this.neck[1] = { c: S.x, hw: S.hw };
    this.full = !!N.line && N.hw < 1.8 && N.line.len > 6 && N.line.len < 14;
    this.za = this.full ? this.z0 - N.line!.len + 0.7 : N.line && N.hw < 1.8 ? this.z0 - Math.min(7.5, N.line.len - 2) : this.z0;
    this.zb = S.line ? this.z1 + Math.min(6, S.line.len - 1) : this.z1;
  }
  t(z: number) { return clamp(((z - this.z0) / (this.z1 - this.z0)) * this.b.len, 0, this.b.len); }
  y(x: number, z: number) {
    if (z < this.z0) return lerp(this.b.deck(0), this.grade(x, z) + 0.03, smooth(0, 2.5, this.z0 - z));
    if (z > this.z1) return lerp(this.b.deck(this.b.len), this.grade(x, z) + 0.03, smooth(0, Math.min(3, this.zb - this.z1), z - this.z1));
    return this.b.deck(this.t(z));
  }
  axis(z: number) { return lerp(this.x0, this.x1, clamp((z - this.z0) / (this.z1 - this.z0), 0, 1)); }
  centre(W: Walk, z: number) {
    if (!W.line) return W.x;
    const p = W.line.p;
    for (let i = 0; i + 1 < p.length; i++) {
      const a = p[i], b = p[i + 1];
      if ((z - a[1]) * (z - b[1]) <= 0 && a[1] !== b[1]) return lerp(a[0], b[0], (z - a[1]) / (b[1] - a[1]));
    }
    return W.x;
  }
  through(z: number): [number, number] {
    const i = z < CZ ? 0 : 1, N = this.neck[i], W = this.walks[i], dz = Math.abs(z - CZ), lim = Math.abs((i ? this.zb : this.za) - CZ);
    const e = smooth(RAD, i ? Math.abs(this.z1 - CZ) : lim, dz), cx = lerp(N.c, this.centre(W, z), e);
    const flare = 1.1 * (1 - Math.sqrt(1 - clamp((dz - (lim - 1.6)) / 1.2, 0, 1) ** 2));
    const hw = !i && this.full ? N.hw + flare : lerp(N.hw, W.hw, e);
    return [cx - hw, cx + hw];
  }
  edges(z: number): [number, number] {
    const [a, b] = this.through(z), dz = Math.abs(z - CZ);
    if (dz >= RAD) return [a, b];
    const w = Math.sqrt(RAD * RAD - dz * dz);
    return [Math.min(a, CX - w), Math.max(b, CX + w)];
  }
  corner(i: number, e: number) {
    const N = this.neck[i], dx = N.c + (e ? N.hw : -N.hw) - CX, dz = Math.sqrt(RAD * RAD - dx * dx) * (i ? 1 : -1);
    const a = Math.atan2(dz, dx);
    return !e && a < 0 ? a + Math.PI * 2 : a;
  }
  away(x: number, z: number) {
    const zc = clamp(z, this.za, this.zb), [a, b] = this.edges(zc);
    return Math.hypot(Math.max(a - x, x - b, 0), z - zc);
  }
  on(x: number, z: number, pad = 0) { return this.away(x, z) <= pad; }
  uv(x: number, z: number): [number, number] {
    const S = this.walks[1];
    if (!S.line || S.hw < 1.8) return [x - CX + SLAB / 2, z - CZ];
    const fit = Math.max(1, Math.round((S.hw * 2) / SLAB)) * SLAB, grow = Math.sqrt(clamp(fit / (S.hw * 2), 0.7, 1.4));
    const at = S.end ? S.line.len : 0, [, , dx, dz] = S.line.at(at), rx = x - S.x, rz = z - S.z;
    let off = -rx * dz + rz * dx, along = at + rx * dx + rz * dz;
    if (z > S.z) { const q = S.line.project(x, z); along = q[0]; off = q[2]; }
    return [((off / S.hw) / 2 + 0.5) * fit, along * grow];
  }
}

function buildDeck(c: Creek, D: Deck) {
  if (D.b.openDisc) D.b.openDisc(); else D.b.claim({ guards: false });
  const zn = onArc(D.corner(0, 0))[1], zn2 = onArc(D.corner(0, 1))[1], zw = onArc(D.corner(1, 0))[1], zs2 = onArc(D.corner(1, 1))[1];
  const n0 = Math.min(zn, zn2), n1 = Math.max(zn, zn2), s0 = Math.min(zw, zs2), s1 = Math.max(zw, zs2);
  const rows = (n: number, m: number, fine = 1) => {
    const out: number[] = [];
    const fill = (a: number, b: number, k: number) => { if (b - a > 1e-3) for (let i = 0; i < k; i++) out.push(lerp(a, b, i / k)); };
    const per = (a: number, b: number) => Math.max(1, Math.ceil((b - a) / fine));
    if (D.full) { fill(D.za, D.za + 1.6, fine > 1 ? 2 : 6); fill(D.za + 1.6, D.z0, per(D.za + 1.6, D.z0)); } else fill(D.za, D.z0, per(D.za, D.z0));
    fill(D.z0, n0, m); fill(n0, n1, 2);
    const A = Math.asin((n1 - CZ) / RAD), B = Math.asin((s0 - CZ) / RAD);
    for (let i = 0; i < n; i++) out.push(CZ + Math.sin(lerp(A, B, i / n)) * RAD);
    fill(s0, s1, 2); fill(s1, D.z1, m); fill(D.z1, D.zb, per(D.z1, D.zb)); out.push(D.zb);
    return out;
  };
  const ringOf = (Z: number[]): XZ[] => [...Z.map((z): XZ => [D.edges(z)[1], z]), ...Z.slice().reverse().map((z): XZ => [D.edges(z)[0], z])];
  const zs = rows(20, 6);
  c.platform(ringOf(zs.filter((z) => z >= D.z0 - 1e-6 && z <= D.z1 + 1e-6)), (x, z) => D.y(x, z));
  c.clearGrass(ringOf(zs));
  const pos: number[] = [], idx: number[] = [];
  for (const part of [zs.filter((z) => z <= D.z0 + 1e-6), zs.filter((z) => z >= D.z1 - 1e-6)]) {
    if (part.length < 2) continue;
    part.forEach((z, r) => {
      const [a, b] = D.edges(z), i = pos.length / 3;
      for (let q = 0; q <= 4; q++) { const x = lerp(a, b, q / 4); pos.push(x, D.y(x, z), z); }
      if (r) for (let q = 0; q < 4; q++) idx.push(i - 5 + q, i + q, i + q + 1, i - 5 + q, i + q + 1, i - 4 + q);
    });
  }
  c.mesh(pos, idx);

  const arcs = [[D.corner(1, 0), D.corner(0, 0)], [D.corner(0, 1), D.corner(1, 1)]];
  const rails = arcs.map(([a, b]) => arc(a, b, 32, RAD + 0.03));
  for (const [a, b] of arcs) c.wall(arc(a, b, 14, RAD + 0.03).map(([x, z]): V3 => [x, D.y(x, z), z]), 1.1, 0.15, 'railing');

  c.draw(CX, CZ, (o) => {
    const Z = rows(o.lod ? 8 : 28, o.lod ? 2 : 6, o.lod ? 4 : 1), g = o.world.g, k = o.big;
    g.use(LAYER.sidewalk, 0xffffff, 1, 3);
    const slope = (D.y(0, CZ + 1) - D.y(0, CZ - 1)) / 2, nl = Math.hypot(1, slope);
    const lift = (z: number) => 0.012 * smooth(0, 1, Math.min(z - D.za, D.zb - z)) + 0.006 * smooth(0, 0.6, Math.min(z - D.za, D.zb - z)) - 0.004 * (1 - smooth(0, 0.4, Math.min(z - D.za, D.zb - z)));
    const across = o.lod ? 1 : 4;
    const put = (x: number, z: number) => { const [u, v] = D.uv(x, z); return g.v(x, D.y(x, z) + lift(z), z, 0, 1 / nl, -slope / nl, u, v); };
    const sheet = (list: number[], n: number) => {
      let prev = -1;
      for (const z of list) {
        const [a, b] = D.edges(z), i = g.n;
        for (let q = 0; q <= n; q++) put(lerp(a, b, q / n), z);
        if (prev >= 0) for (let q = 0; q < n; q++) { g.up(prev + q, prev + q + 1, i + q + 1); g.up(prev + q, i + q + 1, i + q); }
        prev = i;
      }
    };
    sheet(Z.filter((z) => z <= D.z0 + 1e-6), across);
    sheet(Z.filter((z) => z >= D.z0 - 1e-6 && z <= D.z1 + 1e-6), 1);
    sheet(Z.filter((z) => z >= D.z1 - 1e-6), across);
    k.paint('concrete', 0xd8d0c4, 0.55, 0.5);
    const S = Z.filter((z) => z > CZ - RAD && z < CZ + RAD);
    for (let i = 0; i + 1 < S.length; i++) {
      const [a0, b0] = D.edges(S[i]), [a1, b1] = D.edges(S[i + 1]), y0 = D.y(0, S[i]) - DEEP, y1 = D.y(0, S[i + 1]) - DEEP;
      k.faceTo([a0, y0, S[i]], [b0, y0, S[i]], [b1, y1, S[i + 1]], [a1, y1, S[i + 1]], 0, -1, 0);
    }
    if (!o.lod) {
      o.flat.paint('concrete', 0xffffff, 0.9, 0.3);
      for (let i = 0; i + 1 < Z.length; i++) for (const e of [0, 1]) {
        const zm = (Z[i] + Z[i + 1]) / 2;
        if ((zm > (e ? zn2 : zn) && zm < (e ? zs2 : zw)) || (D.full && zm < D.za + 0.5)) continue;
        const x0 = D.edges(Z[i])[e], x1 = D.edges(Z[i + 1])[e], y0 = D.y(x0, Z[i]), y1 = D.y(x1, Z[i + 1]);
        o.flat.faceTo([x0, y0 - 0.3, Z[i]], [x1, y1 - 0.3, Z[i + 1]], [x1, y1 + lift(Z[i + 1]), Z[i + 1]], [x0, y0 + lift(Z[i]), Z[i]], e ? 1 : -1, 0, 0);
      }
    }
    for (const [A0, A1] of arcs) {
      const n = o.lod ? 8 : 32;
      const at = (i: number, h: number, r = RAD): V => { const [x, z] = onArc(lerp(A0, A1, i / n), r); return [x, D.y(x, z) + h, z]; };
      for (let i = 0; i < n; i++) {
        const a = lerp(A0, A1, (i + 0.5) / n), N = [Math.cos(a), 0, Math.sin(a)];
        k.paint('painted', STEEL, 0.9, 0.3);
        quadK(k, [at(i, -BAND), at(i + 1, -BAND), at(i + 1, 0.018), at(i, 0.018)], N, STEEL, [0.7, 0.7, 0.95, 0.95]);
        k.paint('tinted', 0x8f887c, 0.8, 0.4);
        quadK(k, [at(i, -DEEP, RAD - 0.06), at(i + 1, -DEEP, RAD - 0.06), at(i + 1, -BAND, RAD - 0.06), at(i, -BAND, RAD - 0.06)], N, 0x8f887c, [0.75, 0.75, 0.7, 0.7]);
        if (!o.lod) quadK(k, [at(i, -BAND, RAD - 0.06), at(i + 1, -BAND, RAD - 0.06), at(i + 1, -BAND), at(i, -BAND)], [0, -1, 0], 0x8f887c, [0.5, 0.5, 0.6, 0.6]);
      }
      if (o.near) {
        const R = rng(A0 > 1 ? 11 : 12), [fx, fz] = onArc((A0 + A1) / 2), f = o.fine(fx, fz), len = (A1 - A0) * RAD;
        for (let r = 0; r < 4; r++) for (let s = -R() * 0.4; s < len;) {
          const l = 0.4 + R() * 0.55, q0 = Math.max(0, s), q1 = Math.min(len, s + l);
          s += l;
          const A = lerp(A0, A1, (q0 + 0.018) / len), B = lerp(A0, A1, (q1 - 0.018) / len), M = (A + B) / 2, rr = RAD - 0.035;
          const y = D.y(0, CZ + Math.sin(M) * rr) - DEEP + (r * FASCIA) / 4;
          slab(f, onArc(A, rr), onArc(B, rr), [Math.cos(M), Math.sin(M)], y + 0.014, y + FASCIA / 4 - 0.014, 0.05, R, 1.3, { tint: pick([0xffe0b0, 0xf4d4a8, 0xffe8c8, 0xead0a8], R), rough: 0.4 });
        }
      }
    }
    for (const line of rails) guard(o, line, (x, z) => D.y(x, z), 1);
  });
}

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

function guard(o: Sink, pts: XZ[], y: (x: number, z: number) => number, inward: number, ashore = false) {
  const Ln = new Line(pts), len = Ln.len, bays = Math.max(1, Math.round(len / 1.8)), bw = len / bays;
  const P = (s: number, h: number, off = 0): V => { const p = Ln.pt(clamp(s, 0, len), off * inward); return [p[0], y(p[0], p[1]) + h, p[1]]; };
  const N = (s: number): V => { const [, , dx, dz] = Ln.at(clamp(s, 0, len - 1e-3)); return [-dz, 0, dx]; };
  const H = 1.07, TOP = 0.94, BOT = 0.09, sub = o.lod || ashore ? 1 : 2;
  const run = (h: number, off = 0) => Array.from({ length: bays * sub + 1 }, (_, i) => P((len * i) / (bays * sub), h, off));
  const rect = (w: number, h: number) => [[-w, -h], [w, -h], [w, h], [-w, h]];
  const k = o.mid.paint('painted', STEEL, 1.1, 0.1);
  if (o.lod) {
    k.sweep(rect(0.04, 0.03), run(H, 0.05));
    const per = ashore ? 1 : 2;
    for (let i = 0; i <= bays * per; i++) { const s = (i * bw) / per; bar(k, P(s, 0), P(s, H), 0.06, 0.04, N(s)); }
    return;
  }
  k.sweep([[-0.045, -0.012], [0.045, -0.012], [0.05, 0], [0.04, 0.016], [-0.04, 0.016], [-0.05, 0]], run(H, 0.06), { caps: true, smooth: true });
  k.sweep(rect(0.024, 0.013), run(TOP), { caps: true });
  k.sweep(rect(0.022, 0.013), run(BOT), { caps: true });
  for (let i = 0; i <= bays; i++) {
    const s = i * bw, n = N(s);
    bar(k, P(s, ashore ? -0.1 : -BAND + 0.03), P(s, TOP), 0.06, 0.05, n);
    bar(k, P(s, TOP, 0), P(s, H - 0.035, 0), 0.03, 0.03, n);
    bar(k, P(s, H - 0.045, -0.01), P(s, H - 0.012, 0.07), 0.03, 0.025, n);
    if (o.near && !ashore) { const [x, , z] = P(s, 0); bar(o.fine(x, z).paint('painted', STEEL, 0.9, 0.2), P(s, -BAND + 0.02, -0.005), P(s, -0.02, -0.005), 0.12, 0.07, n); }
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

type Plant = Parameters<Creek['copies']>[0][number];
const MAX_PLANTS = 145;
function plant(c: Creek, G: Ground, D: Deck) {
  if (c.quality === 'low') return;
  const R = c.rng('plants'), mats: Plant[] = [], out: Plant[] = [];
  const add = (kind: Copy['kind'], x: number, y: number, z: number, s: number, tall = 1, color?: number) => out.push({ kind, x, y: y - 0.03, z, sx: s, sy: s * tall, sz: s, ...(color ? { color } : {}) });
  const yawOf = (q: Col) => Math.atan2(q.nx, q.nz);
  for (const k of [0, 1]) {
    const [a, b] = G.span[k];
    for (let t = 0; t < 2; t++) {
      const j = topRow(t);
      for (let s = 0.5 + R() * 0.5; s < G.r.len - 0.5;) {
        const q = G.at(k, s), w = treadW(q, t);
        if ((s > a - 0.7 && s < b + 0.7) || w < 0.5) { s += 0.5; continue; }
        const [cx, cz] = xz(q, q.d[j] + w / 2), clump = noise(cx / 3.5, cz / 3.5, 21 + t);
        if (!k && q.west) {
          const wallUp = q.y[j + SUB + 1] - q.y[j + SUB];
          if (wallUp > 0.5 && w > 1 && R() < 0.6) { const d = q.d[j + SUB] - 0.35, [x, z] = xz(q, d); add(R() < 0.5 ? 'fern' : 'fountain', x, heightAt(q, d), z, 0.6 + R() * 0.25, 0.8); }
          s += 1.1;
          continue;
        }
        const front = Math.min(0.45, w * 0.45), deep = w - front, step = 1.5;
        if (deep > 0.3) {
          const [x, z] = xz(q, q.d[j] + front + deep / 2 + 0.05);
          mats.push({ kind: 'cover', x, y: q.y[j] - 0.02, z, yaw: yawOf(q) + (R() < 0.5 ? 0 : Math.PI), sx: (step + 0.1) / 2.2, sz: Math.max(0.25, deep) / 2.4, sy: 1.6 + R() * 0.7 });
        }
        const size = clamp(w / 1.4, 0.5, 1);
        for (let m = 0; m < 3; m++) {
          const Q = G.at(k, s + (m - 1) * 0.5 + (R() - 0.5) * 0.3), W = treadW(Q, t);
          if (W < 0.5 || (clump < 0.3 && m === 2)) continue;
          const d = Q.d[j] + lerp(Math.min(0.5, W * 0.55), W - 0.2, R()), [x, z] = xz(Q, d), y = Q.y[j], r = R();
          if (clump > 0.6 && r < 0.5) add('cone', x, y, z, (0.6 + R() * 0.2) * size, 0.8, 0xc8a434);
          else if (r < 0.45) add('fountain', x, y, z, (0.6 + R() * 0.25) * size, 0.7);
          else if (r < 0.8) add('fern', x, y, z, (0.75 + R() * 0.3) * size, 0.75);
          else add('hosta', x, y, z, (0.6 + R() * 0.2) * size, 0.8);
        }
        if (R() < 0.4 && w > 0.8) { const [x, z] = xz(q, q.d[j] + 0.3); add('trail', x, q.y[j] + 0.06, z, 1.0 + R() * 0.3, 0.9); }
        s += step;
      }
    }
  }
  for (const [gx, gz] of GROVE) for (let i = 0; i < 18; i++) {
    const an = i * 2.4 + R() * 0.5, r = 1.2 + (i / 18) * 2.2, x = gx + Math.cos(an) * r, z = gz + Math.sin(an) * r;
    if (D.on(x, z, 0.8) || c.onWay(x, z, 0.5)) continue;
    const l = G.r.locate(x, z), q = G.at(l.o < 0 ? 0 : 1, l.s), d = Math.abs(l.o) - q.shore;
    if (d < q.d[S0] + 0.3 || d > q.d[B1] - 0.4) continue;
    add(i % 4 === 0 ? 'hosta_pale' : i % 2 ? 'hosta' : 'fern', x, c.ground(x, z), z, 0.75 + R() * 0.3, 0.85);
  }
  const room = Math.max(0, MAX_PLANTS - mats.length), keep = out.length > room ? out.filter((_, i) => Math.floor((i * room) / out.length) !== Math.floor(((i + 1) * room) / out.length)) : out;
  c.copies([...mats, ...keep]);
}

function trees(c: Creek, G: Ground, D: Deck) {
  c.moveTree(-35.8, -428.5, GROVE[0][0], GROVE[0][1]);
  c.moveTree(-41.8, -410.4, GROVE[1][0], GROVE[1][1]);
  c.tree(GROVE[2][0], GROVE[2][1], { species: 'locust', height: 10 });
  c.trees((t) => {
    const l = G.r.locate(t.x, t.z), k = l.o < 0 ? 0 : 1, q = G.at(k, l.s), d = Math.abs(l.o) - q.shore;
    if (D.on(t.x, t.z, 0.8)) { t.remove(); return; }
    if (d >= q.d[S0] + 0.8) return;
    if (!k && q.west && d > 3) {
      const [x, z] = xz(q, q.d[S0] + 1.8);
      if (!D.on(x, z, 1.5) && !c.onWay(x, z, 1)) { t.move(x, z); return; }
    }
    t.remove();
  });
}

function build(c: Creek) {
  const b = c.bridge(BRIDGE);
  if (!b) throw new Error('footbridge missing');
  const D = new Deck(b, c), G = new Ground(c, D);

  const pos: number[] = [], idx: number[] = [];
  for (const k of [0, 1]) {
    const base = pos.length / 3, C = G.cols[k];
    C.forEach((q, i) => {
      for (let j = 0; j < ROWS; j++) pos.push(...P3(q, j, Math.max(q.y[j], q.L - 0.3)));
      if (!i) return;
      for (let j = 0; j + 1 < ROWS; j++) {
        const A = C[i - 1];
        if (Math.max(q.d[j + 1] - q.d[j], A.d[j + 1] - A.d[j], Math.abs(q.y[j + 1] - q.y[j]), Math.abs(A.y[j + 1] - A.y[j])) < 1e-4) continue;
        const p = base + (i - 1) * ROWS + j, n = p + ROWS;
        idx.push(p, n, n + 1, p, n + 1, p + 1);
      }
    });
  }
  const edge = (k: number) => G.cols[k].map((q) => xz(q, q.d[ROWS - 1]));
  c.reshape({ ring: [...edge(0), ...edge(1).reverse()], pos, idx, finish: null, key: 'grass', cutPaths: true });
  c.clipWalls((x, z) => c.owns(x, z, 18) && z < -409.5);
  c.remove(...c.items(8).filter((it) => it.inferred), ...c.invented('bench', -55.59, -410.18), ...c.invented('bin', -52.4, -409.91));

  c.draw(CX, CZ, (o) => drawGround(o, G, c));
  for (const k of [0, 1]) for (let t = 0; t < TIERS; t++) layWall(c, G, k, t, D);
  shallows(c, G);
  exitSteps(c, G);
  rimGuard(c, G, D);
  buildDeck(c, D);
  plant(c, G, D);
  trees(c, G, D);
}
