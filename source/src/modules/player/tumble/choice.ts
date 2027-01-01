import { wrapAngle, yawForward, yawFromDir } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Anim, TumbleWay } from '../../characters/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';

export type Way = TumbleWay;
const WAYS: readonly Way[] = ['forward', 'left', 'back', 'right'];
const QUARTER = Math.PI / 2;

export function chooseWay(yaw: number, dx: number, dz: number): { way: Way; off: number } {
  const rel = wrapAngle(yawFromDir(dx, dz) - yaw), i = Math.round(rel / QUARTER);
  return { way: WAYS[(i + 4) % 4], off: wrapAngle(rel - i * QUARTER) };
}

export const clipsFor = (way: Way): Record<'fall' | 'rise' | 'hard' | 'hardUp' | 'wobble', Anim> =>
  ({ fall: `tumble_${way}`, rise: `tumble_${way}_up`, hard: `tumble_${way}_hard`, hardUp: `tumble_${way}_hard_up`, wobble: `wobble_${way}` });

export const HARD_FROM = 11;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export interface Contact { ax: number; az: number; ox: number; oz: number; speed: number; edge: number; exit: number; ahead: number }

export function contact(car: Vehicle, f: V3): Contact {
  const [fx, fz] = yawForward(car.yaw), dir = car.speed < 0 ? -1 : 1;
  let speed = Math.abs(car.speed), ax = fx * dir, az = fz * dir;
  if (car.body?.isValid() && car.body.isDynamic()) {
    const l = car.body.linvel(), v = Math.hypot(l.x, l.z);
    if (v > 1) { speed = v; ax = l.x / v; az = l.z / v; }
  }
  const dx = f.x - car.position.x, dz = f.z - car.position.z;
  const len = Math.abs(ax * fx + az * fz), wid = Math.abs(fx * az - fz * ax);
  const hl = (car.size.z * len + car.size.x * wid) / 2, hw = (car.size.x * len + car.size.z * wid) / 2;
  const rx = -az, rz = ax, side = dx * rx + dz * rz, out = side >= 0 ? 1 : -1;
  return {
    ax, az, ox: rx * out, oz: rz * out, speed, edge: clamp(Math.abs(side) / hw, 0, 1.2),
    exit: hw + 0.4 - Math.abs(side), ahead: dx * ax + dz * az - hl,
  };
}

export const otherSide = (c: Contact): Contact => ({ ...c, ox: -c.ox, oz: -c.oz });

export function pushOf(c: Contact, knock = false): [number, number] {
  const edge = Math.min(1, c.edge), aside = knock ? 0.6 + 0.5 * edge : 0.2 + 0.75 * edge ** 2, x = c.ax + c.ox * aside, z = c.az + c.oz * aside, n = Math.hypot(x, z);
  return [x / n, z / n];
}

export const SLIDE = 0.55;
export const slideLeft = (u: number) => (u >= 1 ? 0 : 1 - Math.max(0, u) ** (SLIDE / (1 - SLIDE)));

export const CARRY_TIME = 1.53, CARRY = 0.55 * 0.925 + (0.98 * 0.75) / 2;
export function carryLeft(t: number) {
  if (t < 0.55) return 1 - (0.15 * t) / 0.55;
  return t >= CARRY_TIME ? 0 : 0.75 * (1 - (t - 0.55) / 0.98);
}

export interface Plan { hard: boolean; v0: number; slide: number; rest: number }

export const forceOf = (car: Vehicle, speed: number, edge: number) => speed * (car.kind === 'bike' || car.kind === 'scooter' ? 0.6 : 1) * (1 - 0.3 * clamp((edge - 0.8) / 0.4, 0, 1));

export function planFor(knock: boolean, speed: number, hard = knock && speed >= HARD_FROM): Plan {
  if (hard) {
    const k = clamp((speed - HARD_FROM) / 9, 0, 1), far = 5 + 2.4 * k;
    return { hard, v0: far / CARRY, slide: CARRY_TIME, rest: 0.15 + 0.3 * k };
  }
  const slide = knock ? 0.62 : 0.55, far = knock ? clamp(1.1 + (speed - 5) * 0.2, 1.1, 2.3) : clamp(0.55 + speed * 0.07, 0.65, 0.95);
  return { hard: false, v0: far / (slide * SLIDE), slide, rest: knock ? clamp(0.05 + (speed - 6) * 0.03, 0.05, 0.2) : 0 };
}

const BRUSH = 1.8;
export function brush(car: Vehicle, f: V3) {
  if (car.kind === 'bike' || car.kind === 'scooter') return null;
  const dy = f.y - car.position.y;
  if (Math.abs(f.x - car.position.x) > 12 || Math.abs(f.z - car.position.z) > 12 || dy < -1.5 || dy > car.size.y - 0.3) return null;
  const c = contact(car, f);
  if (c.speed < BRUSH || c.speed >= 3.5 || c.exit < 0.15 || c.ahead > 0.45) return null;
  if (c.ahead < -1) return null;
  const [x, z] = pushOf(c);
  return { knock: false, vx: x * c.speed, vy: 0, vz: z * c.speed, damage: 0, down: 0, spin: 0 };
}
