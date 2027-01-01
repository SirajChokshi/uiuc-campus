import type { CabinSeat, Vehicle } from '../api.ts';

type P2 = { x: number; z: number };
const NONE: Readonly<P2> = { x: 0, z: 0 };


const TRIES: readonly (readonly [number, number])[] = [[-0.15, 0], [0, 0.3], [-0.2, 0.3], [0.2, 0], [0, 0.55], [0.2, 0.4], [-0.25, 0.55], [0, -0.25], [-0.15, -0.25]];
const WALK = 0.3;
const ROOM = 0.3;

export function nearby<T>(half: number, lx: number, lz: number, fits: (x: number, z: number) => T | null | undefined | false): T | null {
  const side = Math.sign(lx);
  if (!side) return null;
  for (const [out, back] of TRIES) {
    const x = lx + side * out;
    if (out < 0 && Math.abs(x) < half + ROOM) continue;
    const got = fits(x, lz + back);
    if (got) return got;
  }
  return null;
}

const moved = new WeakMap<Vehicle, Map<number, P2>>();

export const squeezeOf = (v: Vehicle, index: number): Readonly<P2> => moved.get(v)?.get(index) ?? NONE;

export function roomAt(v: Vehicle, index: number, w: P2, fits: (x: number, z: number, r: number) => boolean, walk = false): P2 | null {
  let m = moved.get(v);
  if (fits(w.x, w.z, 0.25)) { m?.delete(index); return w; }
  const half = (v.size?.x ?? 0) / 2;
  if (!half || !v.cabin) return null;
  const c = Math.cos(v.yaw), n = Math.sin(v.yaw), o = v.position, dx = w.x - o.x, dz = w.z - o.z, lx = dx * c - dz * n, lz = dx * n + dz * c;
  if (Math.abs(lx) < half) return null;
  const world = (x: number, z: number) => ({ x: o.x + x * c + z * n, z: o.z - x * n + z * c });
  const ok = (x: number, z: number, r: number) => { const p = world(x, z); return fits(p.x, p.z, r); };
  const end = (v.size?.z ?? 4.5) / 2 + 0.5;
  const along = (x: number, z: number, dir: number) => { for (let q = z; q * dir < end; q += dir * 0.4) if (!ok(x, q, WALK)) return false; return true; };
  const got = nearby(half, lx, lz, (x, z) => ((walk ? Math.abs(x) >= Math.abs(lx) && ok(x, z, WALK) && (along(x, z, 1) || along(x, z, -1)) : ok(x, z, 0.22)) ? { p: world(x, z), by: { x: x - lx, z: z - lz } } : null));
  if (!got) { m?.delete(index); return null; }
  if (!m) moved.set(v, (m = new Map()));
  m.set(index, got.by);
  return got.p;
}

export function endOf(v: Vehicle, index: number, w: P2 | null | undefined): P2 | null {
  if (!w || !v.cabin) return null;
  const by = squeezeOf(v, index), c = Math.cos(v.yaw), n = Math.sin(v.yaw);
  return { x: w.x + by.x * c + by.z * n, z: w.z - by.x * n + by.z * c };
}

export function squeezed(v: Vehicle, index: number, clear: Readonly<P2>): Readonly<P2> {
  const by = squeezeOf(v, index);
  return by === NONE ? clear : { x: clear.x + by.x, z: clear.z + by.z };
}

const ownDoor = (s: CabinSeat) => !s.yaw && (s.door.own === undefined ? Math.abs(s.door.z - s.at.z) <= 0.5 : s.door.own && s.door.x * s.at.x > 0);

export function otherSeat(v: Vehicle, who: object, index: number, open: (index: number) => boolean, sameRow = false): CabinSeat | null {
  const cabin = v.cabin, from = cabin?.seats[index];
  if (!cabin?.shift || !from || !index) return null;
  const gap = (s: CabinSeat) => Math.abs(s.at.z - from.at.z);
  const list = cabin.seats.filter((s) => s.index && s.index !== index && ownDoor(s) && (!sameRow || (gap(s) < 0.4 && from.rear && !from.yaw)));
  list.sort((a, b) => gap(a) - gap(b));
  for (const s of list) {
    if (!cabin.shift(who, s)) continue;
    if (open(s.index)) return s;
    cabin.shift(who, from);
  }
  return null;
}

export const farOff = (v: Vehicle, index: number) => { const by = squeezeOf(v, index); return Math.hypot(by.x, by.z) > 0.35; };
