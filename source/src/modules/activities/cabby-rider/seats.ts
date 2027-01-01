import type { XZ } from '../../../core/data.ts';
import type { Actor } from '../../pedestrians/api.ts';
import type { Cabin, CabinSeat, Vehicle } from '../../vehicles/api.ts';
import { frontOfCoupe } from '../../vehicles/bugseat/twodoor.ts';
import { inSeat } from '../../vehicles/entry-riders/sameSeat.ts';
import { under } from '../entry-cast/door.ts';
import { beside, frame, gap, xz, type World } from './world.ts';

type P2 = { x: number; z: number };
const ROOMY = new Set(['sedan', 'hatchback', 'suv', 'taxi', 'police', 'van', 'bus']);

export const ownDoor = (s: CabinSeat) => !s.yaw && Math.abs(s.at.x) >= 0.2 && (s.door.own === undefined ? Math.abs(s.door.z - s.at.z) <= 0.5 : s.door.own && s.door.x * s.at.x > 0);

export function freeSeats(v: Vehicle, from?: P2): CabinSeat[] {
  const c = v.cabin;
  if (!c?.seats || !c.claim) return [];
  const held: object[] = [], out: CabinSeat[] = [];
  try {
    for (let i = 1; i < Math.min(c.seats.length, 12); i++) {
      const who = {};
      held.push(who);
      const s = c.claim(who, 'fare', from ? { from } : undefined);
      if (!s || out.some((o) => o.index === s.index)) break;
      out.push(s);
    }
  } finally { for (const who of held) c.release?.(who); }
  if (frontOfCoupe(c.seats, c.seats.filter((s) => s.index > 0))) return out.filter((s) => !s.rear);
  return out;
}

export function room(v: Vehicle): number {
  if (v.kind === 'bike' || v.kind === 'scooter') return 0;
  if (!v.cabin?.seats) return ROOMY.has(v.kind) ? 3 : 1;
  return freeSeats(v).length;
}

export function doorOpen(w: World, v: Vehicle, s: CabinSeat) {
  const cars = (w.S.vehicles?.all ?? []).filter((o) => o !== v && o.size && Math.abs(o.position.x - v.position.x) < 14 && Math.abs(o.position.z - v.position.z) < 14);
  const clip = w.S.characters?.clipInfo?.('car_enter')?.door;
  const spots: XZ[] = [[v.cabin!.doorAt(s).x, v.cabin!.doorAt(s).z]];
  if (clip && ownDoor(s)) spots.push(beside(v, s.at.x + Math.sign(s.at.x) * Math.abs(clip.x), s.at.z + clip.z));
  return spots.every((q) => !w.sites?.blocked(q, 0.25) && !cars.some((o) => under(o, q, 0.35)));
}

export function walkTo(v: Vehicle, s: CabinSeat, p: P2) {
  const d = v.cabin!.doorAt(s), a = frame(v, p.x, p.z), b = frame(v, d.x, d.z), straight = gap(p, d);
  if (a.r * b.r >= 0) return straight;
  const end = (v.size?.z ?? 4.5) / 2 + 0.6, around = (e: number) => Math.abs(a.b - e) + Math.abs(b.b - e) + Math.abs(a.r - b.r);
  return Math.max(straight, Math.min(around(end), around(-end)));
}

export function assign(w: World, v: Vehicle, from: readonly P2[]): (CabinSeat | undefined)[] {
  const c = v.cabin;
  if (!c?.seats || !from.length) return from.map(() => undefined);
  const free = freeSeats(v, from[0]);
  const open = new Map(free.map((s) => [s.index, doorOpen(w, v, s)]));
  const cost = (s: CabinSeat, p: P2, rank: number) =>
    walkTo(v, s, p) + (open.get(s.index) ? 0 : 40) + (ownDoor(s) ? 0 : 25) + (!s.rear ? 8 : 0) + rank * 0.6;
  const left = free.map((s, rank) => ({ s, rank }));
  const best = (p: P2) => left.reduce((a, b) => (cost(b.s, p, b.rank) < cost(a.s, p, a.rank) ? b : a));
  const out: (CabinSeat | undefined)[] = from.map(() => undefined);
  const n = Math.min(from.length, left.length);
  if (!n) return out;
  const first = best(from[0]);
  out[0] = first.s; left.splice(left.indexOf(first), 1);
  const chosen: typeof left = [];
  for (let i = 1; i < n; i++) { const k = best(from[i]); chosen.push(k); left.splice(left.indexOf(k), 1); }
  const rest = from.slice(1, n);
  let pick = chosen.map((k) => k.s), low = Infinity;
  const tryAll = (i: number, used: CabinSeat[], sum: number) => {
    if (sum >= low) return;
    if (i === rest.length) { low = sum; pick = [...used]; return; }
    for (const k of chosen) if (!used.includes(k.s)) { used.push(k.s); tryAll(i + 1, used, sum + walkTo(v, k.s, rest[i])); used.pop(); }
  };
  tryAll(0, [], 0);
  pick.forEach((s, i) => { out[i + 1] = s; });
  return out;
}

export function taking<T>(c: Cabin | undefined, seat: CabinSeat | undefined, enter: () => T): T {
  let r!: T;
  inSeat(c, seat, () => { r = enter(); });
  return r;
}

export function waitingSpot(w: World, v: Vehicle, s: CabinSeat | undefined, a: Actor, k: number): XZ | null {
  const half = (v.size?.x ?? 1.9) / 2, len = (v.size?.z ?? 4.5) / 2, me = frame(v, a.position.x, a.position.z);
  const driver = Math.sign(v.cabin?.seats?.[0]?.at.x || v.seat?.x || -1);
  const side = s ? (s.side === 'right' ? 1 : -1) : Math.sign(me.r) || -driver;
  let b = s ? s.door.z : me.b;
  if (side === driver) b = Math.max(b, 0.9) + 0.6;
  const fits = (q: XZ) => (a.open?.(q[0], q[1], 0.3) ?? true) && !w.sites?.blocked(q, 0.3)
    && !(w.S.vehicles?.all ?? []).some((o) => o !== v && o.size && Math.abs(o.position.x - q[0]) < 12 && Math.abs(o.position.z - q[1]) < 12 && under(o, q, 0.4));
  for (const [r, z] of [[side * (half + 1.3), b], [side * (half + 1.1), b + 1], [side * (half + 0.8), len + 0.8], [-driver * (half + 1.3), k - 1], [0, len + 1 + k * 0.8]]) {
    const q = beside(v, r, z);
    if (fits(q)) return q;
  }
  return xz(a);
}
