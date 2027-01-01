import { groundsOf } from '../../../core/building-grounds.ts';
import type { WorldData } from '../../../core/data.ts';
import type { Item } from '../site.ts';

export const loose = (it: Item) => (it.footing === 'solid' || it.footing === 'free') && !it.host && !it.lamps.length;
const reach = (kind: string) => (kind.startsWith('curb-') ? 9 : 3);

export function undress(data: WorldData, items: Item[]) {
  const G = groundsOf(data);
  if (!G?.undressed.length) return;
  const gone = new Set<Item>();
  for (const { kind, at } of G.undressed) {
    let best: Item | undefined, bd = reach(kind);
    for (const it of items) {
      if (it.kind !== kind || !loose(it)) continue;
      const d = Math.hypot(it.x - at[0], it.z - at[1]);
      if (d <= bd && !G.homeAt(it.x, it.z)) { bd = d; best = it; }
    }
    if (best) gone.add(best);
  }
  if (!gone.size) return;
  let w = 0;
  for (const it of items) if (!gone.has(it)) items[w++] = it;
  items.length = w;
}
