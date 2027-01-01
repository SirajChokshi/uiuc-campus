import type { Vehicle } from '../../api.ts';
import { clamp } from '../core.ts';
import { MOST } from '../damage-cost.ts';
import { massOf, rig } from '../pit-body.ts';

const TWO = 0, CART = 1, CAR = 2, HEAVY = 3;

function classOf(v: Vehicle, mass: number) {
  const s = rig(v).spec;
  switch (v.kind) {
    case 'bike': case 'scooter': return TWO;
    case 'bus': case 'truck': case 'firetruck': case 'ambulance': return HEAVY;
  }
  if (s?.two) return TWO;
  if (mass >= 4500) return HEAVY;
  return mass < 850 || (mass < 1200 && (s?.top ?? Infinity) <= 20) ? CART : CAR;
}

const strength = (r: number) => clamp(((r < 1 ? 1 / r : r) - 1.25) / 0.75);

export function mismatch(by: Vehicle, target: Vehicle) {
  const ma = massOf(by), mt = massOf(target);
  if (!(ma > 0 && mt > 0)) return 1;
  const ca = classOf(by, ma), ct = classOf(target, mt), r = ma / mt;
  return (ca < ct && r < 1) || (ca > ct && r > 1) ? r : 1;
}

export const CRUSH = 0.42;

export function scale(by: Vehicle, target: Vehicle) {
  const r = mismatch(by, target);
  if (r === 1) return 1;
  const s = (2 * r) / (1 + r);
  const f = r > 1 ? 1 + 0.6 * (s - 1) : classOf(by, massOf(by)) === TWO ? Math.max(0.05, s ** 1.5) : s ** 0.75;
  return 1 + (f - 1) * strength(r);
}

export function weighed(d: number, by: Vehicle, target: Vehicle) {
  const f = scale(by, target);
  if (f === 1) return d;
  return f < 1 ? d * f : Math.max(d, Math.min(d * f, Math.min(CRUSH, MOST * f)));
}

export const blameShare = (by: Vehicle, target: Vehicle) => Math.min(1, scale(by, target));

export function carried(by: Vehicle, target: Vehicle, excess: number, room: number, usual: number): number | null {
  const r = mismatch(by, target);
  if (r === 1) return null;
  const k = strength(r), share = r / (1 + r);
  if (k <= 0) return null;
  return Math.min(room, excess * (r < 1 ? usual + (share - usual) * k : Math.max(usual, share)));
}
