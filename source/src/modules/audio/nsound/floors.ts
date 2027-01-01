import type { Surface } from '../sounds.ts';

export const isHardwood = (name: string) => /^hard[ _-]?wood/.test(name);

export function indoorFloor(stepped: string | undefined, given: string, of: (name: string | undefined) => Surface | null): Surface {
  if (/rubber/i.test(given)) return 'carpet';
  return (stepped !== 'floor_tile' && of(stepped)) || of(given) || of(stepped) || 'tile';
}
