import { decideGender, firstName, personaOf, restorePersona, roleGender, type Appearance, type CharactersService, type Gender } from '../../characters/api.ts';
import type { VehicleKind } from '../../vehicles/api.ts';
import { driverOf as seated, seatDriver } from '../../vehicles/occupant.ts';
import type { BookingDriver, BookingTier } from '../cabby-core/api.ts';
import { DRIVER } from '../cabby-core/gender.ts';

export const DRIVER_NAMES: readonly string[] = ['Alex', 'Ari', 'Avery', 'Bailey', 'Blake', 'Casey', 'Charlie', 'Dana', 'Devin', 'Drew', 'Eden', 'Elliot', 'Emery', 'Frankie', 'Harper',
  'Jamie', 'Jesse', 'Jordan', 'Jules', 'Kai', 'Kendall', 'Kit', 'Lane', 'Lee', 'Logan', 'Marley', 'Morgan', 'Noel', 'Parker', 'Quinn', 'Reese',
  'Remy', 'Riley', 'Robin', 'Rory', 'Rowan', 'Sage', 'Sam', 'Sasha', 'Shawn', 'Sidney', 'Skyler', 'Taylor', 'Toni', 'Wren',
  'Ana', 'Elena', 'Grace', 'Hana', 'Lena', 'Maria', 'Nadia', 'Priya', 'Rosa', 'Ben', 'Carlos', 'Dev', 'Hugo', 'Luis', 'Marcus', 'Omar', 'Ravi', 'Theo'];
const LETTERS = 'ABCDEFGHJKLMNPRSTVWXYZ';

export function dice(seed: number) {
  let h = (Math.imul(seed | 0, 0x9e3779b1) ^ 0x5bd1e995) | 0;
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pick = <T>(a: readonly T[] | string, r: () => number) => a[Math.floor(r() * a.length)] as T;

export function nameFor(seed: number, gender: Gender, not = '') {
  return firstName(gender, seed, DRIVER_NAMES.filter((n) => n !== not));
}

export function driverFor(seed: number, tier: BookingTier, car: string, paint: string, not = '', gender?: Gender, role = DRIVER): BookingDriver {
  const g = decideGender({ gender, role, seed }), who = personaOf({ gender: g, role, name: nameFor(seed, g, not), seed });
  const r = dice(seed ^ 0x2545f491), fine = tier === 'comfort';
  const rating = Math.round((fine ? 4.88 + r() * 0.11 : 4.62 + Math.sqrt(r()) * 0.37) * 100) / 100;
  const trips = Math.round(fine ? 600 + r() * 5400 : 40 + r() ** 1.6 * 4800);
  const plate = `${pick(LETTERS, r)}${pick(LETTERS, r)} ${10000 + Math.floor(r() * 90000)}`;
  return { name: who.name, gender: who.gender, role, voice: who.voice, pronouns: who.pronouns, rating, trips, car, paint, plate, seed };
}

type Car = { id: number; kind: VehicleKind };

export function driverOf(C: CharactersService | undefined, v: Car) {
  const sat = seated(C, v), seed = sat.seed ?? v.id * 7919;
  const gender = decideGender({ gender: sat.gender, role: DRIVER, seed });
  const look: Appearance = sat.role === DRIVER && sat.gender === gender ? sat : seatDriver(C, v, { ...sat, seed, gender, role: DRIVER });
  return { seed, gender, look };
}

export function keepDriver(C: CharactersService | undefined, v: Car, look: Appearance, d: BookingDriver): Appearance {
  if (!C?.driver) return look;
  const sat = seated(C, v), role = d.role || DRIVER;
  if (sat.gender === d.gender && sat.seed === look.seed && !roleGender(sat.role)) return sat;
  const { gender } = restorePersona({ gender: d.gender, role, name: d.name, seed: d.seed });
  return seatDriver(C, v, { ...look, gender, role });
}
