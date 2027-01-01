
import type { XZ } from '../../../core/data.ts';
import { cutSpans, meet, outside, piece, union, type Piece } from '../carve.ts';
import { edgeAB, pt2, shade, type MeshBuf, type P3, type Surf } from '../mesh.ts';
import type { Detail, Wall } from '../model.ts';
import type { Balcony } from '../place.ts';
import { clip, type Edge } from '../poly.ts';
import { claddingOf } from './loggia-cladding.ts';

type Span = [number, number];
interface Room { e: Edge; b: Balcony; d: number; k: Piece; fill: Piece[] }
interface Joined { walls: { e: Edge; s0: number; s1: number }[]; slabs: XZ[][]; back: Span; d: number }

const EPS = 0.02, PIER = 0.15, SHALLOWEST = 0.7;
const planned = new WeakSet<Detail>();
const joined = new WeakMap<Balcony, Joined>();

const area = (r: XZ[]) => Math.abs(r.reduce((a, p, i) => { const q = r[(i + 1) % r.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const dim = (s: Surf, k: number): Surf => ({ c: shade(s.c, k), s: s.s });

function less(subs: XZ[][], k: Piece) {
  return subs.flatMap((s) => {
    if (!meet([piece(s)], [k])) return [s];
    const out: XZ[][] = [];
    let rest = s;
    for (const f of k.f) {
      const o = clip(rest, (p) => -f(p));
      if (o.length >= 3 && area(o) > 1e-4) out.push(o);
      rest = clip(rest, f);
      if (rest.length < 3) break;
    }
    return out;
  });
}

function wedge(A: Room, B: Room): Piece | undefined {
  if (A.e.nx * B.e.nx + A.e.nz * B.e.nz < 0.8) return undefined;
  for (const [P, Q] of [[A, B], [B, A]]) {
    const front = P.k.pts[1], p = P.k.pts[2], q = Q.k.pts[3];
    if (gap(front, Q.k.pts[0]) > EPS || gap(p, q) < 0.005) continue;
    const mid: XZ = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    if ((mid[0] - p[0]) * P.e.tx + (mid[1] - p[1]) * P.e.tz > 0) return piece([front, p, q]);
  }
  return undefined;
}

const foot = (R: Pick<Room, 'e' | 'b'>, d: number, pad = 0) => piece([pt2(R.e, R.b.s0 - pad), pt2(R.e, R.b.s1 + pad), pt2(R.e, R.b.s1 + pad, -d - pad), pt2(R.e, R.b.s0 - pad, -d - pad)]);
const level = (A: Room, B: Room) => Math.abs(A.b.y - B.b.y) < EPS && Math.abs(A.b.h - B.b.h) < EPS;
const facing = (A: Room, B: Room) => A.e.nx * B.e.nx + A.e.nz * B.e.nz;
function shared(a: Piece, b: Piece) {
  if (!meet([a], [b])) return 0;
  let r = a.pts;
  for (const f of b.f) r = clip(r, f);
  return area(r);
}

function joins(A: Room, B: Room) {
  if (!level(A, B)) return false;
  if (facing(A, B) > 0.8 && (gap(A.k.pts[1], B.k.pts[0]) < EPS || gap(B.k.pts[1], A.k.pts[0]) < EPS)) return true;
  return shared(A.k, B.k) > 0.005;
}

function part(rooms: Room[]) {
  const stacks = new Map<string, Room[]>();
  for (const R of rooms) {
    const key = `${R.e.a[0]},${R.e.a[1]},${R.b.s0},${R.b.s1}`, l = stacks.get(key);
    if (l) l.push(R); else stacks.set(key, [R]);
  }
  const all = [...stacks.values()];
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    const A = all[i], B = all[j];
    if (Math.abs(facing(A[0], B[0])) > 0.8 || !A.some((a) => B.some((b) => level(a, b) && shared(a.k, b.k) > 0.005))) continue;
    for (let f = 0.95; f > SHALLOWEST - 0.01; f -= 0.05) {
      const da = Math.min(A[0].d, A[0].b.depth * f), db = Math.min(B[0].d, B[0].b.depth * f);
      if (shared(foot(A[0], da, PIER), foot(B[0], db)) > 0) continue;
      for (const R of A) { R.d = da; R.k = foot(R, da); }
      for (const R of B) { R.d = db; R.k = foot(R, db); }
      break;
    }
  }
}

function standing(e: Edge, before: Piece[], after: Piece[]): Span[] {
  const moved = (o: number): Edge => ({ ...e, a: [e.a[0] + e.nx * o, e.a[1] + e.nz * o], b: [e.b[0] + e.nx * o, e.b[1] + e.nz * o] });
  return outside(0, e.len, union([...cutSpans(moved(-EPS), [...before, ...after]), ...cutSpans(moved(EPS), before)])).filter(([a, b]) => b - a > 0.01);
}

function plan(group: Room[]) {
  group.forEach((R, i) => {
    const own = (r: Room) => [r.k, ...r.fill], before = group.slice(0, i).flatMap(own), after = group.slice(i + 1).flatMap(own);
    const [A, B, C, D] = R.k.pts, walls: Joined['walls'] = [];
    const lay = (p: XZ, q: XZ, pre: Piece[], post: Piece[]) => {
      const e = edgeAB(p, q), spans = standing(e, pre, post);
      for (const [s0, s1] of spans) walls.push({ e, s0, s1 });
      return spans;
    };
    const back = lay(D, C, [...before, ...R.fill], after);
    lay(A, D, [...before, ...R.fill], after);
    lay(C, B, [...before, ...R.fill], after);
    for (const f of R.fill) lay(f.pts[1], f.pts[2], [...before, R.k], after);
    let slabs: XZ[][] = own(R).map((k) => k.pts);
    for (const k of before) slabs = less(slabs, k);
    const J = { walls, slabs, back: back.sort((p, q) => q[1] - q[0] - (p[1] - p[0]))[0] ?? [0, 0], d: R.d };
    joined.set(R.b, J);
  });
}

export function joinLoggias(d: Detail) {
  if (planned.has(d)) return;
  planned.add(d);
  const rooms: Room[] = [];
  for (const w of d.walls) if (!w.arc) for (const b of w.fit?.balconies ?? []) {
    if (b.kind !== 'loggia' || b.arch || b.access) continue;
    rooms.push({ e: w.e, b, d: b.depth, k: foot({ e: w.e, b }, b.depth), fill: [] });
  }
  if (rooms.length < 2) return;
  part(rooms);
  const seen = new Set<Room>();
  for (const first of rooms) {
    if (seen.has(first)) continue;
    seen.add(first);
    const group = [first];
    for (let i = 0; i < group.length; i++) for (const o of rooms) {
      if (o === group[i] || !joins(group[i], o)) continue;
      const f = wedge(group[i], o);
      if (f && !seen.has(o)) group[i].fill.push(f);
      if (!seen.has(o)) { seen.add(o); group.push(o); }
    }
    if (group.length > 1 || first.d < first.b.depth) plan(group);
  }
}

export function drawJoined(m: MeshBuf, w: Wall, b: Balcony, c: number, dw: number): [number, number, number] | undefined {
  const J = joined.get(b);
  if (!J) return undefined;
  const { y, h } = b, level = (r: XZ[], at: number) => r.map(([x, z]): P3 => [x, at, z]);
  m.paint(dim(claddingOf(w, b), 0.72));
  for (const { e, s0, s1 } of J.walls) m.wall(e, s0, s1, y, y + h, s0, 0);
  m.paint(dim(b.surf, 0.9));
  for (const r of J.slabs) m.faceTo(level(r, y), 0, 1, 0);
  m.paint(dim(b.surf, 0.7));
  for (const r of J.slabs) m.faceTo(level(r, y + h), 0, -1, 0);
  const a = b.s0 + J.back[0], z = b.s0 + J.back[1];
  if (c - dw >= a && c + dw <= z) return [c, dw, J.d];
  const half = Math.min(dw, (z - a) / 2 - 0.2);
  return [Math.min(z - 0.2 - half, Math.max(a + 0.2 + half, c)), half, J.d];
}
