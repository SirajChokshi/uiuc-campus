import type { Ctx } from '../../../core/types.ts';
import type { Character, CharactersService } from '../../characters/api.ts';
import type { CabinSeat, SeatRole } from '../cabinfit/api.ts';
import { chooseSeat } from '../cabinfit/cabin.ts';
import { drivesAlone } from '../ngarage/alone.ts';
import type { Car } from '../vehicle.ts';
import { hasOwnDoor, inSeat } from '../entry-riders/sameSeat.ts';
import { coverRobbed } from '../peaceful-cover/off.ts';
import { leavingPassenger, noteWalker, passengerOf, seatedPassenger, type Person, onFoot } from '../occupant.ts';

const SHARE: Partial<Record<Car['kind'], number>> = { taxi: 0.4, suv: 0.35, sedan: 0.25, hatchback: 0.25, pickup: 0.2, sports: 0.2, van: 0.15 };
const LINES = ['Hey! I was riding in that!', 'Whoa, whoa! Let me out!', 'Take it, I’m gone!', 'Are you kidding me?'];

export const mix = (n: number) => { let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

const left = new WeakSet<Car>();
const front = new WeakSet<Car>();

export const carries = (v: Car) => (v.kind === 'police' ? !!v.cabin?.partner : v.owner === 'traffic' && !left.has(v) && mix(v.id * 17 + 3) < (SHARE[v.kind] ?? 0) && !drivesAlone(v));
const roleOf = (v: Car): SeatRole => (v.kind === 'taxi' ? 'fare' : 'companion');
export const besideDriver = (v: Car) => front.has(v);

export function passengerSeats(v: Car, seats: readonly CabinSeat[]): CabinSeat[] {
  const n = v.kind !== 'police' && mix(v.id * 29 + 11) < 0.25 ? 2 : 1, out: CabinSeat[] = [];
  for (let k = 0; k < n; k++) {
    const s = chooseSeat(seats, roleOf(v), (q) => out.includes(q) || (v.kind !== 'police' && !hasOwnDoor(q)));
    if (!s || s.yaw) break;
    out.push(s);
  }
  return out;
}

export function passengerLook(v: Car, k: number, C?: CharactersService): Person {
  return passengerOf(C, v, k, v.cabin?.partner);
}
passengerLook.body = (C: CharactersService, v: Car, k: number) => seatedPassenger(C, v, k, v.cabin?.partner);
export function noteFront(v: Car, on: boolean) { if (on) front.add(v); else front.delete(v); }

export function bailOut(ctx: Ctx, v: Car, riders: readonly Character[], seats: readonly CabinSeat[]) {
  left.add(v); front.delete(v);
  const P = ctx.services.pedestrians, robbed = coverRobbed(v);
  riders.forEach((ch, k) => {
    const look = leavingPassenger(ctx.services.characters, v, k, ch, v.cabin?.partner), at = v.cabin!.doorAt(seats[k]);
    ch.object.removeFromParent(); ch.dispose();
    const a = P?.spawnActor?.(at, v.yaw, { ...onFoot(look), anim: 'idle', greet: false, indoor: false });
    if (!a) return;
    noteWalker(ctx.services.characters, a, look);
    inSeat(v.cabin, seats[k], () => a.enter?.(v, { seat: 'passenger', role: roleOf(v), instant: true }));
    const off = () => { if (a.dismiss) void a.dismiss({ run: robbed, delay: robbed ? 0 : 3 }); else a.remove(); };
    if (robbed && a.flee) void a.flee({ x: v.position.x, z: v.position.z }, { distance: 25, time: 8, line: k ? undefined : LINES[v.id % LINES.length] }).then(off, off);
    else off();
  });
}
