import type { CharactersService } from '../../characters/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Crews } from '../crew.ts';

export function seatPartner(crews: Crews, C: CharactersService, v: Vehicle, crew: number) {
  const cabin = v.cabin;
  if (!cabin) return;
  if (crew < 2) { cabin.partner = null; return; }
  cabin.partner = crews.out(C, v, 2, { outfit: 'police', seed: (v.id * 7919 + 307) % 1e6, backpack: false });
}
