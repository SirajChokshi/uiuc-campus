

import type { Crossing, DoorFinish, DoorKind, PortalDoor } from '../core/portals.ts';

export const SEATS_VERSION = 1;
export const SEATS_FILE = 'doorstage/seats.json.gz';

export type Seated = PortalDoor & { seated?: 'framed' | 'plain' | 'measured' };

const KINDS: DoorKind[] = ['swing', 'double', 'glass', 'sliding', 'open'];
const FINISHES: DoorFinish[] = ['wood', 'glazed_wood', 'metal', 'glass', 'elevator'];
const SEATED = [undefined, 'framed', 'plain', 'measured'] as const;

export interface Seat { side: number; was: [number, number];   is: Seated | null }
export interface Entrance { at: [number, number]; yaw: number; stand: [number, number]; seats: Seat[] }
export interface SeatSet { v: number; b: Record<string, number[][][]> }

const r2 = (v: number) => Math.round(v * 100) / 100 + 0, r4 = (v: number) => Math.round(v * 1e4) / 1e4 + 0;

function packDoor(d: Seated): number[] {
  const flags = (d.exact ? 1 : 0) | (d.placed ? 2 : 0) | (d.clear === undefined ? 0 : d.clear ? 4 : 8);
  return [r2(d.at[0]), r2(d.at[1]), r2(d.y), r4(d.yaw), r2(d.width), r2(d.height), KINDS.indexOf(d.kind), FINISHES.indexOf(d.finish), d.leaves, d.color, d.hinge, r2(d.recess ?? 0), flags, Math.max(0, SEATED.indexOf(d.seated))];
}
function unpackDoor(a: number[]): Seated {
  const d: Seated = { at: [a[0], a[1]], y: a[2], yaw: a[3], width: a[4], height: a[5], kind: KINDS[a[6]], finish: FINISHES[a[7]], leaves: a[8] === 2 ? 2 : 1, color: a[9], hinge: a[10] < 0 ? -1 : 1, recess: a[11], exact: !!(a[12] & 1) };
  if (a[12] & 2) d.placed = true;
  if (a[12] & 12) d.clear = !!(a[12] & 4);
  const s = SEATED[a[13]];
  if (s) d.seated = s;
  return d;
}

export const packEntrance = (e: Entrance): number[][] => [
  [r2(e.at[0]), r2(e.at[1]), r4(e.yaw), r2(e.stand[0]), r2(e.stand[1])],
  ...e.seats.map((s) => [r2(s.side), r2(s.was[0]), r2(s.was[1]), ...(s.is ? packDoor(s.is) : [])]),
];
export function unpackEntrance(a: number[][]): Entrance {
  const [h, ...rest] = a;
  return { at: [h[0], h[1]], yaw: h[2], stand: [h[3], h[4]], seats: rest.map((s) => ({ side: s[0], was: [s[1], s[2]], is: s.length > 3 ? unpackDoor(s.slice(3)) : null })) };
}

export function sideOf(stand: readonly number[], yaw: number, p: readonly number[]) {
  const fx = Math.sin(yaw), fz = Math.cos(yaw);
  return (p[0] - stand[0]) * -fz + (p[1] - stand[1]) * fx;
}

let set: SeatSet | null = null;
const read = new Map<string, Entrance[]>();
export const seatStats = { buildings: 0, seated: 0, glided: 0, unknown: 0 };

export function useSeats(s: SeatSet | null) {
  if (s && s.v !== SEATS_VERSION) throw new Error(`doorstage data version ${s.v}`);
  set = s; read.clear();
  seatStats.buildings = s ? Object.keys(s.b).length : 0;
}

const gap = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function seatFor(c: Crossing, from: { x: number; z: number }): Seat | undefined {
  if (!set || c.way !== 'enter' || c.glide || !c.street) return undefined;
  let list = read.get(c.buildingId);
  if (!list) {
    if (!Object.hasOwn(set.b, c.buildingId)) return undefined;
    read.set(c.buildingId, (list = set.b[c.buildingId].map(unpackEntrance)));
  }
  const p = [from.x, from.z];
  let e: Entrance | undefined, least = Infinity;
  for (const q of list) {
    if (gap(q.at, c.street.at) > 0.3) continue;
    const d = gap(q.stand, p);
    if (d < least) { least = d; e = q; }
  }
  if (!e) return undefined;
  const side = sideOf(e.stand, e.yaw, p);
  const cost = (s: Seat) => Math.min(gap(s.was, c.door.at), 3) * 2 + Math.abs(s.side - side);
  return e.seats.reduce((a, b) => (cost(b) < cost(a) ? b : a));
}

interface Trip { c: Crossing; d: Seated; glide: boolean; course: { glide: boolean }; entry: { glide?: boolean } }

export function seatBaked(ctx: { services: { player?: { position: { x: number; z: number } } }; camera: { position: { x: number; z: number } } }, t: Trip): boolean {
  if (!set || t.glide || t.c.way !== 'enter' || t.c.glide || !t.c.street) return false;
  const s = seatFor(t.c, ctx.services.player?.position ?? ctx.camera.position);
  if (!s) { if (!t.c.door.exact) seatStats.unknown++; return false; }
  if (s.is) { t.d = { ...s.is, at: [s.is.at[0], s.is.at[1]] }; seatStats.seated++; }
  else { t.glide = t.course.glide = t.entry.glide = true; seatStats.glided++; }
  return true;
}
