
import * as THREE from 'three/webgpu';
import type { Steps } from '../hero-pace.ts';
import { RISER } from './walkin-dh.ts';
import { piece, type Attr, type Corner } from './walkin-leaf-cut.ts';
import type { Found, Share } from './walkin-leaf-find.ts';
import { emptyBox, gather, normalOf, partsOf, sourcesNear, triBox, type Frame, type Source } from './walkin-leaf-near.ts';

export interface Sheet { p: ArrayLike<number>; n: number; glass: boolean; skip?: (i: number) => boolean }
export interface Way { s0: number; s1: number; y0: number; y1: number; a: number; half: number }

export interface Lift {
  s0: number; s1: number; a0: number; a1: number;
  was: number; top: number; floor: number; head: number;
  ceil: number;
  knots: [number, number][];
}

const ROOM = 1.9, GAIN = 0.08;
const FOOT = 0.02;

export const wantsLift = (dy: number, tall: number) => dy > 0.1 && dy <= 1.3 && (dy > RISER || tall - dy < ROOM);

export function liftY(L: Lift, y: number): number {
  const K = L.knots;
  if (y <= K[0][0] || y >= K[K.length - 1][0]) return y;
  for (let i = 1; i < K.length; i++) if (y <= K[i][0]) { const [a, b] = K[i - 1], [c, d] = K[i]; return b + ((y - a) / (c - a)) * (d - b); }
  return y;
}

class Grid {
  w: number; h: number; d: Float32Array; g: Uint8Array; s0: number; y0: number; c: number;
  constructor(s0: number, s1: number, y0: number, y1: number, c = 0.025) {
    this.s0 = s0; this.y0 = y0; this.c = c; this.w = Math.ceil((s1 - s0) / c); this.h = Math.ceil((y1 - y0) / c);
    this.d = new Float32Array(this.w * this.h).fill(NaN); this.g = new Uint8Array(this.w * this.h);
  }
  paint(S: Sheet, a0: number, a1: number) {
    const p = S.p, { c, w, h } = this;
    for (let i = 0; i < S.n; i++) {
      if (S.skip?.(i)) continue;
      const o = i * 9, x0 = p[o], y0 = p[o + 1], z0 = p[o + 2];
      const ux = p[o + 3] - x0, uy = p[o + 4] - y0, uz = p[o + 5] - z0, vx = p[o + 6] - x0, vy = p[o + 7] - y0, vz = p[o + 8] - z0;
      const det = ux * vy - vx * uy;
      if (Math.abs(det) < 1e-7) continue;
      const i0 = Math.max(0, Math.floor((Math.min(0, ux, vx) + x0 - this.s0) / c)), i1 = Math.min(w - 1, Math.floor((Math.max(0, ux, vx) + x0 - this.s0) / c));
      const j0 = Math.max(0, Math.floor((Math.min(0, uy, vy) + y0 - this.y0) / c)), j1 = Math.min(h - 1, Math.floor((Math.max(0, uy, vy) + y0 - this.y0) / c));
      for (let j = j0; j <= j1; j++) for (let k = i0; k <= i1; k++) {
        const x = this.s0 + (k + 0.5) * c - x0, y = this.y0 + (j + 0.5) * c - y0, u = (x * vy - vx * y) / det, v = (ux * y - x * uy) / det;
        if (u < 0 || v < 0 || u + v > 1) continue;
        const a = z0 + u * uz + v * vz, q = j * w + k;
        if (a < a0 || a > a1 || a >= this.d[q]) continue;
        this.d[q] = a; this.g[q] = +S.glass;
      }
    }
  }
  col(s: number) { return Math.max(0, Math.min(this.w - 1, Math.floor((s - this.s0) / this.c))); }
  row(y: number) { return Math.max(0, Math.min(this.h - 1, Math.floor((y - this.y0) / this.c))); }
  at(s: number, y: number) { return this.row(y) * this.w + this.col(s); }
}

