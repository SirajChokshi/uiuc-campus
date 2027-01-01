
import type { XZ } from '../../../core/data.ts';
import { roomyPlan } from '../drive-garages/layout.ts';
import { at, SURF, type MeshBuf, type P3, type Surf } from '../mesh.ts';
import type { Hollow } from '../place.ts';
import type { DriveHall } from './garage-halls.ts';

interface Spot { o: number; s: number; fo: number; fs: number }
interface Way { at: XZ; dir: XZ; w: number; head: number }
export interface HallFit {
  lanes: number[][];
  stalls: Spot[]; posts: XZ[]; lamps: XZ[]; ways: Way[];
  turn: boolean;
  court?: number[];
}
export interface HallMark { h: DriveHall; fit?: HallFit }

const SW = 2.75, SL = 5.2, AISLE = 6.8, LIFT = 0.06;
export const STALL = { w: SW, l: SL, post: 0.27 };
const hallAt = (h: Pick<DriveHall, 'at' | 'dir'>, o: number, s: number): XZ => [h.at[0] + h.dir[0] * o - h.dir[1] * s, h.at[1] + h.dir[1] * o + h.dir[0] * s];
const hallLocal = (h: Pick<DriveHall, 'at' | 'dir'>, [x, z]: XZ): XZ => { const a = x - h.at[0], c = z - h.at[1]; return [a * h.dir[0] + c * h.dir[1], c * h.dir[0] - a * h.dir[1]]; };

export function furnishHall(h: DriveHall, bays: Way[], roomy = false): HallFit {
  if (roomy) return { ...roomyPlan(h, bays[0].w, STALL, AISLE), ways: bays };
  const D = h.o1 - h.o0, W = h.s1 - h.s0, ways = bays.map((b) => ({ x: b.at[0], z: b.at[1], fx: -b.dir[0], fz: -b.dir[1], w: b.w }));
  const turn = W > D * 1.5 && W > 30;
  const P = (u: number, v: number): XZ => (turn ? [v, u] : [u, v]);
  const [u0, u1, v0, v1] = turn ? [h.s0, h.s1, h.o0, h.o1] : [h.o0, h.o1, h.s0, h.s1];
  const lanes: number[][] = [], lamps: XZ[] = [], lane = (a: number, b: number, c: number, d: number) => lanes.push(turn ? [c, d, a, b] : [a, b, c, d]);
  const ends = ways.map((m) => ({ uv: P(...hallLocal(h, [m.x, m.z])), inline: (Math.abs(m.fx * h.dir[0] + m.fz * h.dir[1]) > 0.7) !== turn, hw: Math.max(3.3, m.w / 2 + 0.2) }));

  const MOD = AISLE + 2 * SL, NEEDS = SL - 0.4, mids: number[] = [], cuts: number[] = [];
  const entry = ends.find((e) => e.inline)?.uv[1] ?? (v0 + v1) / 2;
  const even = (a: number, b: number) => { const k = Math.max(1, Math.floor((b - a + 1.2) / MOD)); return Array.from({ length: k + 1 }, (_, i) => a + ((b - a) * i) / k); };
  const centre = (c: number[]) => c.slice(1).map((b, i) => (c[i] + b) / 2);
  const score = (c: number[], m: number[]) => m.reduce((t, v, i) => t + (v - AISLE / 2 - c[i] >= NEEDS ? 10 : 0) + (c[i + 1] - v - AISLE / 2 >= NEEDS ? 10 : 0), 0) - Math.max(0, Math.min(...m.map((v) => Math.abs(v - entry))) - 1) * 1.2;
  let best = -Infinity;
  const offer = (c: number[], m: number[]) => { const q = score(c, m); if (q > best) { best = q; cuts.splice(0, cuts.length, ...c); mids.splice(0, mids.length, ...m); } };
  const plain = even(v0, v1);
  offer(plain, centre(plain));
  for (const drop of [false, true]) {
    const half = AISLE / 2 + SL + 0.2, more = (room: number) => !drop && room >= MOD - 0.8;
    if (Math.min(entry - v0, v1 - entry) < AISLE / 2 - 0.6) continue;
    const side = Math.min(v1 - AISLE / 2, Math.max(v0 + AISLE / 2, entry)), l2 = side - half, h2 = side + half;
    const before = more(l2 - v0) ? even(v0, l2) : [v0], after = more(v1 - h2) ? even(h2, v1) : [v1];
    offer([...before, ...after], [...centre(before), side, ...centre(after)]);
  }
  const n = mids.length, rows: { v: number; dir: number; spine: number | null }[] = [];
  mids.forEach((mid, i) => {
    const a = cuts[i], b = cuts[i + 1], lo = mid - AISLE / 2, hi = mid + AISLE / 2;
    lane(u0, u1, lo, hi);
    if (lo - a >= NEEDS) { const len = Math.min(SL, lo - a); rows.push({ v: lo - len / 2, dir: -1, spine: i === 0 && lo - len - a > 2.5 ? lo - len - 0.4 : null }); }
    if (b - hi >= NEEDS) { const len = Math.min(SL, b - hi); rows.push({ v: hi + len / 2, dir: 1, spine: i < n - 1 ? b : b - hi - len > 2.5 ? hi + len + 0.4 : null }); }
  });
  const cross: number[] = n > 1 ? (u1 - u0 > 80 ? [u0 + 3.5, (u0 + u1) / 2, u1 - 3.5] : [u0 + 3.5, u1 - 3.5]) : [];
  for (const { uv: [u, v], inline, hw } of ends) {
    if (inline) {
      const near = mids.reduce((p, q) => (Math.abs(q - v) < Math.abs(p - v) ? q : p)), far = u > (u0 + u1) / 2;
      if (Math.abs(near - v) > 1.2) lane(far ? u1 - 8 : u0, far ? u1 : u0 + 8, Math.min(v, near) - hw, Math.max(v, near) + hw);
    } else {
      const c = Math.min(u1 - 3.5, Math.max(u0 + 3.5, u)), twin = cross.findIndex((q) => Math.abs(q - c) < 9), edge = v > (v0 + v1) / 2 ? v1 : v0;
      if (twin >= 0) cross[twin] = c; else if (n > 1) cross.push(c);
      if (n === 1) { const a = Math.min(mids[0], edge), b = Math.max(mids[0], edge); lane(c - 3.5, c + 3.5, a, b); if (b - a > 6) lamps.push(P(c, (a + b) / 2)); }
    }
  }
  for (const u of cross) lane(u - 3.5, u + 3.5, v0, v1);
  const free = (u: number, v: number, du: number, dv: number) => {
    const [o, s] = P(u, v), [po, ps] = P(du, dv);
    return !lanes.some((l) => o + po > l[0] && o - po < l[1] && s + ps > l[2] && s - ps < l[3]);
  };

  const stalls: Spot[] = [], posts: XZ[] = [];
  const count = Math.max(0, Math.floor((u1 - u0 - 0.4) / SW)), start = (u0 + u1) / 2 - (count * SW) / 2;
  for (const r of rows) for (let i = 0; i < count; i++) {
    const u = start + (i + 0.5) * SW, [o, s] = P(u, r.v), [fo, fs] = P(0, r.dir);
    if (!free(u, r.v, SW / 2 - 0.4, 2.1)) continue;
    stalls.push({ o, s, fo, fs });
  }
  for (const r of rows) if (r.spine !== null) for (let i = 3; i < count - 1; i += 3) {
    const u = start + i * SW;
    if (free(u, r.spine, 1, 0.6)) posts.push(P(u, r.spine));
  }
  for (const v of mids) for (let u = u0 + 3; u < u1 - 1.5; u += 6.5) lamps.push(P(u, v));
  for (const r of rows) if (r.spine !== null) for (let u = u0 + 6; u < u1 - 3; u += 13) lamps.push(P(u, r.spine));
  for (const u of cross) for (let v = v0 + 4; v < v1 - 2; v += 8) if (mids.every((q) => Math.abs(q - v) > 5)) lamps.push(P(u, v));

  return { lanes, stalls, posts, lamps, ways: bays, turn };
}

