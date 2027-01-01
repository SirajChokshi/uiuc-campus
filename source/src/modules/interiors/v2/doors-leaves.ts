
import type { XZ } from '../../../core/data.ts';
import type { Item, Stair } from '../furnish.ts';
import { clamp, inRect, segDist, type Rect } from '../geom.ts';
import { HALF, type Cut, type Door, type Plan, type PRoom, type Wall } from '../plan.ts';

export interface Leaf {
  x: number; z: number; len: number; h: number;
  turn: number;
  a: XZ; b: XZ;
}

const THICK = 0.16, OFF = 0.05;
const BESIDE = 0.7;

export const onWall = (w: Wall, t: number, off = 0): XZ => [w.a[0] + w.dx * t - w.dz * off, w.a[1] + w.dz * t + w.dx * off];
export const along = (w: Wall, [x, z]: XZ) => (x - w.a[0]) * w.dx + (z - w.a[1]) * w.dz;
export const cutOf = (d: Door): Cut | undefined => { const t = along(d.wall, d.at); return d.wall.cuts.find((c) => c.kind !== 'window' && Math.abs((c.t0 + c.t1) / 2 - t) < 0.05); };

interface Hung { items: Item[]; count: number; stairs: Rect[]; leaves: Map<Door, Leaf[]> }
export type Keeper = (p: Plan, out: Map<Door, Leaf[]>, byRoom: Item[][], taken: Leaf[][], stairs: Rect[]) => void;
const floors = new WeakMap<Plan, { stairs: Rect[]; hung?: Hung; keep?: Keeper }>();

export function keepLeaves(p: Plan, keep: Keeper) { const f = floors.get(p); if (f) { f.keep = keep; f.hung = undefined; } }

function footprint(s: Stair): Rect {
  const c = Math.cos(s.yaw), n = Math.sin(s.yaw), len = s.run + s.half, wid = s.w + s.back;
  const lx = s.back / 2, lz = -len / 2, x = s.o[0] + lx * c + lz * n, z = s.o[1] - lx * n + lz * c;
  const hx = (Math.abs(c) * wid + Math.abs(n) * len) / 2 + 0.2, hz = (Math.abs(n) * wid + Math.abs(c) * len) / 2 + 0.2;
  return { x0: x - hx, x1: x + hx, z0: z - hz, z1: z + hz };
}

export function hangDoors(p: Plan, stairs: Stair[]) { floors.set(p, { stairs: stairs.map(footprint) }); }

 
export const swung = new WeakSet<Door>();

export function leavesAt(p: Plan, d: Door): Leaf[] | undefined {
  if (swung.has(d)) return [];
  const f = floors.get(p);
  if (!f) return undefined;
  if (!f.hung || f.hung.items !== p.items || f.hung.count !== p.items.length) f.hung = { items: p.items, count: p.items.length, stairs: f.stairs, leaves: hangAll(p, f.stairs, f.keep) };
  const got = f.hung.leaves.get(d);
  if (got) return got;
  const A = p.rooms[d.a], B = p.rooms[d.b];
  if (A && B && d.kind === 'door' && ((HOME.has(A.kind) && PUBLIC.has(B.kind)) || (HOME.has(B.kind) && PUBLIC.has(A.kind)))) return undefined;
  return [];
}

export function leavesAmong(p: Plan, d: Door, items: Item[]): Leaf[] {
  const f = floors.get(p), w = d.wall;
  if (!f || swung.has(d) || d.kind !== 'door' || d.b < 0 || w.left < 0 || w.right < 0) return [];
  const c = cutOf(d), R = p.rooms[d.a];
  if (!c || R.kind === 'stairs' || R.kind === 'elevator' || R.kind === 'reserved') return [];
  return hang(p, d, c, R, items.filter((it) => it.y < 2.2 && it.h > 0.1), [], f.stairs);
}

export const leafSpans = (p: Plan, d: Door) => leavesAt(p, d)?.map((l) => ({ a: l.a, b: l.b, top: l.h + 0.08 }));

export const leafBoxes = (p: Plan, d: Door) => leavesAt(p, d)?.map((l) => {
  const square = Math.abs(Math.sin(l.turn)) > 0.5, hx = square ? 0.025 : l.len / 2, hz = square ? l.len / 2 : 0.025;
  return { t0: l.x - hx, t1: l.x + hx, z0: l.z - hz, z1: l.z + hz, top: l.h + 0.01 };
});

const HOME = new Set<string>(['apartment', 'living', 'bedroom', 'dorm', 'kitchen', 'hall']), PUBLIC = new Set<string>(['stairs', 'corridor', 'lobby', 'concourse']);

const STEPS = [0.05, 0.25, 0.5, 0.75, 1];