function over(sheets: readonly Sheet[], s: number, a: number, lo: number, hi: number): number {
  let best = NaN;
  for (const S of sheets) {
    if (S.glass) continue;
    const p = S.p;
    for (let i = 0; i < S.n; i++) {
      const o = i * 9, x0 = p[o], y0 = p[o + 1], z0 = p[o + 2];
      if ((y0 < lo && p[o + 4] < lo && p[o + 7] < lo) || (y0 > hi && p[o + 4] > hi && p[o + 7] > hi)) continue;
      const ux = p[o + 3] - x0, uz = p[o + 5] - z0, vx = p[o + 6] - x0, vz = p[o + 8] - z0, det = ux * vz - vx * uz;
      if (Math.abs(det) < 1e-6) continue;
      const u = ((s - x0) * vz - vx * (a - z0)) / det, v = (ux * (a - z0) - (s - x0) * uz) / det;
      if (u < 0 || v < 0 || u + v > 1 || S.skip?.(i)) continue;
      const uy = p[o + 4] - y0, vy = p[o + 7] - y0;
      if (Math.abs(det) < 0.7 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx)) continue;
      const y = y0 + u * uy + v * vy;
      if (y >= lo && y <= hi && !(y >= best)) best = y;
    }
  }
  return best;
}
const mid3 = (v: number[]) => { const q = v.filter((x) => x === x).sort((a, b) => a - b); return q.length ? q[q.length >> 1] : NaN; };

export function ceilingOver(W: Way, sheets: readonly Sheet[]): number {
  const m = (W.s0 + W.s1) / 2, q = (W.s1 - W.s0) * 0.3, rows: number[] = [];
  for (const d of [0.5, 0.8, 1.1]) rows.push(mid3([-q, 0, q].map((o) => over(sheets, m + o, W.a - d, W.y1 - 0.1, W.y1 + 6))));
  return mid3(rows);
}

function surround(W: Way, sheets: readonly Sheet[], wall: number): number {
  let w = 0;
  for (const S of sheets) {
    if (S.glass || !S.n) continue;
    const p = S.p as number[], near: number[] = [], b = emptyBox();
    for (let i = 0; i < S.n; i++) {
      triBox(p, i, b);
      if (b[0] > W.s0 - 0.55 && b[3] < W.s1 + 0.55 && b[2] > W.a - 0.9 && b[5] < W.a + 0.9 && b[4] < W.y1 + 1.6 && !S.skip?.(i)) near.push(i);
    }
    if (near.length < 8 || near.length > 6000) continue;
    const set = new Set(near), src = { p, tri: { length: S.n } } as unknown as Source;
    for (const P of partsOf(src, (i) => set.has(i))) {
      const b = P.box;
      if (b[0] > W.s0 + 0.1 || b[3] < W.s1 - 0.1 || b[4] < W.y1 - 0.1 || b[4] > W.y1 + 1.6 || P.d > 0.8 || Math.abs(P.ca - W.a) > 0.6) continue;
      if (P.d < 0.01 && Math.abs(P.ca - wall) < 0.012) continue;
      const l = W.s0 - b[0], r = b[3] - W.s1;
      if (l < 0.5 && r < 0.5 && Math.abs(l - r) < 0.15) w = Math.max(w, Math.max(l, r) + 0.01);
    }
  }
  return w;
}

