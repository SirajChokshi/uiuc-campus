
import type { Vehicle } from '../../vehicles/api.ts';

export interface Damage { damageReport(v: Vehicle): { lamps: ArrayLike<number> } | null }

export const DEAD = 0.7;

function found(): Damage | null {
  try {
    const [m] = Object.values(import.meta.glob<Partial<Damage>>('../../vehicles/wreck/api.ts', { eager: true }));
    return m?.damageReport ? (m as Damage) : null;
  } catch { return null; }
}

let damage = found();
export const useDamage = (d: Damage | null) => { damage = d; };

const dead = (a: number) => Math.floor(a * 100 + 1e-3) >= DEAD * 100;

export function smashed(v: Vehicle) {
  if (!damage || v.health >= 99.5) return false;
  const L = damage.damageReport(v)?.lamps;
  return !!L && dead(L[0]) && dead(L[1]);
}
