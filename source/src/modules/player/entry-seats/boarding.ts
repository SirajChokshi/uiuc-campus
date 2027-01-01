import type { Vehicle } from '../../vehicles/api.ts';

const walks = new WeakMap<Vehicle, () => void>();

export function walkingAboard(v: Vehicle, end: () => void) { walks.set(v, end); }
export function walkedAboard(v: Vehicle) { walks.delete(v); }

export function seated(v: Vehicle, inside: boolean) {
  const end = walks.get(v);
  if (!end) return true;
  if (!inside) return false;
  walks.delete(v);
  end();
  return true;
}
