import type { Vehicle } from '../../../vehicles/api.ts';
import type { Fire, FireService } from '../api.ts';

interface Ledger<T> { ours: Map<Vehicle, T>; spent: WeakSet<Vehicle> }
const ledgers = new WeakMap<FireService, Ledger<{ fire: Fire }>>();

export function ledger<T extends { fire: Fire }>(fire: FireService): Ledger<T> {
  let L = ledgers.get(fire);
  if (!L) ledgers.set(fire, (L = { ours: new Map(), spent: new WeakSet() }));
  return L as Ledger<T>;
}

export function vehicleTaken(fire: FireService, v: Vehicle) {
  const L = ledger(fire), o = fire.of(v);
  if (o && o !== L.ours.get(v)?.fire) { if (v.health <= 0) L.spent.add(v); return true; }
  if (!L.spent.has(v)) return false;
  if (v.health <= 0) return true;
  L.spent.delete(v);
  return false;
}
