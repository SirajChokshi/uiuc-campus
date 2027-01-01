import type { Vehicle } from '../api.ts';
import type { Controls } from '../chassis.ts';

declare module '../api.ts' {
  interface Vehicle {
    creep?: number | null;
  }
}

export function park(v: Vehicle, k: Controls) {
  const want = v.creep;
  if (want === undefined || want === null) return;
  k.steer = 0; k.boost = k.handbrake = false;
  const dir = Math.sign(want), sp = v.speed * dir;
  if (!dir || sp > Math.abs(want) + 0.6) { k.throttle = 0; k.brake = dir ? 0.4 : 0.8; return; }
  k.brake = 0;
  k.throttle = sp < Math.abs(want) ? dir * 0.45 : 0;
}
