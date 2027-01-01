import type { Building, Business, WorldData } from '../../../core/data.ts';
import { SIZE } from './look.ts';
import type { Station } from './plan.ts';

export type Hosted<T> = T & { fuel?: Station };
export type Planned = WorldData & { fuel?: Station[] };
export const fuelOf = (o: Building | Business | undefined): Station | undefined => (o as Hosted<object> | undefined)?.fuel;
export const fuelStations = (d: WorldData): Station[] | undefined => (d as Planned).fuel;
export const keepOf = (s: Station): { x: number; z: number; r: number }[] => (s as Station & { keep?: { x: number; z: number; r: number }[] }).keep ?? [];
export function fuelKeep(d: WorldData): { x: number; z: number; r: number }[] {
  const out: { x: number; z: number; r: number }[] = [];
  for (const s of fuelStations(d) ?? []) {
    out.push({ x: s.price.at[0], z: s.price.at[1], r: s.price.width / 2 + 0.5 });
    for (const f of s.fixtures) out.push({ x: f.at[0], z: f.at[1], r: SIZE[f.kind].w / 2 + 0.6 });
    out.push(...keepOf(s));
  }
  return out;
}
