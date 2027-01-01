import type { Polygon, XZ } from '../../core/data.ts';
import { inPolygon, wrapAngle, yawForward } from '../../core/geo.ts';
import type { P3 } from './meta.ts';
import { obstacles, type Nav, type Plan } from './plan.ts';

export interface Block { x: number; z: number; hw: number; hd: number; yaw?: number }
export interface Arrival { x: number; z: number; yaw: number }

const LOW = 1.3, HIGH = 1.95, SHOULDER = 0.5, RADIUS = 0.18, ROOM = 2.3;
const REACH = 3.5;
export const blocksCamera = (lo: number, hi: number) => lo < HIGH && hi > LOW;

const turned = (blocks: Block[]) => blocks.map((b) => ({ ...b, c: Math.cos(b.yaw ?? 0), s: Math.sin(b.yaw ?? 0) }));
export const clearance = (blocks: Block[], x: number, z: number, dx: number, dz: number, max: number, pad = RADIUS) => ray(turned(blocks), x, z, dx, dz, max, pad);

function ray(blocks: (Block & { c: number; s: number })[], x: number, z: number, dx: number, dz: number, max: number, pad = RADIUS) {
  for (const b of blocks) {
    const ox = x - b.x, oz = z - b.z;
    const px = ox * b.c - oz * b.s, pz = ox * b.s + oz * b.c, vx = dx * b.c - dz * b.s, vz = dx * b.s + dz * b.c;
    let t0 = 0, t1 = max;
    for (let i = 0; i < 2 && t0 < t1; i++) {
      const p = i ? pz : px, v = i ? vz : vx, h = (i ? b.hd : b.hw) + pad;
      if (Math.abs(v) < 1e-9) { if (Math.abs(p) > h) t1 = -1; continue; }
      const a = (-h - p) / v, c = (h - p) / v;
      t0 = Math.max(t0, Math.min(a, c)); t1 = Math.min(t1, Math.max(a, c));
    }
    if (t0 < t1) max = t0;
  }
  return max;
}

export function arrival(nav: Nav, from: Arrival, blocks: Block[], inRoom: (x: number, z: number) => boolean): Arrival & { room: number } {
  if (!nav.ok) return { ...from, room: 0 };
  const all = turned(blocks.filter((b) => Math.hypot(b.x - from.x, b.z - from.z) < 10 + Math.hypot(b.hw, b.hd)));
  let near = all;
  const clear = (x: number, z: number, dx: number, dz: number, max: number) => {
    const d = ray(near, x, z, dx, dz, max);
    for (let t = 0.1; t <= d; t += 0.1) if (!inRoom(x + dx * t, z + dz * t)) return Math.max(0, t - 0.15);
    return d;
  };
  const measure = (x: number, z: number, yaw: number) => {
    const [fx, fz] = yawForward(yaw), right = Math.min(SHOULDER, ray(near, x, z, -fz, fx, SHOULDER));
    const back = Math.min(clear(x, z, -fx, -fz, ROOM), clear(x - fz * right, z + fx * right, -fx, -fz, ROOM));
    const ahead = (a: number) => { const [gx, gz] = yawForward(yaw + a); return clear(x, z, gx, gz, 4); };
    return { back, front: ahead(0), view: (ahead(0.4) + ahead(-0.4)) / 2 };
  };
  const first = measure(from.x, from.z, from.yaw);
  if (first.back >= 2 && first.front >= 1.5) return { ...from, room: first.back };

  let best = { ...from, room: first.back }, top = -Infinity;
  const step = Math.max(1, Math.round(0.3 / nav.cell));
  const consider = (x: number, z: number) => {
    const moved = Math.hypot(x - from.x, z - from.z);
    if (moved > REACH || !inRoom(x, z)) return;
    near = all.filter((b) => Math.hypot(b.x - x, b.z - z) < 5 + Math.hypot(b.hw, b.hd));
    for (const turn of [0, 0.3, -0.3, 0.6, -0.6, 1, -1, 1.57, -1.57, 2.2, -2.2, Math.PI]) {
      const yaw = from.yaw + turn, [fx, fz] = yawForward(yaw), most = clear(x, z, -fx, -fz, ROOM);
      if (3 * most + (most >= 1.8 ? 6 : 0) + 3.8 - 0.5 * moved - 0.8 * Math.abs(turn) < top) continue;
      const m = measure(x, z, yaw);
      const score = 3 * m.back + (m.back >= 1.8 ? 6 : 0) + 0.6 * Math.min(m.front, 3) + 0.5 * m.view - 0.5 * moved - 0.8 * Math.abs(turn);
      if (score > top) { top = score; best = { x, z, yaw, room: m.back }; }
    }
  };
  consider(from.x, from.z);
  for (let k = 0; k < nav.seen.length; k++) if (nav.seen[k] && (k % nav.nx) % step === 0 && Math.floor(k / nav.nx) % step === 0) consider(...nav.at(k));
  return best;
}

