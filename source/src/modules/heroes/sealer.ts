
import stored from './seals.json' with { type: 'json' };
import { reseat } from './int-landmarks/misplaced.ts';
import { decode, fits, join, patchSoup, type StoredSeal } from './seals.ts';
import type { Soup } from './shape.ts';

type Table = Record<string, StoredSeal | StoredSeal[]>;
const SEALS: Table = stored;

export function sealed(id: string, revision: unknown, authored: Soup, world: Soup, origin: readonly number[], table = SEALS): Soup {
  const e = Object.hasOwn(table, id) ? table[id] : undefined, s = Array.isArray(e) ? e.find((x) => x.revision === revision) : e;
  world = reseat(id, authored, world, origin);
  return s && (s.walls || s.floors) && fits(s, authored, revision) ? join(world, patchSoup(decode(s.walls), decode(s.floors)), origin) : world;
}
