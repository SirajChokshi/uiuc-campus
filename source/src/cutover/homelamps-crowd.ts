import type { Lamp } from '../modules/render/lamps.ts';
import { smooth } from '../modules/render/weather.ts';
import type { Any } from './api.ts';
import { lampKey, sceneryLamps } from './envlink-tap.ts';
import { STREET_LAMPS } from './homelamps-street.ts';



const R = 35, SPARSE = 0.15, DENSE = 0.45, MOST = 200;

const weight = (dx: number, dz: number, power: number) => {
  const d = Math.hypot(dx, dz);
  return d < R ? (1 - smooth(R / 2, R, d)) * Math.min(power, MOST) : 0;
};

export function streetPower(x: number, z: number, list: readonly number[] = STREET_LAMPS) {
  let sum = 0;
  for (let i = 0; i < list.length; i += 3) sum += weight(list[i] - x, list[i + 1] - z, list[i + 2]);
  return sum;
}

export function crowdWithStreet(pool: Any, list: readonly number[] = STREET_LAMPS): (l: Lamp) => void {
  const was = pool.crowding, fixed = pool.fixed(), street = new Map<string, number>();
  const at = (x: number, z: number) => `${x},${z}`;
  pool.crowding = function (x: number, z: number, r: number) {
    const more = r === R ? street.get(at(x, z)) : undefined;
    if (!more) return was.call(this, x, z, r);
    let sum = more;
    fixed.around(x, z, R, (l: Lamp) => {
      if (!sceneryLamps.has(lampKey(l.x, l.y, l.z))) sum += weight(l.x - x, l.z - z, l.power);
    });
    return smooth(SPARSE, DENSE, sum / (0.6 * R * R));
  };
  return (l) => {
    street.set(at(l.x, l.z), streetPower(l.x, l.z, list));
    l.rev = -1;
  };
}
