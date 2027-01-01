import type { Borrowable } from '../../../core/peaceful-borrow/borrow.ts';
import { ridersWatchShown } from '../../vehicles/peaceful-riders/shown.ts';

interface Cruiser { v: object; crew?: number }
interface Force { cars: readonly Cruiser[]; boarding?: { moves?: Map<object, { car?: Cruiser; tell?: unknown; t?: number }> } }
interface Bikes { riders?: readonly { v: object; on?: boolean }[] }

let force: Force | null = null;

export function ridersWatchForce(f: object) { force = f as Force; }

export function ridersCrewInside(v: object) {
  if (!force) return false;
  for (const c of force.cars) {
    if (c.v !== v) continue;
    if ((c.crew ?? 0) > 0) return true;
    const moves = force.boarding?.moves;
    if (moves) for (const m of moves.values()) if (m.car === c && m.tell) return true;
    return false;
  }
  const bikes = (force as { tac?: { bikes?: Bikes } }).tac?.bikes?.riders;
  if (bikes) for (const r of bikes) if (r.v === v && r.on) return true;
  return false;
}

ridersWatchShown((v: Borrowable) => v.driver !== 'player' && ridersCrewInside(v));