export function planLift(W: Way, floor: number, sheets: readonly Sheet[], roof = NaN): Lift | null {
  const was = Math.min(W.y0, 0), top = W.y1, tall = top - was, dy = floor - was, m = (W.s0 + W.s1) / 2;
  if (!wantsLift(dy, tall) || tall < 1) return null;
  let ceil = ceilingOver(W, sheets);
  if (!(ceil === ceil)) ceil = roof > top ? roof : top + dy + 0.4;
  ceil = Math.min(ceil, top + 3);
  if (ceil < top + GAIN) return null;

  const G = new Grid(W.s0 - 0.8, W.s1 + 0.8, was, ceil);
  for (const S of sheets) G.paint(S, W.a - 0.7, W.a + 0.7);
  const c = G.c;
  const side = (dir: number) => {
    const e = dir < 0 ? W.s0 : W.s1, at = (k: number, y: number) => G.at(e + dir * k, y);
    const wall = mid3([0.8, 1.2, 1.6].map((y) => G.d[at(0.6, was + y)]));
    if (!(wall === wall)) return { w: 0.12, wall };
    let w = 0;
    for (let k = c / 2; k < 0.25; k += c) {
      let off = 0;
      for (const y of [0.8, 1.2, 1.6]) { const d = G.d[at(k, was + y)]; if (!(Math.abs(d - wall) < 0.012)) off++; }
      if (off >= 2) w = k + c / 2; else if (k - w > 0.06) break;
    }
    return { w: Math.max(0.08, Math.min(0.25, w + 0.01)), wall };
  };
  const L = side(-1), R = side(1), wall = mid3([L.wall, R.wall]);
  L.w = R.w = Math.max(L.w, R.w, surround(W, sheets, wall));
  const q = (W.s1 - W.s0) * 0.3, cols = [-q, -q / 2, 0, q / 2, q];
  const rowAt = (y: number) => mid3(cols.map((o) => G.d[G.at(m + o, y)]));
  const glassy = (y: number) => cols.filter((o) => G.g[G.at(m + o, y)]).length >= 3;
  const back = mid3([0.1, 0.2, 0.3].map((k) => rowAt(ceil - k)));
  const plain = (y: number) => !glassy(y) && (Math.abs(rowAt(y) - wall) < 0.012 || Math.abs(rowAt(y) - back) < 0.012);
  let end = top, miss = 0;
  for (let y = top + c / 2; y < ceil - 0.02; y += c) {
    if (!plain(y)) { end = y + c / 2; miss = 0; } else if ((miss += c) > 0.15) break;
  }
  const above = end - top, bar = Math.min(above, 0.08), transom = above - bar > 0.15 ? above - bar : 0;
  const fixed = transom ? bar : Math.min(above, 0.15);

  const head = Math.min(floor + tall, ceil - Math.max(fixed, 0.03) - (transom ? 0.04 : 0));
  if (head - top < GAIN) return null;
  const rise = head - top;

  const knots: [number, number][] = [[was, was], [was + FOOT, floor + FOOT * ((head - floor) / tall)], [top, head]];
  let y = top, z = head;
  if (fixed > 0.005 && top + fixed < ceil - 0.01) { y = top + fixed; z = head + fixed; knots.push([y, z]); }
  if (transom && end < ceil - 0.05) {
    const give = Math.min(rise, transom * 0.85);
    knots.push([end, Math.min(ceil - 0.02, Math.max(z + 0.02, end + rise - give))]);
  }
  knots.push([ceil, ceil]);

  const ds: number[] = [];
  for (let k = 0; k < G.d.length; k += 3) { const s = G.s0 + ((k % G.w) + 0.5) * c; if (s > W.s0 - L.w && s < W.s1 + R.w && G.d[k] === G.d[k]) ds.push(G.d[k]); }
  ds.sort((a, b) => a - b);
  const inner = ds.length ? ds[Math.floor(ds.length * 0.03)] : W.a, outer = ds.length ? ds[Math.floor(ds.length * 0.97)] : W.a;
  return {
    s0: W.s0 - L.w, s1: W.s1 + R.w, a0: Math.max(W.a - 0.6, Math.min(inner, W.a - W.half) - 0.12), a1: Math.min(W.a + 0.8, Math.max(outer, W.a + W.half) + 0.4),
    was, top, floor, head, ceil, knots,
  };
}


type Poly = number[][];
function split(P: Poly, ax: number, v: number): [Poly, Poly] {
  const lo: Poly = [], hi: Poly = [];
  let below = false, above = false;
  for (const q of P) { if (q[ax] < v - 1e-6) below = true; else if (q[ax] > v + 1e-6) above = true; }
  if (!above) return [P, []];
  if (!below) return [[], P];
  for (let i = 0; i < P.length; i++) {
    const A = P[i], B = P[(i + 1) % P.length], da = A[ax] - v, db = B[ax] - v;
    if (da <= 0) lo.push(A);
    if (da >= 0) hi.push(A);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) { const t = da / (da - db), M = A.map((x, k) => x + (B[k] - x) * t); M[ax] = v; lo.push(M); hi.push(M); }
  }
  return [lo.length >= 3 ? lo : [], hi.length >= 3 ? hi : []];
}