export const FRAMED = new Set(['home_healey']);

type Pose = Arrival & { room: number };
interface Eye { x: number; z: number; fx: number; fz: number }

const loose = (kind: string) => kind === 'furniture' || kind === 'prop';
const SIGHT = 10, CELL = 0.1, SPAN = REACH + SIGHT, N = Math.round((2 * SPAN) / CELL);
const SIDE = 1.2, DEEP = 0.6;
const OPENING = 2;
const WIDE = 1.1, FAN = 15;
const MARGIN = 1.5;

export interface Surroundings {
  boxes: { c: P3; s: P3; yaw: number; kind: string }[];
  rooms: { level: number; home: boolean; poly: Polygon }[];
}

export function framedArrival(nav: Nav, from: Arrival, y: number, x0: number, z0: number, room: Surroundings['rooms'][number], { boxes, rooms }: Surroundings): Pose {
  const pick = (keep: (lo: number, hi: number) => boolean, only?: (kind: string) => boolean): Block[] => boxes
    .filter(({ c, s, kind }) => keep(c[1] - s[1] / 2 - y, c[1] + s[1] / 2 - y) && (!only || only(kind)) && (!only || Math.hypot(c[0] - x0 - from.x, c[2] - z0 - from.z) < 1.4 * SPAN + Math.hypot(s[0], s[2]) / 2))
    .map(({ c, s, yaw }) => ({ x: c[0] - x0, z: c[2] - z0, hw: s[0] / 2, hd: s[2] / 2, yaw }));
  const tall = pick(blocksCamera), inRoom = (x: number, z: number) => inPolygon(room.poly, x + x0, z + z0);
  const first = arrival(nav, from, tall, inRoom);
  if (!nav.ok) return first;

  const others = rooms.filter((r) => r !== room && r.home && r.level === room.level);
  const space = new Space(from, inRoom, (x, z) => others.findIndex((r) => inPolygon(r.poly, x + x0, z + z0)) + 1,
    pick(blocksCamera, (k) => !loose(k)), pick(blocksCamera, loose), pick((lo, hi) => lo < LOW && hi > 0.4, () => true));
  const here = turned(tall.filter((b) => Math.hypot(b.x - from.x, b.z - from.z) < REACH + ROOM + 1 + Math.hypot(b.hw, b.hd)));
  const eyeAt = (x: number, z: number, yaw: number, back: number, right = SHOULDER): Eye => {
    const [fx, fz] = yawForward(yaw);
    return { x: x - fz * right - fx * back, z: z + fx * right - fz * back, fx, fz };
  };
  const [bx, bz] = yawForward(first.yaw), was = eyeAt(first.x, first.z, first.yaw, first.room, ray(here, first.x, first.z, -bz, bx, SHOULDER));
  if (space.framed(was)) return first;

  const cost = (x: number, z: number, yaw: number) => 0.25 * Math.hypot(x - from.x, z - from.z) + 0.5 * Math.abs(wrapAngle(yaw - from.yaw));
  let best = first, top = space.score(was, -Infinity) - cost(first.x, first.z, first.yaw) + MARGIN;
  const yaws = headings(from.yaw, room.poly[0]);
  const step = Math.max(1, Math.round(0.3 / nav.cell));
  for (let k = 0; k < nav.seen.length; k++) {
    if (!nav.seen[k] || (k % nav.nx) % step || Math.floor(k / nav.nx) % step) continue;
    const [x, z] = nav.at(k);
    if (Math.hypot(x - from.x, z - from.z) > REACH || !inRoom(x, z)) continue;
    let near: typeof here | undefined;
    for (const yaw of yaws) {
      const e = eyeAt(x, z, yaw, ROOM), c = cost(x, z, yaw), s = space.score(e, top + c) - c;
      if (s <= top || space.look(x, z, e.fx, e.fz, 2) < 1.5) continue;
      near ??= here.filter((b) => Math.hypot(b.x - x, b.z - z) < ROOM + 1 + Math.hypot(b.hw, b.hd));
      if (ray(near, x, z, -e.fz, e.fx, SHOULDER) < SHOULDER) continue;
      const back = Math.min(ray(near, x, z, -e.fx, -e.fz, ROOM), ray(near, x - e.fz * SHOULDER, z + e.fx * SHOULDER, -e.fx, -e.fz, ROOM));
      if (back < 2.1) continue;
      if (space.look(x, z, -e.fx, -e.fz, 2.3, true) < 2.2 || space.look(x - e.fz * SHOULDER, z + e.fx * SHOULDER, -e.fx, -e.fz, 2.3, true) < 2.2) continue;
      top = s; best = { x, z, yaw, room: back };
    }
  }
  return best;
}

