import type { Chassis } from '../chassis.ts';
import { characterOf } from '../drive/balance.ts';
import { clamp, follow, ramp } from '../drive/tune.ts';
import type { Springs } from '../drive3c/springs.ts';

export class Laden {
  pitch = 0; heave = 0;
  squat = 1; rate = 1; pass = 1;
  load = 0;
  private gas = 0; private slow = 0; private readonly nod: number;

  constructor(c: Chassis) {
    const K = characterOf(c.tune), rear = K.swing > 0;
    this.squat = rear ? 1.08 : 0.95;
    this.nod = rear ? 0.165 : 0.24;
  }

  step(dt: number, c: Chassis, k: Springs, roll: number, dive: number) {
    const on = c.grounded > 0 && c.speed > 3;
    const gas = on ? clamp(c.power ?? 0, 0, 1) : 0;
    this.gas = follow(this.gas, gas, 6, dt);
    this.slow = follow(this.slow, this.gas, this.gas > this.slow ? 3 : 1.6, dt);
    const moving = on ? ramp(c.speed, 5, 14) : 0;
    const lift = clamp((this.slow - this.gas) * 1.8, 0, 1) * moving * (c.braking ? 0 : 1);
    this.pitch = -k.dive * this.nod * lift * (1 + 0.4 * roll);

    this.load = follow(this.load, on ? clamp(Math.hypot(roll, dive + lift * 0.3), 0, 1.3) : 0, 8, dt);
    this.rate = 1 + 0.12 * ramp(this.load, 0.5, 1.2);
    this.heave = -k.maxSink * 0.18 * k.sink * ramp(this.load, 0.3, 1.2);
    this.pass = 1 + 0.5 * ramp(this.load, 0.3, 1);
  }
}

const all = new WeakMap<Chassis, Laden>();
export function ladenOf(c: Chassis) {
  let l = all.get(c);
  if (!l) all.set(c, (l = new Laden(c)));
  return l;
}