interface Out { cut: Corner[]; y: number[] }
function emit(P: Poly, t: number, o: Out, f?: (y: number) => number) {
  for (let i = 1; i + 1 < P.length; i++) for (const q of [P[0], P[i], P[i + 1]]) { o.cut.push({ t, w: [q[3], q[4], q[5]] }); o.y.push(f ? f(q[1]) : q[1]); }
}

export function raise(P: Poly, t: number, L: Lift, o: Out) {
  let rest = P;
  const keep = (Q: Poly) => { if (Q.length) emit(Q, t, o); };
  let Q: Poly;
  [Q, rest] = split(rest, 0, L.s0); keep(Q); if (!rest.length) return;
  [rest, Q] = split(rest, 0, L.s1); keep(Q); if (!rest.length) return;
  [Q, rest] = split(rest, 1, L.was); keep(Q); if (!rest.length) return;
  [rest, Q] = split(rest, 1, L.ceil); keep(Q); if (!rest.length) return;
  const f = (y: number) => liftY(L, y);
  for (let i = 1; i < L.knots.length - 1 && rest.length; i++) { [Q, rest] = split(rest, 1, L.knots[i][0]); emit(Q, t, o, f); }
  emit(rest, t, o, f);
}

const polyOf = (p: ArrayLike<number>, i: number): Poly => [0, 1, 2].map((c) => [p[i * 9 + c * 3], p[i * 9 + c * 3 + 1], p[i * 9 + c * 3 + 2], +(c === 0), +(c === 1), +(c === 2)]);

function build(src: Source, f: Frame, o: Out): THREE.BufferGeometry {
  const g = piece(src.g, [], o.cut);
  let A = g.attributes.position as Attr;
  if (!(A.array instanceof Float32Array)) {
    const F = new Float32Array(A.count * 3);
    for (let i = 0; i < A.count; i++) { F[i * 3] = A.getX(i); F[i * 3 + 1] = A.getY(i); F[i * 3 + 2] = A.getZ(i); }
    g.setAttribute('position', (A = new THREE.BufferAttribute(F, 3)));
  }
  const M = src.mesh.matrixWorld, inv = M.clone().invert(), v = new THREE.Vector3();
  for (let i = 0; i < o.y.length; i++) { v.fromBufferAttribute(A, i).applyMatrix4(M); v.y = f.y + o.y[i]; v.applyMatrix4(inv); A.setXYZ(i, v.x, v.y, v.z); }
  g.computeBoundingBox(); g.computeBoundingSphere();
  return g;
}

export interface Raised { L: Lift; cuts: { src: Source; gone: Set<number>; g: THREE.BufferGeometry }[] }

const FIXTURE = /sign|exit|emissive|lamp|light|glow|clock|art|poster|notice|cam|speaker/i;

export function* around(root: THREE.Object3D, F: Found, skip: ReadonlySet<THREE.Object3D> = new Set()): Steps<Source[]> {
  root.updateMatrixWorld(true);
  const r = { c: (F.s0 + F.s1) / 2, s: (F.s1 - F.s0) / 2 + 0.9, y0: -0.3, y1: F.y1 + 6, a0: F.a - 1.3, a1: F.a + 1.2 };
  const off = new Set(skip);
  root.traverse((o) => { if (o.userData.walkinSteps || o.userData.walkinSill) off.add(o); });
  const srcs = sourcesNear(root, F.f, r, '', off);
  return yield* gather(srcs, F.f, r);
}

export function liftFor(F: Found, srcs: readonly Source[], floor: number, roof?: number): Lift | null {
  const gone = new Map<THREE.Mesh, Set<number>>();
  for (const [S, g] of F.gone) gone.set(S.mesh, g);
  return planLift(F, floor, srcs.map((S): Sheet => { const g = gone.get(S.mesh); return { p: S.p, n: S.tri.length, glass: S.glass, skip: g && ((i) => g.has(S.tri[i])) }; }), roof);
}