function hangAll(p: Plan, stairs: Rect[], keep?: Keeper) {
  const out = new Map<Door, Leaf[]>(), byRoom = p.rooms.map((): Item[] => []), taken = p.rooms.map((): Leaf[] => []);
  for (const it of p.items) if (it.y < 2.2 && it.h > 0.1) byRoom[it.room]?.push(it);
  for (const d of p.doors) {
    const w = d.wall;
    if (d.kind !== 'door' || d.b < 0 || w.left < 0 || w.right < 0) continue;
    const c = cutOf(d), R = p.rooms[d.a];
    if (!c || R.kind === 'stairs' || R.kind === 'elevator' || R.kind === 'reserved') continue;
    const got = hang(p, d, c, R, byRoom[R.i], taken[R.i], stairs);
    if (got.length) { out.set(d, got); taken[R.i].push(...got); }
  }
  keep?.(p, out, byRoom, taken, stairs);
  return out;
}

function hang(p: Plan, d: Door, c: Cut, R: PRoom, items: Item[], taken: Leaf[], stairs: Rect[]): Leaf[] {
  const w = d.wall, cw = c.t1 - c.t0, sg = R.i === w.left ? 1 : -1, h = c.y1 - 0.08;
  if (cw > 3.2 || h < 1.8) return [];
  const pair = cw >= 1.65, len = pair ? clamp((cw - 0.12) / 2, 0.8, 1.1) : clamp(cw - 0.12, 0.7, 1.15);
  const at = (t: number, o: number) => onWall(w, t, sg * (HALF + o));
  const inside = (t: number, o: number) => p.roomAt(...at(t, o)) === R.i;
  const reach = cw / 2 + len + 0.5, near = (q: XZ, r: number) => Math.hypot(q[0] - d.at[0], q[1] - d.at[1]) < reach + r;
  const things = items.filter((it) => it.y < h && near([it.x, it.z], Math.max(it.w, it.d)));
  const others = R.doors.filter((o) => o !== d && near(o.at, o.w / 2 + 1));
  const links = p.links.filter((l) => l.room === R.i && (near(l.at, 1.5) || near(l.spot, 1.5)));
  const mine = taken.filter((l) => near(l.a, l.len));
  const flights = stairs.filter((s) => inRect(s, d.at[0], d.at[1], reach));

  const blocked = ([x, z]: XZ, pad: number) => {
    for (const it of things) {
      const dx = x - it.x, dz = z - it.z, co = Math.cos(it.yaw), si = Math.sin(it.yaw);
      if (Math.abs(dx * co - dz * si) < it.w / 2 + pad && Math.abs(dx * si + dz * co) < it.d / 2 + pad) return true;
    }
    for (const o of others) {
      const dx = x - o.at[0], dz = z - o.at[1], into = (dx * o.n[0] + dz * o.n[1]) * (o.a === R.i ? 1 : -1);
      if (into > -0.3 && into < 1 && Math.abs(dx * o.n[1] - dz * o.n[0]) < o.w / 2 + 0.15) return true;
    }
    return flights.some((s) => inRect(s, x, z)) || links.some((l) => Math.hypot(l.at[0] - x, l.at[1] - z) < 1.3 || Math.hypot(l.spot[0] - x, l.spot[1] - z) < 1.3)
      || mine.some((l) => segDist(x, z, l.a, l.b).d < 0.2);
  };
  const make = (t0: number, o0: number, t1: number, o1: number): Leaf => ({
    x: (t0 + t1) / 2, z: sg * (HALF + (o0 + o1) / 2), len, h,
    turn: Math.atan2(-sg * (o0 - o1), t0 - t1), a: at(t0, o0), b: at(t1, o1),
  });
  const edge = (dir: number) => (dir < 0 ? c.t0 : c.t1);

  const square = (dir: number): Leaf | null => {
    const t = edge(dir) - dir * 0.06;
    for (const k of [0.3, 0.9]) if (inside(t + dir * BESIDE, k * len)) return null;
    for (const k of STEPS) if (!inside(t, k * len) || blocked(at(t, k * len), 0.1)) return null;
    return make(t, 0, t, len);
  };
  const L = R.look, ornate = !!w.gap || !!L?.bays || !!L?.sconce || (!!L?.classic && w.len > 5) || (!L && w.len > 9 && R.area > 60 && /^(corridor|lobby|concourse|lounge|library|ballroom|dining|theater|worship|gallery|bank|music)$/.test(R.kind));
  const flat = (dir: number): Leaf | null => {
    if (ornate) return null;
    const t0 = edge(dir) + dir * 0.02, t1 = t0 + dir * len, lo = Math.min(t0, t1), hi = Math.max(t0, t1), o = OFF + THICK / 2;
    if (lo < 0.12 || hi > w.len - 0.12 || w.cuts.some((q) => q !== c && q.t0 < hi + 0.1 && q.t1 > lo - 0.1)) return null;
    for (const k of STEPS) {
      const t = t0 + dir * len * k;
      if (!inside(t, 0.3) || blocked(at(t, o), 0.12)) return null;
    }
    return make(t0, o, t1, o);
  };
  if (!pair) { const l = square(-1) ?? square(1) ?? flat(-1) ?? flat(1); return l ? [l] : []; }
  const l = square(-1) ?? flat(-1), r = square(1) ?? flat(1);
  return l && r ? [l, r] : [];
}
