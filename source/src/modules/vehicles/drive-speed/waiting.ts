import type { TrafficService } from '../../traffic/api.ts';
import type { Car } from '../vehicle.ts';

const CREEP = 1;

export function passable(o: Car, traffic?: Pick<TrafficService, 'driver'>) {
  if (o.spec?.two) return false;
  if (o.driver === 'none') return true;
  if (o.driver !== 'ai' || (o.owner !== 'traffic' && o.owner !== 'transit') || traffic?.driver?.(o)) return false;
  const u = o.chassis?.preVel;
  return Math.max(Math.abs(o.speed), u ? Math.hypot(u.x, u.z) : 0) < CREEP;
}