export function* raiseFrame(F: Found, srcs: readonly Source[], L: Lift): Steps<Raised> {
  const gone = new Map<THREE.Mesh, { S: Source; g: Set<number> }>();
  for (const [S, g] of F.gone) gone.set(S.mesh, { S, g });
  const cuts: Raised['cuts'] = [], b = emptyBox(), n = [0, 0, 0];
  const inside = (b: Float64Array) => b[3] > L.s0 + 1e-4 && b[0] < L.s1 - 1e-4 && b[4] > L.was + 1e-4 && b[1] < L.ceil - 1e-4 && b[5] > L.a0 && b[2] < L.a1;
  for (const S of srcs) {
    const had = gone.get(S.mesh), o: Out = { cut: [], y: [] }, out = new Set<number>();
    const take: number[] = [];
    for (let i = 0; i < S.tri.length; i++) {
      if (had?.g.has(S.tri[i]) || !inside(triBox(S.p, i, b))) continue;
      normalOf(S.p, i, n);
      const len = Math.hypot(n[0], n[1], n[2]) || 1;
      if (Math.abs(n[2]) / len < 0.7 && (b[2] < L.a0 - 0.15 || b[5] > L.a1 + 0.15)) continue;
      if (b[2] < L.a0 - 0.4 || b[5] > L.a1 + 0.4) continue;
      take.push(i);
    }
    const left = had ? F.shares.filter((h: Share) => h.src.mesh === S.mesh && h.leaf < 0) : [];
    if (!take.length && !left.length) continue;
    const whole = new Map<number, number>();
    if (take.length && FIXTURE.test(S.name)) {
      const set = new Set(take);
      for (const P of partsOf(S, (i) => set.has(i))) {
        if (P.box[1] < L.top - 0.05 || P.h > 0.6 || P.w > 1.6 || P.box[0] < L.s0 - 0.3 || P.box[3] > L.s1 + 0.3) continue;
        const dy = Math.max(0, Math.min(liftY(L, P.box[1]) - P.box[1], L.ceil - 0.02 - P.box[4]));
        for (const i of P.t) whole.set(i, dy);
      }
    }
    for (const i of take) {
      out.add(S.tri[i]);
      const dy = whole.get(i);
      if (dy !== undefined) emit(polyOf(S.p, i), S.tri[i], o, (y) => y + dy); else raise(polyOf(S.p, i), S.tri[i], L, o);
    }
    for (const h of left) {
      const at = new Map(h.src.tri.map((t, i) => [t, i]));
      for (const t of h.tris) { const i = at.get(t); if (i !== undefined) raise(polyOf(h.src.p, i), t, L, o); }
      for (let k = 0; k + 2 < h.cut.length; k += 3) {
        const t = h.cut[k].t, i = at.get(t);
        if (i === undefined) continue;
        const q = i * 9, p = h.src.p;
        raise([0, 1, 2].map((c) => { const w = h.cut[k + c].w; return [...[0, 1, 2].map((ax) => p[q + ax] * w[0] + p[q + 3 + ax] * w[1] + p[q + 6 + ax] * w[2]), ...w]; }), t, L, o);
      }
    }
    if (o.cut.length) cuts.push({ src: had?.S ?? S, gone: out, g: build(had?.S ?? S, F.f, o) });
    yield;
  }
  return { L, cuts };
}

const plans = new WeakMap<Found, { floor: number; srcs: Source[]; L: Lift | null }>();
export function* lifting(root: THREE.Object3D, F: Found, floor: number, roof?: number, skip?: ReadonlySet<THREE.Object3D>): Steps<{ srcs: Source[]; L: Lift | null }> {
  let P = plans.get(F);
  if (P && Math.abs(P.floor - floor) < 0.01) return P;
  const srcs = P?.srcs ?? (yield* around(root, F, skip));
  plans.set(F, (P = { floor, srcs, L: liftFor(F, srcs, floor, roof) }));
  return P;
}