const surf = (c: number, s: number = SURF.plain): Surf => ({ c, s });
const PAVE = surf(0x6f6e6a, SURF.concrete), LOW = surf(0x66645f, SURF.concrete), BAND = surf(0x2f4f7a), HIGH = surf(0xa9a69f, SURF.concrete);
const CEIL = surf(0x96938d, SURF.concrete), BEAM = surf(0x807d77, SURF.concrete), LINE = surf(0xdcdad2), YELLOW = surf(0xc79a22), DARK = surf(0x2a2a2a), GLOW = surf(0xf4f1e6, SURF.lamp);

export function drawHall(b: MeshBuf, k: Hollow, foot: number, solid: boolean, lod: number) {
  const { h, fit } = k.hall!, g = k.ground, [ux, uz] = h.dir;
  const A = (o: number, s: number) => hallAt(h, o, s);
  const V = (p: XZ, y: number): P3 => [p[0], y, p[1]];
  const flat = (q: XZ[], y: number, up: number) => b.faceTo(q.map((p) => V(p, y)), 0, up, 0);
  const box = (o: number, s: number, lo: number, ls: number, y0: number, y1: number, open = 3) => { const [x, z] = A(o, s); b.box(x, y0, z, lo, y1 - y0, ls, ux, uz, open); };
  if (solid) {
    for (const l of k.sides) b.wall(l.e, l.s0, l.s1, foot, h.top, 0, 0);
    for (const r of k.roof) flat(r, h.top, -1);
    for (const [o, s] of fit?.posts ?? []) box(o, s, 0.54, 0.54, foot, h.top);
    return;
  }
  if (lod > 1) {
    b.paint(LOW);
    for (const l of k.sides) b.wall(l.e, l.s0, l.s1, foot, h.top, l.s0, 0);
    for (const r of k.roof) flat(r, h.top, -1);
    for (const r of k.roof) b.faceTo(r.map((p) => V(p, g(p[0], p[1]) + LIFT)), 0, 1, 0);
    if (fit?.court) for (const w of fit.ways) if (h.top - w.head >= 0.03) {
      const t = h.o0 - hallLocal(h, w.at)[0], [x, z] = hallAt(w, t / 2, 0);
      b.box(x, w.head, z, t, h.top - w.head, w.w, w.dir[0], w.dir[1], 2);
    }
    return;
  }
  for (const l of k.sides) {
    const n = Math.max(1, Math.ceil((l.s1 - l.s0) / 6));
    for (let i = 0; i < n; i++) {
      const s0 = l.s0 + ((l.s1 - l.s0) * i) / n, s1 = l.s0 + ((l.s1 - l.s0) * (i + 1)) / n, p = at(l.e, s0, 0), q = at(l.e, s1, 0);
      const a = Math.min(h.top - 1.4, g(p[0], p[2])), c = Math.min(h.top - 1.4, g(q[0], q[2]));
      b.paint(LOW).wall(l.e, s0, s1, foot, a + 1, s0, 0, 0, c + 1);
      b.paint(BAND).wall(l.e, s0, s1, a + 1, a + 1.18, s0, 0, 0, c + 1.18, c + 1);
      b.paint(HIGH).wall(l.e, s0, s1, a + 1.18, h.top, s0, 0, 0, h.top, c + 1.18);
    }
  }
  b.paint(CEIL);
  for (const r of k.roof) flat(r, h.top, -1);
  const pave = (p: XZ, q: XZ, r: XZ, depth: number) => {
    const d = (m: XZ, n: XZ) => (m[0] - n[0]) ** 2 + (m[1] - n[1]) ** 2, ab = d(p, q), bc = d(q, r), ca = d(r, p);
    if (depth < 10 && Math.max(ab, bc, ca) > 25) {
      if (bc >= ab && bc >= ca) [p, q, r] = [q, r, p]; else if (ca >= ab && ca >= bc) [p, q, r] = [r, p, q];
      const mid: XZ = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      pave(p, mid, r, depth + 1); pave(mid, q, r, depth + 1);
      return;
    }
    b.faceTo([p, q, r].map((m) => V(m, g(m[0], m[1]) + LIFT)), 0, 1, 0);
  };
  b.paint(PAVE);
  for (const r of k.roof) for (let i = 1; i < r.length - 1; i++) pave(r[0], r[i], r[i + 1], 0);
  if (!fit) return;

  b.paint(BEAM);
  for (const w of fit.ways) {
    if (h.top - w.head < 0.03) continue;
    const [o, s] = hallLocal(h, w.at), fo = w.dir[0] * ux + w.dir[1] * uz, fs = w.dir[1] * ux - w.dir[0] * uz, along = Math.abs(fo) > 0.7;
    const t = Math.max(0.3, along ? ((fo > 0 ? h.o0 : h.o1) - o) / fo : ((fs > 0 ? h.s0 : h.s1) - s) / fs) + 0.05;
    const [x, z] = hallAt(w, t / 2, 0);
    b.box(x, w.head, z, t, h.top - w.head, w.w, w.dir[0], w.dir[1], 2);
  }
  const [u0, u1, v0, v1] = fit.turn ? [h.s0, h.s1, h.o0, h.o1] : [h.o0, h.o1, h.s0, h.s1];
  const ax = (u: number, v: number): [number, number] => (fit.turn ? [v, u] : [u, v]);
  for (let u = u0 + 5; u < u1 - 3; u += 8.25) box(...ax(u, (v0 + v1) / 2), ...ax(0.36, v1 - v0), h.top - 0.3, h.top, 2);
  for (const [o, s] of fit.posts) {
    const y = g(...A(o, s));
    b.paint(LOW); box(o, s, 0.54, 0.54, y - 0.3, y + 0.5);
    b.paint(YELLOW); box(o, s, 0.54, 0.54, y + 0.5, y + 1.2);
    b.paint(DARK); box(o, s, 0.54, 0.54, y + 1.2, y + 1.3);
    b.paint(HIGH); box(o, s, 0.54, 0.54, y + 1.3, h.top);
  }
  b.paint(GLOW);
  for (const [o, s] of fit.lamps) box(o, s, ...ax(1.4, 0.28), h.top - 0.36, h.top - 0.28, 2);
  if (lod > 0) return;
  b.paint(LINE);
  const drawn = new Set<string>();
  for (const t of fit.stalls) for (const side of [-1, 1]) {
    const co = t.o - t.fs * side * SW / 2, cs = t.s + t.fo * side * SW / 2, key = `${co.toFixed(1)},${cs.toFixed(1)}`;
    if (drawn.has(key)) continue;
    drawn.add(key);
    const P = (f: number, w: number) => { const p = A(co + t.fo * f - t.fs * w, cs + t.fs * f + t.fo * w); return V(p, g(p[0], p[1]) + LIFT + 0.04); };
    for (let i = 0; i < 2; i++) { const f0 = -SL / 2 + (i * SL) / 2, f1 = f0 + SL / 2; b.faceTo([P(f0, -0.06), P(f1, -0.06), P(f1, 0.06), P(f0, 0.06)], 0, 1, 0); }
  }
}
