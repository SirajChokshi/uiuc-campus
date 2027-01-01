import type { Fallen, Taken } from './ground-breakables.ts';
import { hider, propKey } from './hide.ts';

export function conceal(p: Pick<Taken, 'id' | 'key'>): Fallen | null {
  const E = hider(), k = propKey(p);
  if (!E?.hiding?.has(k) || E.hiding.gone(k)) return null;
  E.hide(k, true);
  return { hidden: true, restore: () => { E.hide(k, false); } };
}
