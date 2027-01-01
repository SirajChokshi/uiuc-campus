import type { Ctx } from '../../../core/types.ts';
import { borrowed, borrowing } from '../../../core/peaceful-borrow/borrow.ts';
import { borrows, mayDrive } from '../peaceful-entry/keys.ts';
import type { Car } from '../vehicle.ts';

const OPEN = new Set(['vehicles', 'traffic', 'police', 'transit', 'responders', 'cabby']);

export const borrowable = (v: Car) => borrowing() && (borrowed(v) ? mayDrive(v) : borrows(v));

export const keptBorrow = (v: object | null | undefined) => borrowed(v);

export const emptyDriven = (v: Car) => v.driver === 'ai' && !!v.unoccupied && borrows(v);

export const stillFree = (v: Car) => !borrowing() || mayDrive(v);

export function keepBorrow(v: Car, host: object) {
  if (!borrowing()) return;
  const fleet = host as { current?: unknown; ctx?: Ctx };
  let enterable = v.enterable, driver = v.driver;
  Object.defineProperty(v, 'enterable', {
    configurable: true, enumerable: true,
    get: () => enterable || (OPEN.has(v.owner) && borrows(v)),
    set: (e: boolean) => { enterable = e; },
  });
  Object.defineProperty(v, 'driver', {
    configurable: true, enumerable: true,
    get: () => driver,
    set: (d: Car['driver']) => {
      if (d !== 'player' && driver === 'player' && borrowed(v) && fleet.current === v && !fleet.ctx?.services.activities?.active) return;
      driver = d;
    },
  });
}
