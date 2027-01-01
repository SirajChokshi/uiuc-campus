import type { Ctx } from '../../../../core/types.ts';
import type { DamageOpts } from '../../api.ts';
import type { Car } from '../../vehicle.ts';
import type { Cause } from './rules.ts';

export interface Watcher { watch(dt: number, cars: readonly Car[]): void }

export const link: { cause: Cause; book: Watcher | null } = { cause: 'crash', book: null };

interface Host { current?: Car | null; life?: { lives?: { get(v: Car): { rules?: DamageOpts | null } | undefined } } }
export const fleetOf = (ctx: Ctx | undefined) => ctx?.services?.vehicles as unknown as Host | undefined;

export function allowed(ctx: Ctx | undefined, v: Car) {
  const r = fleetOf(ctx)?.life?.lives?.get(v)?.rules;
  if (!r) return 1;
  const floor = r.floor ?? 0;
  if (floor >= 99.5) return 0;
  const room = floor > 80 ? Math.max(0.25, (100 - floor) / 20) : 1;
  return Math.min(1, Math.max(0, r.scale ?? 1)) * room;
}
