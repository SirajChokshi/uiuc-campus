import type { Borrowable } from '../../../core/peaceful-borrow/borrow.ts';
import { ridersWatchShown } from '../../vehicles/peaceful-riders/shown.ts';
import type { Vehicle } from '../../vehicles/api.ts';

let live: ReadonlyMap<Vehicle, unknown> | null = null;

export function ridersWatchBuses(m: ReadonlyMap<Vehicle, unknown>) { live = m; }

ridersWatchShown((v: Borrowable) => v.driver !== 'player' && !!live?.has(v as Vehicle));
