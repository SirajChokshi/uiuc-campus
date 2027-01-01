import { characterOf } from '../drive/balance.ts';
import { approach } from '../drive/tune.ts';
import { axlesOf, type Driven } from '../nheavy/burnout.ts';
import type { Car } from '../vehicle.ts';

const TURN = Math.PI * 2;
const around = (a: number) => ((a % TURN) + TURN) % TURN;
const held = new WeakMap<object, number>();
const HEAVY = new Set(['ambulance', 'truck', 'firetruck', 'bus']);

export function turnAxles(v: Car, dt: number) {
  const c = v.chassis;
  if (c) {
    const was = held.get(v) ?? 0, pull = !!v.ctl?.handbrake && v.driver !== 'none';
    const lock = approach(was, pull ? 1 : 0, dt * (pull ? 20 : 6));
    if (lock !== was) held.set(v, lock);
    const per = dt / v.model.wheelR, extra = c.launch * 8 * per;
    const burning = (c.arcade?.burnout?.spin ?? 0) > 0;
    let driven: Driven | null = null;
    if (extra > 0 && !burning) driven = HEAVY.has(v.kind) ? 'rear' : c.arcade?.burnout?.driven ?? characterOf(c.tune).drive;
    if (driven === 'rear') { const A = axlesOf(v)!; A.front = around(A.front - extra); }
    else if (driven === 'front') { const A = axlesOf(v)!; A.rear = around(A.rear - extra); }
    if (lock > 0) {
      const A = axlesOf(v)!, turned = v.speed * per + (driven === 'front' ? 0 : extra);
      A.rear = around(A.rear - turned * lock);
    }
  } else if (held.has(v)) held.delete(v);
  const A = axlesOf(v, false);
  v.rearSpin = A ? around(v.spin + A.rear) : v.spin;
}
