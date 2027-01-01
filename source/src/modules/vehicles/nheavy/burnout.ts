import type { Ctx } from '../../../core/types.ts';
import type { Chassis } from '../chassis.ts';
import { characterOf } from '../drive/balance.ts';
import { approach, clamp, follow, ramp } from '../drive/tune.ts';
import type { Car } from '../vehicle.ts';

export type Driven = 'front' | 'rear' | 'all';

export function drivenBy(listed: unknown, fallback: Driven): Driven {
  const d = String(listed ?? '').toUpperCase();
  return d === 'FWD' ? 'front' : d === 'RWD' ? 'rear' : d === 'AWD' || d === '4WD' ? 'all' : fallback;
}

const CREEP = 0.6;

export class Burnout {
  gas = 0; brake = 0;
  driven: Driven | null = null;
  on = false;
  spin = 0;
  swing = 0;
  private asked = 0; private age = 0;

  reset() { this.on = false; this.spin = this.swing = this.asked = this.age = 0; }

  step(dt: number, v: number, able: boolean, steer: number) {
    const both = able && this.gas > 0.5 && this.brake > 0.4;
    this.asked = both && (this.on || Math.abs(v) < 1.5) ? this.asked + dt : 0;
    this.on = this.asked > 0.08 && Math.abs(v) < 4;
    this.age = this.on ? this.age + dt : 0;
    const want = this.on ? 0.55 + 0.45 * ramp(this.gas, 0.5, 0.95) : 0;
    this.spin = approach(this.spin, want, dt * (this.on ? 6 : this.gas > 0.5 && able ? 1.4 : 5));
    const loose = this.driven === 'front' ? 0.25 : this.driven === 'all' ? 0.35 : 0.9;
    this.swing = follow(this.swing, this.on ? clamp(steer, -1, 1) * loose * this.spin : 0, 4, dt);
    return this.on;
  }

  creep(v: number, dt: number) { return clamp((CREEP * ramp(this.age, 0, 0.6) - v) / dt, -10, 3); }
}

export function pedals(ctx: Ctx, v: Car, c: Chassis) {
  const B = c.arcade?.burnout, inp = ctx.input;
  if (!B || !inp?.value) return;
  const free = !(v.ctl.brake > 0) && ctx.services?.player?.mode === 'drive';
  B.gas = free ? inp.value('forward') : 0;
  B.brake = free ? inp.value('back') : 0;
  B.driven ??= drivenBy(ctx.assets?.entries.get(v.model?.key)?.extra?.drivetrain, characterOf(c.tune).drive);
}

const TURN = Math.PI * 2;
const axles = new WeakMap<object, { front: number; rear: number }>();
export const LEAD_STEPS = 1024, LEAD_BLOCK = 16;
const around = (a: number) => ((a % TURN) + TURN) % TURN;

export function packSpin(rear: number, lead: number) {
  const q = 1 + (Math.round((around(lead) / TURN) * LEAD_STEPS) % LEAD_STEPS);
  return q * LEAD_BLOCK + around(rear);
}
export function axlesOf(v: object, make = true) {
  let A = axles.get(v);
  if (!A && make) axles.set(v, (A = { front: 0, rear: 0 }));
  return A;
}
export function shownSpin(v: { spin: number }) {
  const A = axles.get(v);
  return A ? packSpin(v.spin + A.rear, A.front - A.rear) : v.spin;
}

export function burn(v: Car, c: Chassis, dt: number) {
  const B = c.arcade?.burnout;
  if (!B || !(B.spin > 0) || !(dt > 0)) return;
  v.slip = Math.max(v.slip, B.spin);
  if (B.driven === 'all') return;
  let A = axles.get(v);
  if (!A) axles.set(v, (A = { front: 0, rear: 0 }));
  const extra = (c.launch * 8 * dt) / v.model.wheelR;
  const [spun, held] = B.driven === 'rear' ? (['rear', 'front'] as const) : (['front', 'rear'] as const);
  A[spun] = around(A[spun] + extra * 0.5); A[held] = around(A[held] - extra);
}