function headings(yaw: number, ring: XZ[]) {
  let axis = 0, len = 0;
  ring.forEach(([ax, az], i) => {
    const [bx, bz] = ring[(i + 1) % ring.length], l = Math.hypot(bx - ax, bz - az);
    if (l > len) { len = l; axis = Math.atan2(ax - bx, az - bz); }
  });
  const q = Math.PI / 2, off = axis - yaw - q * Math.round((axis - yaw) / q), out: number[] = [];
  for (let i = 0; i < 4; i++) for (const d of [0, 0.2, -0.2, 0.45, -0.45]) out.push(wrapAngle(yaw + off + i * q + d));
  if (Math.abs(off) > 0.08) out.push(yaw);
  return out;
}

const UNKNOWN = 0, HERE = 1, OUTSIDE = 2, JOINED = 3, SHUT = 4;

class Space {
  private x0: number; private z0: number;
  private at = new Uint8Array(N * N);
  private solid = new Uint8Array(N * N);
  private low = new Uint8Array(N * N);
  private beside: (x: number, z: number) => number;
  private joined = new Set<number>();
  private area: number; private long: number; private side: number;

  constructor(from: Arrival, inRoom: (x: number, z: number) => boolean, beside: (x: number, z: number) => number, walls: Block[], tall: Block[], low: Block[]) {
    this.x0 = from.x - SPAN; this.z0 = from.z - SPAN; this.beside = beside;
    const at = this.at;
    for (const b of walls) this.fill(at, b, SHUT, CELL / 2);
    for (const b of tall) this.fill(this.solid, b, 1, CELL / 2);
    for (const b of low) this.fill(this.low, b, 1, 0);

    const s = this.cell(from.x, from.z), q = [s], edge = new Map<number, number>(), who = new Map<number, number>();
    let i0 = N, i1 = 0, j0 = N, j1 = 0, n = 0;
    at[s] = HERE;
    while (q.length) {
      const k = q.pop()!, i = k % N, j = (k / N) | 0;
      n++;
      if (i < i0) i0 = i; if (i > i1) i1 = i; if (j < j0) j0 = j; if (j > j1) j1 = j;
      for (let d = 0; d < 4; d++) {
        const m = k + (d === 0 ? 1 : d === 1 ? -1 : d === 2 ? N : -N);
        if (at[m] !== UNKNOWN && at[m] !== OUTSIDE) continue;
        const u = this.u(m), v = this.v(m);
        if (at[m] === UNKNOWN) {
          const a = m % N, b = (m / N) | 0;
          if (!a || !b || a === N - 1 || b === N - 1) { at[m] = SHUT; continue; }
          if (inRoom(u, v)) { at[m] = HERE; q.push(m); continue; }
          at[m] = OUTSIDE; who.set(m, beside(u, v));
        }
        const id = who.get(m)!;
        if (id) edge.set(id, (edge.get(id) ?? 0) + CELL);
      }
    }
    for (const [id, l] of edge) if (l >= OPENING) this.joined.add(id);
    this.area = n * CELL * CELL;
    this.long = Math.min(SIGHT, (Math.max(i1 - i0, j1 - j0) + 1) * CELL);
    this.side = Math.min(SIDE, (0.3 * this.area) / this.long);
  }
  private u(k: number) { return this.x0 + ((k % N) + 0.5) * CELL; }
  private v(k: number) { return this.z0 + (((k / N) | 0) + 0.5) * CELL; }
  private cell(x: number, z: number) {
    const i = Math.floor((x - this.x0) / CELL), j = Math.floor((z - this.z0) / CELL);
    return i < 0 || j < 0 || i >= N || j >= N ? -1 : j * N + i;
  }
  private fill(g: Uint8Array, b: Block, val: number, grow: number) {
    const c = Math.cos(b.yaw ?? 0), s = Math.sin(b.yaw ?? 0), hw = b.hw + grow, hd = b.hd + grow;
    const rx = Math.abs(hw * c) + Math.abs(hd * s), rz = Math.abs(hw * s) + Math.abs(hd * c);
    const i0 = Math.max(0, Math.floor((b.x - rx - this.x0) / CELL)), i1 = Math.min(N - 1, Math.floor((b.x + rx - this.x0) / CELL));
    const j0 = Math.max(0, Math.floor((b.z - rz - this.z0) / CELL)), j1 = Math.min(N - 1, Math.floor((b.z + rz - this.z0) / CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const ox = this.x0 + (i + 0.5) * CELL - b.x, oz = this.z0 + (j + 0.5) * CELL - b.z;
      if (Math.abs(ox * c - oz * s) <= hw && Math.abs(ox * s + oz * c) <= hd) g[j * N + i] = val;
    }
  }
  private open(k: number) {
    if (k < 0) return false;
    const a = this.at[k];
    if (a === HERE || a === JOINED) return true;
    if (a === SHUT) return false;
    this.at[k] = this.joined.size && this.joined.has(this.beside(this.u(k), this.v(k))) ? JOINED : SHUT;
    return this.at[k] === JOINED;
  }
  look(x: number, z: number, dx: number, dz: number, max: number, own = false) {
    for (let t = CELL; t < max; t += CELL) {
      const k = this.cell(x + dx * t, z + dz * t);
      if (own ? k < 0 || this.at[k] !== HERE : !this.open(k) || this.solid[k]) return t;
    }
    return max;
  }
  private reach(x: number, z: number, dx: number, dz: number, max: number) {
    for (let t = CELL; t < max; t += CELL) if (!this.open(this.cell(x + dx * t, z + dz * t))) return t;
    return max;
  }
  private gap({ x, z, fx, fz }: Eye) {
    const max = 2 * this.side + CELL;
    let g = max;
    for (let s = -1; s <= 1; s += 2) {
      const dx = -fz * s, dz = fx * s, a = this.reach(x, z, dx, dz, max), b = this.reach(x + fx / 2, z + fz / 2, dx, dz, max), c = this.reach(x + fx, z + fz, dx, dz, max);
      g = Math.min(g, Math.max(Math.min(a, b), Math.min(Math.max(a, b), c)));
    }
    return g;
  }
  framed(e: Eye) { return this.gap(e) >= this.side && this.reach(e.x, e.z, e.fx, e.fz, SIGHT) >= DEEP * this.long; }

  score(e: Eye, floor: number) {
    const gap = this.gap(e), depth = this.reach(e.x, e.z, e.fx, e.fz, SIGHT), L = this.long;
    const base = 4 * Math.min(1, gap / (1.3 * this.side)) + 1.5 * Math.min(1, gap / (1.9 * this.side)) + 5 * Math.min(1, depth / (0.85 * L));
    if (base + 4 <= floor) return -Infinity;
    const short = 0.75 * Math.max(2, Math.min(depth, L));
    let seen = 0, left = 0, right = 0, clutter = 0;
    for (let i = 0; i < FAN; i++) {
      const o = (((i + 0.5) / FAN) * 2 - 1) * WIDE, h = Math.hypot(1, o), dx = (e.fx - e.fz * o) / h, dz = (e.fz + e.fx * o) / h;
      let d = SIGHT, wall = SIGHT;
      for (let t = CELL; t < SIGHT; t += CELL) {
        const k = this.cell(e.x + dx * t, e.z + dz * t);
        if (!this.open(k)) { wall = t; break; }
        if (d === SIGHT && this.solid[k]) d = t;
      }
      d = Math.min(d, wall);
      seen += ((Math.min(d, L) / h) ** 2 * WIDE) / FAN;
      if (wall / h < short) { const part = Math.min(1, (2 * h) / wall) / FAN; if (o < 0) left += part; else right += part; }
      for (let t = 0.8; t < 2.2 && t * h < d; t += 0.3) {
        const k = this.cell(e.x + dx * t * h, e.z + dz * t * h);
        if (k >= 0 && this.low[k]) clutter += (1.2 - 0.5 * Math.abs(o)) / (5 * FAN);
      }
    }
    return base + 4 * Math.min(1, seen / (0.8 * Math.min(this.area, 60))) - 6 * Math.max(left, right) - 6 * clutter;
  }
}



export function planArrival(p: Plan, nav: Nav) {
  const [x, z] = p.spawn, zone = p.zones.find((q) => x >= q.x0 && x <= q.x1 && z >= q.z0 && z <= q.z1) ?? { x0: 0, z0: 0, x1: p.w, z1: p.d };
  const blocks = obstacles(p).filter((o) => blocksCamera(0, o.h)).map((o) => ({ x: (o.x0 + o.x1) / 2, z: (o.z0 + o.z1) / 2, hw: (o.x1 - o.x0) / 2, hd: (o.z1 - o.z0) / 2 }));
  return arrival(nav, { x, z, yaw: 0 }, blocks, (a, b) => a > zone.x0 && a < zone.x1 && b > zone.z0 && b < zone.z1);
}

interface Placed { x: number; z: number; target: [number, number, number]; yaw?: number; room?: string }
const flat = (a: Placed['target'], b: Placed['target']) => (Math.abs(a[1] - b[1]) < 2 ? Math.hypot(a[0] - b[0], a[2] - b[2]) : Infinity);

export function watches(seat: Placed, tv: Placed) {
  if (seat.room !== tv.room || flat(seat.target, tv.target) > 6) return false;
  const dx = tv.target[0] - seat.target[0], dz = tv.target[2] - seat.target[2], d = Math.hypot(dx, dz) || 1;
  const [ox, oz] = yawForward(tv.yaw ?? 0), [sx, sz] = yawForward(seat.yaw ?? 0);
  return -(dx * ox + dz * oz) / d > 0.4 && (dx * sx + dz * sz) / d > -0.2;
}

export function seatFor<T extends Placed>(seats: T[], tv: T): T | undefined {
  const off = (s: T) => {
    const dx = tv.target[0] - s.target[0], dz = tv.target[2] - s.target[2], d = Math.hypot(dx, dz) || 1;
    const [ox, oz] = yawForward(tv.yaw ?? 0), [sx, sz] = yawForward(s.yaw ?? 0);
    return (dx * ox + dz * oz - dx * sx - dz * sz) / d;
  };
  return seats.filter((s) => watches(s, tv)).sort((m, n) => off(m) - off(n))[0];
}
