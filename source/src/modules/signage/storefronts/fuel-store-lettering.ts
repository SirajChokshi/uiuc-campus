import type { Side, Store } from '../../world/storefronts/fuel-store.ts';
import type { Extra, Frontage } from '../layout.ts';

export function hideForLettered(f: Frontage, signs: [Store, Side][], hang: (st: Store, q: Side) => Extra) {
  if (!signs[0]?.[1].sign?.lettered) return false;
  const look = hang(...signs[0]);
  f.style = { ...f.style, ...look.style, blade: f.style.blade };
  f.ctl!.mount = 'hidden';
  f.carrier = undefined;
  f.extras = [...(f.extras ?? []), ...signs.filter(([, q]) => !q.sign!.lettered).map(([st, q]) => hang(st, q))];
  return true;
}
