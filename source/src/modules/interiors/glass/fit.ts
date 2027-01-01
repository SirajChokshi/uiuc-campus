import type { XZ } from '../../../core/data.ts';
import type { Item } from '../furnish.ts';
import { segDist } from '../geom.ts';
import { isBackstage, type Plan, type Wall } from '../plan.ts';

export interface Opening { x: number; z: number; nx: number; nz: number; a0: number; a1: number;   top: number;   out: number }

export interface Fitted extends Opening {
  wall: number;
  o0: number; o1: number;
  rooms: number[];
  ceiling: number;
}

export const DEEP = 16;
const BAND = 0.5;

export const alongOf = (o: Opening, x: number, z: number) => (x - o.x) * o.nz - (z - o.z) * o.nx;
export const depthOf = (o: Opening, x: number, z: number) => (o.x - x) * o.nx + (o.z - z) * o.nz;
export const pointOf = (o: Opening, a: number, d: number): XZ => [o.x + o.nz * a - o.nx * d, o.z - o.nx * a - o.nz * d];

const outside = (w: Wall) => (w.left >= 0) !== (w.right >= 0);
const UNSUITED = new Set(['reserved', 'bedroom', 'dorm', 'apartment', 'living', 'dining_room', 'locker', 'garage', 'stands', 'mailroom']);
const shut = (k: string) => UNSUITED.has(k) || isBackstage(k as Parameters<typeof isBackstage>[0]);

export function fit(plan: Plan, o: Opening): Fitted | null {
  const n = Math.max(3, Math.ceil((o.a1 - o.a0) / 0.8)), hits = new Map<number, number>(), walls: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = o.a0 + ((i + 0.5) / n) * (o.a1 - o.a0);
    for (let d = -0.6; d <= 2.4; d += 0.1) {
      const r = plan.roomAt(...pointOf(o, a, d));
      if (r < 0) continue;
      walls.push(d);
      if (!shut(plan.rooms[r].kind)) hits.set(r, (hits.get(r) ?? 0) + 1);
      break;
    }
  }
  const seen = [...hits.values()].reduce((s, v) => s + v, 0);
  if (seen < n * 0.6) return null;
  walls.sort((p, q) => p - q);
  const wall = walls[walls.length >> 1];
  const mid = pointOf(o, (o.a0 + o.a1) / 2, wall);
  const w = plan.walls.filter((q) => outside(q) && Math.abs(q.dx * o.nx + q.dz * o.nz) < 0.3).map((q) => ({ q, s: segDist(mid[0], mid[1], q.a, q.b) })).sort((p, q) => p.s.d - q.s.d)[0];
  const exact = w && w.s.d < 0.4 ? depthOf(o, w.q.a[0] + w.q.dx * w.s.t * w.q.len, w.q.a[1] + w.q.dz * w.s.t * w.q.len) : wall;
  const rooms = [...hits.keys()];
  const f: Fitted = { ...o, wall: exact, o0: o.a0 - SIDE, o1: o.a1 + SIDE, rooms, ceiling: Math.min(...rooms.map((r) => plan.rooms[r].h)) };
  const ends = plan.walls.filter((q) => faces(f, q) && rooms.includes(Math.max(q.left, q.right))).flatMap((q) => [alongOf(f, ...q.a), alongOf(f, ...q.b)]);
  if (ends.length) {
    const e0 = Math.min(...ends), e1 = Math.max(...ends);
    if (e0 > o.a0 - 1.5) f.o0 = Math.min(e0, o.a0 - 0.05);
    if (e1 < o.a1 + 1.5) f.o1 = Math.max(e1, o.a1 + 0.05);
  }
  return f;
}

export function seenRooms(plan: Plan, F: Fitted[]) {
  const front = new Set(F.flatMap((f) => f.rooms)), all = new Set(front);
  for (const r of front) for (const d of plan.rooms[r].doors) {
    const o = d.a === r ? d.b : d.a;
    if (o >= 0 && reach(F, d.at[0], d.at[1]) < DEEP) all.add(o);
  }
  return all;
}

export function reach(F: Opening[], x: number, z: number) {
  let best = Infinity;
  for (const f of F) {
    const a = alongOf(f, x, z), d = depthOf(f, x, z);
    best = Math.min(best, Math.hypot(Math.max(f.a0 - a, a - f.a1, 0), Math.max(d, 0)));
  }
  return best;
}

export function keeps(it: Item, F: Fitted[], rooms: Set<number>) {
  if (!rooms.has(it.room) || Math.max(it.w, it.h, it.d) < 0.3) return false;
  const r = reach(F, it.x, it.z);
  if (r > (Math.max(it.w, it.d) > 1.5 ? 26 : DEEP) || (r > 9 && Math.max(it.w, it.h) < 0.6)) return false;
  return !F.some((f) => {
    const a = alongOf(f, it.x, it.z), d = depthOf(f, it.x, it.z) - f.wall;
    return a > f.a0 - 0.2 && a < f.a1 + 0.2 && (d < 0.25 || (it.y > 0.4 && Math.min(it.w, it.d) < 0.45 && d < 0.75));
  });
}

const SIDE = 0.3;
const faces = (f: Fitted, w: Wall) => outside(w) && Math.abs(w.dx * f.nx + w.dz * f.nz) < 0.3 && [w.a, w.b].every((q) => { const d = depthOf(f, q[0], q[1]) - f.wall; return d > -1.5 && d < BAND; });

