import type { AssetEntry } from '../../../core/assets.ts';
import type { Npc } from '../furnish.ts';
import type { Library } from '../library.ts';
import type { Plan } from '../plan.ts';
import { mixed } from '../v2/swap-after.ts';
import { Floor, type DressOpts } from './floor.ts';
import { Families } from './families.ts';
import { loosen, mix } from './mix.ts';

const stock = new WeakMap<Library, Families>();

export function dress(plan: Plan, lib: Library, entries: Iterable<AssetEntry>, npcs: Npc[], o: DressOpts) {
  if (o.quality === 'low' || !lib.match.size) { mixed(plan, npcs, lib); return; }
  try {
    let fams = stock.get(lib);
    if (!fams) stock.set(lib, (fams = new Families(entries)));
    const F = new Floor(plan, lib, npcs, o);
    loosen(F);
    mix(F, fams);
    mixed(plan, npcs, lib);
  } catch (err) { console.warn('[interiors] could not vary furniture', err); }
}
