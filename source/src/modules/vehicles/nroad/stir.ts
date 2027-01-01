import { clamp, ramp } from '../drive/tune.ts';
import type { Springs } from '../drive3c/springs.ts';
import type { Offroad } from './offroad.ts';

export const stirred = { heave: 0, pitch: 0, roll: 0 };
const gone = new WeakMap<Offroad, number>();

const swell = (x: number, s: number) => 0.55 * Math.sin(x + s) + 0.3 * Math.sin(x * 1.73 + s * 2.1) + 0.15 * Math.sin(x * 2.91 + s * 0.7);

export function stir(O: Offroad | undefined, k: Springs, speed: number, dt: number) {
  stirred.heave = stirred.pitch = stirred.roll = 0;
  if (!O) return stirred;
  const sag = speed >= 0 ? clamp(O.slopes.across * 0.12, -0.3 * k.roll, 0.3 * k.roll) * ramp(Math.abs(O.slopes.across), 0.04, 0.12) : 0;
  stirred.roll = sag;
  if (O.stir <= 0) return stirred;
  const v = Math.abs(speed), a = O.stir * ramp(v, 3, 14);
  const x = ((gone.get(O) ?? 0) + (Math.min(v / O.wave, 1.8) * 2 * Math.PI * dt)) % (200 * Math.PI);
  gone.set(O, x);
  stirred.heave = swell(x, 0) * 0.012 * a * k.sink;
  stirred.pitch = swell(x, 1.3) * 0.12 * a * k.dive;
  stirred.roll = sag + swell(x * 0.8, 2.9) * 0.14 * a * k.roll;
  return stirred;
}
