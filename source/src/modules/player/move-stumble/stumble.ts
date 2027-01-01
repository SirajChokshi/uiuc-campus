import { yawForward } from '../../../core/geo.ts';
import { GROUP, type Physics, type V3 } from '../../../core/physics.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Impact } from '../moves/impact.ts';
import { contact, otherSide, type Contact } from '../tumble/choice.ts';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const smooth = (a: number, b: number, v: number) => { const u = clamp((v - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
const twoWheels = (car: Vehicle) => car.kind === 'bike' || car.kind === 'scooter';

const IN_THE_WAY = GROUP.static | GROUP.vehicle | GROUP.prop | GROUP.resting;
const LOOK = 4;

function halfWidth(car: Vehicle, k: Contact) {
  const [fx, fz] = yawForward(car.yaw);
  return (car.size.x * Math.abs(k.ax * fx + k.az * fz) + car.size.z * Math.abs(fx * k.az - fz * k.ax)) / 2;
}

const clearOf = (exit: number, small: boolean) => Math.max(0, exit - (small ? -0.08 : 0.04));

function openSpace(ph: Pick<Physics, 'raycast'> | undefined, car: Vehicle, f: V3, dx: number, dz: number) {
  const skip = car.body?.isValid() ? car.body : undefined;
  return ph?.raycast({ x: f.x, y: f.y + 0.6, z: f.z }, { x: dx, y: 0, z: dz }, LOOK, IN_THE_WAY, skip)?.dist ?? LOOK;
}

function wayOut(ph: Pick<Physics, 'raycast'> | undefined, car: Vehicle, k: Contact, f: V3) {
  const room = (dx: number, dz: number) => Math.max(0, openSpace(ph, car, f, dx, dz) - 0.3);
  const near = room(k.ox, k.oz), ahead = room(k.ax, k.az);
  if (near >= clearOf(k.exit, twoWheels(car)) || k.edge > 0.7 || k.ahead < -0.3) return { k, room: near, ahead };
  const far = { ...otherSide(k), exit: 2 * (halfWidth(car, k) + 0.4) - k.exit, edge: 0 };
  const other = room(far.ox, far.oz);
  return other >= clearOf(far.exit, twoWheels(car)) ? { k: far, room: other, ahead } : { k, room: near, ahead };
}

const paceLeft = (u: number) => (u >= 1 ? 0 : 1 - Math.max(0, u) ** 2);
const AREA = 2 / 3;
const TOP = 4.6, MOST = 5.6;

export class Stumble {
  readonly from: Contact;
  readonly dx: number; readonly dz: number;
  readonly along: number; readonly aside: number; readonly time: number;
  private car: Vehicle; private ax: number; private az: number; private ox: number; private oz: number;
  private speed: number; private small: boolean; private least: number; private width: number; private shut: boolean;
  private carry = 0; private hurry = 0; private ease = 1;

  constructor(car: Vehicle, k: Contact, speed: number, room = LOOK, ahead = LOOK) {
    this.car = car; this.from = k; this.ax = k.ax; this.az = k.az; this.ox = k.ox; this.oz = k.oz; this.speed = speed;
    this.width = 2 * (halfWidth(car, k) + 0.4);
    const small = (this.small = twoWheels(car)), need = clearOf(k.exit, small);
    this.shut = room < need;
    const far = small ? clamp(0.45 + speed * 0.04, 0.55, 0.85) : clamp(0.55 + speed * 0.07, 0.65, 0.95);
    const glance = Math.max(smooth(0.55, 1.15, k.edge), smooth(0, -0.6, k.ahead));
    const aside = Math.min(Math.max(need, far * (small ? 0.8 : 0.35 + 0.45 * glance)), room);
    let along = far * (small ? 0.8 - 0.35 * glance : 1 - 0.5 * glance);
    const time = small ? clamp(0.62 - speed * 0.03, 0.36, 0.5) : 0.6;
    if (!small && need > 0.15) {
      const gap = Math.max(0, k.ahead - 0.3);
      along = Math.max(along, Math.min(1.35, (speed * time * 0.65 - gap) * smooth(0.15, 0.7, need)));
    }
    along = Math.min(along, Math.max(0.1, ahead));
    const len = Math.hypot(along, aside);
    this.along = along; this.aside = aside;
    this.time = Math.max(time, Math.min(0.72, len / (AREA * TOP)));
    this.least = aside > 0 ? Math.min(1, (far * 0.5) / aside) : 1;
    this.dx = (k.ax * along + k.ox * aside) / len; this.dz = (k.az * along + k.oz * aside) / len;
  }

  drive(vel: V3, f: V3, t: number, dt: number, keep: number) {
    const k = contact(this.car, f), rate = (paceLeft(t / this.time) / (AREA * this.time)) * (this.small ? 1 : 0.55 + 0.45 * Math.min(1, t / 0.06));
    const stopped = !this.small && k.speed < this.speed * 0.5 && k.ahead > 0.4;
    this.ease = clamp(this.ease + (stopped ? -4 : 4) * dt, this.least, 1);
    const along = this.along * rate * keep * (0.4 + 0.6 * this.ease), aside = this.aside * rate * this.ease * keep;

    const exit = k.ox * this.ox + k.oz * this.oz >= 0 ? k.exit : this.width - k.exit, left = clearOf(exit, this.small);
    let carry = 0, hurry = 0;
    if (left > 0.03 && k.speed > 0.5 && k.ax * this.ax + k.az * this.az > 0.5 && k.ahead > (this.small ? -1.2 : -0.4) && k.ahead < 0.9 && t < 0.65) {
      const closing = Math.max(0.1, k.speed - along), until = Math.max(0, k.ahead - 0.28) / closing;
      if (until * aside < left) {
        if (!this.shut) hurry = Math.max(0, Math.min(this.small ? 4.8 : 3.6, left / (until + 0.1)) - aside);
        if (k.ahead > -0.15 && left > 0.25) carry = clamp(k.speed - along, 0, this.small ? 1.5 : 2.5) * (1 - smooth(0.3, 0.55, k.ahead));
      }
    }
    this.carry += clamp(carry - this.carry, -14 * dt, 30 * dt);
    this.hurry += clamp(hurry - this.hurry, -14 * dt, (this.small ? 90 : 40) * dt);
    const o = Math.min(MOST, aside + this.hurry), a = Math.min(along + this.carry, Math.sqrt(MOST * MOST - o * o));
    vel.x = this.ax * a + this.ox * o; vel.z = this.az * a + this.oz * o;
  }
}

export function stumbleFor(ph: Pick<Physics, 'raycast'> | undefined, car: Vehicle, k: Contact, speed: number, f: V3) {
  const w = wayOut(ph, car, k, f);
  return new Stumble(car, w.k, speed, w.room, w.ahead);
}

const AGAIN = 2.5;

export class OncePerPass {
  private car: Vehicle | null = null;
  private at = -Infinity;

  took(car: Vehicle, now: number) { this.car = car; this.at = now; }

  pass(car: Vehicle, f: V3, hit: Impact | null, now: number): Impact | null {
    if (!hit || hit.knock || car !== this.car || now - this.at > AGAIN || now < this.at) return hit;
    const k = contact(car, f);
    if (k.ahead > 0 && k.edge < 0.8) return hit;
    this.at = now;
    return null;
  }
}