export function blocks(F: Fitted[], P: ArrayLike<number>, a: number, b: number, c: number): Fitted | undefined {
  for (const f of F) {
    let d0 = Infinity, d1 = -Infinity, s0 = Infinity, s1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const i of [a, b, c]) {
      const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], d = depthOf(f, x, z) - f.wall, s = alongOf(f, x, z);
      d0 = Math.min(d0, d); d1 = Math.max(d1, d); s0 = Math.min(s0, s); s1 = Math.max(s1, s); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    if (d1 > BAND || d0 < -1.5 || s1 <= f.o0 || s0 >= f.o1) continue;
    if (y1 - y0 < 0.02 && (y1 < 0.05 || y0 > f.ceiling - 0.05)) continue;
    return f;
  }
  return undefined;
}

export function beside(f: Fitted, s: number[]): number[][][] {
  const out: number[][][] = [];
  for (const [at, sign] of [[f.o0, -1], [f.o1, 1]]) {
    const poly: number[][] = [];
    for (let i = 0; i < 3; i++) {
      const j = (i + 1) % 3, di = (s[i] - at) * sign, dj = (s[j] - at) * sign, w = [0, 0, 0];
      if (di >= 0) poly.push(w.map((_, k) => +(k === i)));
      if ((di >= 0) !== (dj >= 0)) { const t = di / (di - dj); w[i] = 1 - t; w[j] = t; poly.push(w); }
    }
    if (poly.length > 2 && Math.max(...s.map((v) => (v - at) * sign)) > 0.02) out.push(poly);
  }
  return out;
}

export interface Lining { a: XZ; b: XZ; nx: number; nz: number; room: number }

export function linings(plan: Plan, F: Fitted[]): Lining[] {
  const out: Lining[] = [], back = 0.25;
  for (const w of plan.walls) {
    if (!outside(w)) continue;
    const sg = w.left >= 0 ? 1 : -1, nx = -w.dz * sg, nz = w.dx * sg, room = Math.max(w.left, w.right);
    let spans: [number, number][] = [[-0.05, w.len + 0.05]];
    for (const f of F) {
      if (!faces(f, w)) continue;
      const s = alongOf(f, ...w.a), k = alongOf(f, ...w.b) - s;
      const [c0, c1] = [(f.o0 - s) / k * w.len, (f.o1 - s) / k * w.len].sort((p, q) => p - q);
      spans = spans.flatMap(([t0, t1]): [number, number][] => [[t0, Math.min(t1, c0)], [Math.max(t0, c1), t1]]).filter(([t0, t1]) => t1 - t0 > 0.01);
    }
    const at = (t: number): XZ => [w.a[0] + w.dx * t - nx * back, w.a[1] + w.dz * t - nz * back];
    for (const [t0, t1] of spans) out.push({ a: at(t0), b: at(t1), nx, nz, room });
  }
  for (const f of F) for (const [a, sg] of [[f.o0, 1], [f.o1, -1]]) {
    const p = pointOf(f, a - sg * 0.1, f.wall);
    if (F.some((g) => g !== f && g.nx * f.nx + g.nz * f.nz > 0.95 && alongOf(g, ...p) > g.o0 && alongOf(g, ...p) < g.o1)) continue;
    const r = plan.roomAt(...pointOf(f, a + sg * 0.3, f.wall + 0.4));
    const e = plan.roomAt(...pointOf(f, a - sg * 0.1, f.wall + 0.4)) < 0 ? a - sg * back : a;
    out.push({ a: pointOf(f, e, -f.out - 0.25), b: pointOf(f, e, f.wall + 0.05), nx: f.nz * sg, nz: -f.nx * sg, room: r >= 0 ? r : f.rooms[0] });
  }
  return out;
}

export function lifter(F: Fitted[]) {
  const low = Math.min(...F.map((f) => f.ceiling)), need = Math.max(...F.map((f) => f.top)) + 0.15 - low;
  if (!(need > 0)) return (y: number) => y;
  const from = Math.min(1.9, low - 0.8);
  return (y: number) => (y <= from ? y : y + need * Math.min(1, (y - from) / (low - from)));
}

export function builtRooms(plan: Plan, F: Fitted[]) {
  const rooms = seenRooms(plan, F);
  for (const r of plan.rooms) {
    const b = r.box;
    for (const f of F) {
      const [x, z] = pointOf(f, (f.a0 + f.a1) / 2, f.wall);
      const gap = Math.hypot(Math.max(b.x0 - x, x - b.x1, 0), Math.max(b.z0 - z, z - b.z1, 0)) - (f.a1 - f.a0) / 2;
      if (gap < 12) { rooms.add(r.i); break; }
    }
  }
  return rooms;
}

export function plugs(plan: Plan, built: Set<number>): Lining[] {
  const out: Lining[] = [];
  for (const w of plan.walls) {
    if (w.left < 0 || w.right < 0 || built.has(w.left) === built.has(w.right)) continue;
    const sg = built.has(w.left) ? 1 : -1, nx = -w.dz * sg, nz = w.dx * sg;
    const at = (t: number): XZ => [w.a[0] + w.dx * t - nx * 0.06, w.a[1] + w.dz * t - nz * 0.06];
    for (const c of w.cuts) out.push({ a: at(c.t0 - 0.02), b: at(c.t1 + 0.02), nx, nz, room: sg > 0 ? w.left : w.right });
  }
  return out;
}
