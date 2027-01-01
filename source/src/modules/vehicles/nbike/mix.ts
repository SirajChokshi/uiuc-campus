import type { Geo } from '../../../core/geo.ts';

const HOMES = new Set(['dorm', 'residential', 'dining']), SHOPS = new Set(['commercial', 'mixed_use']);

export function scooterShare(kinds: readonly string[]) {
  let homes = 0, shops = 0, halls = 0;
  for (const k of kinds) { if (HOMES.has(k)) homes += k === 'dorm' ? 3 : 1; else if (SHOPS.has(k)) shops++; else if (k === 'academic' || k === 'library') halls++; }
  if (homes >= 2 || shops >= 3) return halls > homes + shops ? 0.25 : 0.4;
  return halls ? 0.15 : 0.25;
}

export function mixRack(spots: { kind: string }[], share: number, rnd: () => number) {
  let scooters = 0;
  for (const s of spots) { s.kind = rnd() < share ? 'scooter' : 'bike'; if (s.kind === 'scooter') scooters++; }
  const n = spots.length;
  if (n < 2) return;
  if (scooters === n) spots[Math.floor(rnd() * n)].kind = 'bike';
  else if (!scooters && n >= 3 && rnd() < share * 2.5) spots[Math.floor(rnd() * n)].kind = 'scooter';
}

export const mixAt = (geo: Geo, x: number, z: number, spots: { kind: string }[], rnd: () => number) =>
  mixRack(spots, scooterShare(geo.buildingsNear(x, z, 60).map((b) => b.kind)), rnd);
