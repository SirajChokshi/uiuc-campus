import type { BookingDriver, BookingTier } from '../cabby-core/api.ts';

const NAMES = ['Alex', 'Ari', 'Avery', 'Bailey', 'Blake', 'Casey', 'Charlie', 'Dana', 'Devin', 'Drew', 'Eden', 'Elliot', 'Emery', 'Frankie', 'Harper',
  'Jamie', 'Jesse', 'Jordan', 'Jules', 'Kai', 'Kendall', 'Kit', 'Lane', 'Lee', 'Logan', 'Marley', 'Morgan', 'Noel', 'Parker', 'Quinn', 'Reese',
  'Remy', 'Riley', 'Robin', 'Rory', 'Rowan', 'Sage', 'Sam', 'Sasha', 'Shawn', 'Sidney', 'Skyler', 'Taylor', 'Toni', 'Wren'];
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

export function nameFor(seed: number, not = '') {
  const i = Math.floor(dice(seed)() * NAMES.length);
  return NAMES[i] === not ? NAMES[(i + 1) % NAMES.length] : NAMES[i];
}

export function driverFor(seed: number, tier: BookingTier, car: string, paint: string, not = ''): BookingDriver {
  const name = nameFor(seed, not), r = dice(seed ^ 0x2545f491), fine = tier === 'comfort';
  const rating = Math.round((fine ? 4.88 + r() * 0.11 : 4.62 + Math.sqrt(r()) * 0.37) * 100) / 100;
  const trips = Math.round(fine ? 600 + r() * 5400 : 40 + r() ** 1.6 * 4800);
  const plate = `${pick(LETTERS, r)}${pick(LETTERS, r)} ${10000 + Math.floor(r() * 90000)}`;
  return { name, rating, trips, car, paint, plate, seed };
}
