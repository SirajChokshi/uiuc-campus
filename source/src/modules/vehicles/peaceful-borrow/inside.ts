import { watchAboard, watchDriver, watchOccupied, type Borrowable } from '../../../core/peaceful-borrow/borrow.ts';
import { manned } from '../bugseat/shaken.ts';
import type { Car } from '../vehicle.ts';

let mine: () => readonly unknown[] = () => [];
let life: (v: Car) => { leaving?: unknown; struck?: unknown } | undefined = () => undefined;

export function watchMine(f: () => readonly unknown[]) { mine = f; }
export function watchLife(f: typeof life) { life = f; }

const cabin = (v: Car) => (v.model && !v.waiting ? v.cabin : undefined);
const claims = (v: Car) => (cabin(v) as { claims?: Map<object, { seat?: { index: number } | null }> } | undefined)?.claims;

watchDriver((b: Borrowable) => {
  const v = b as Car;
  if (v.driver === 'none' && v.kind !== 'police') {
    const l = life(v);
    if (manned(v) || l?.leaving || l?.struck) return true;
  }
  const c = claims(v);
  if (!c?.size) return false;
  const me = mine();
  for (const [who, k] of c) if (k.seat?.index === 0 && !me.includes(who)) return true;
  return false;
});

watchOccupied((b: Borrowable) => !!cabin(b as Car)?.partner && !b.unoccupied);

watchAboard((b: Borrowable) => {
  const c = claims(b as Car);
  if (!c?.size) return [];
  const me = mine();
  return [...c.keys()].filter((who) => !me.includes(who));
});
