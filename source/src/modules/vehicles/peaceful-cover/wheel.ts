import { manned } from '../bugseat/shaken.ts';
import { isOwn, mayDrive, theftAllowed } from '../peaceful-entry/keys.ts';
import type { Vehicle } from '../api.ts';
import type { Car } from '../vehicle.ts';

export function coverMayWalk(v: Vehicle | Car) {
  if (theftAllowed()) return true;
  const c = v as Car;
  if (c.driver === 'player' || isOwn(c)) return mayDrive(c);
  if (!mayDrive(c)) return false;
  return c.driver !== 'none' || !manned(c);
}
