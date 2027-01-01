import type { Appearance, CharactersService, Recurring } from '../../../characters/api.ts';
import { rngFrom } from '../../sites.ts';
import type { Lot } from './lots.ts';

export function attendant(lot: Lot, C?: CharactersService): Appearance {
  const plain: Appearance = { seed: Math.floor(rngFrom(lot.id)() * 1e6), outfit: 'staff', occupation: 'worker' };
  return C?.castFor?.({ name: lot.name, id: `garage:${lot.id}`, outfit: 'staff', jobs: ['mechanic', 'worker'] }) ?? plain;
}

const OWNERS: Recurring[] = ([['Maya', 'female'], ['Theo', 'male'], ['Priya', 'female'], ['Omar', 'male'], ['Grace', 'female']] as const)
  .map(([name, sex]) => ({ name, id: `garage:${name}`, sex, backpack: true }));
export const ownerLook = (name: string, plain: Appearance, C?: CharactersService): Appearance => C?.castFor?.(OWNERS.find((o) => o.name === name) ?? { name, id: `garage:${name}` }, OWNERS) ?? plain;
