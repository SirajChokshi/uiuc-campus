import type { V3 } from '../../../core/physics.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { ROLLS, SPRAWLS } from '../ncarin2/dive.ts';
import { forceOf, HARD_FROM, type Contact } from '../tumble/choice.ts';
import type { Begin } from '../wipeout/index.ts';
import { allowsEjection } from '../wipeout/rules.ts';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const mix = (a: number, b: number, k: number) => a + (b - a) * k;

export const SAFE_FALL = 13, HARD_FALL = 18, LETHAL_FALL = 30;
export const fallDamage = (speed: number) => (speed > SAFE_FALL ? ((speed - SAFE_FALL) / (LETHAL_FALL - SAFE_FALL)) * 100 : 0);

export const LOSE_AFTER = 4, LOSE_TOTAL = 11, LOSE_LEFT = 5;

export const twoWheels = (v: Pick<Vehicle, 'kind'>) => v.kind === 'bike' || v.kind === 'scooter';
const blunt = (v: Pick<Vehicle, 'kind' | 'size'>) => v.kind === 'bus' || v.kind === 'truck' || v.kind === 'firetruck' || v.kind === 'ambulance' || v.size.z > 7;

const ROAMS = new Set(['bike_race', 'riddle_quest', 'orienteering_challenge', 'treasure_quest', 'errand_parcel', 'errand_books', 'sprint_chase', 'parcel_favor', 'item_search', 'friendly_sprint', 'ride_request', 'stoplight_challenge']);
const DOWN_FOR = 6;
export const allowsFall = (a: { kind: string } | null | undefined, left?: number) => !a || ((allowsEjection(a) || ROAMS.has(a.kind)) && !(left !== undefined && left < DOWN_FOR));

export function underWay<A extends { kind: string }>(S: { readonly active?: A | null } | null | undefined): A | null {
  if (!S?.active) return null;
  const G = S as { enRoute?: boolean; run?: { approach?: boolean } | null; travelling?: boolean };
  return (G.enRoute ?? (!!G.run?.approach && !G.travelling)) ? null : S.active;
}

export const SOAKS = 0.5;

export const tipOver = (dx: number, dz: number, w: number, twist = 0): V3 => ({ x: dz * w, y: twist, z: -dx * w });

export interface Start { begin: Begin; watch?: { dx: number; dz: number; side: number; strength: number; reach?: number }; land?: number;   shed?: { rate: number; to: number } }

const sideOf = (dx: number, dz: number, ox: number, oz: number) => (ox * -dz + oz * dx >= 0 ? 1 : -1);

export function struckStart(car: Vehicle, c: Contact, f: V3, mx: number, mz: number, speed: number): Start {
  const small = twoWheels(car), tall = blunt(car), force = forceOf(car, speed, c.edge);
  const hard = force >= HARD_FROM, k = clamp((force - 5) / 15, 0, 1), glance = clamp((c.edge - 0.55) / 0.5, 0, 1);
  const fx = -Math.sin(car.yaw), fz = -Math.cos(car.yaw), half = (car.size.x * Math.abs(c.ax * fx + c.az * fz) + car.size.z * Math.abs(fx * c.az - fz * c.ax)) / 2;
  const along = small ? clamp(speed * 0.25, 2, 4) : tall ? clamp(1.5 + speed * 0.4, 3, 9) : clamp(1 + speed * 0.34, 2.6, 8.5) * (1 - glance * 0.35);
  const aside = (small ? 1.3 : 1.2 + k * 1.8) + glance * (1 + k * 1.5);
  const lift = small ? 0.8 : tall ? 1.2 + k * 1.6 : mix(1.6, 5.2, k) * (1 - glance * 0.4);
  const vx = c.ax * along + c.ox * aside + mx * 0.3, vz = c.az * along + c.oz * aside + mz * 0.3, n = Math.hypot(vx, vz) || 1, dx = vx / n, dz = vz / n;
  const side = sideOf(c.ax, c.az, c.ox, c.oz);
  const twist = side * (0.5 + glance * 2.2 + k * 0.6) * (small ? 0.6 : 1);
  const swept = !small && !tall;

  const aloft = (lift + Math.sqrt(lift * lift + 2 * 13 * 0.7)) / 13;
  const w = swept ? -((1 - k * 0.6) / aloft) * (1 - glance * 0.3) : 1.4 + k * 0.6;
  const [tx, tz] = swept ? [c.ax, c.az] : [dx, dz];
  const hit = 1.4 + k * 0.8;
  return {
    land: hard ? 6 : Math.min(5.5, 3.2 + speed * 0.15),
    begin: {
      cause: 'struck', vehicle: car, style: hard || (swept && k > 0.25) ? 'flung' : 'trip',
      velocity: { x: vx, y: lift, z: vz }, spin: tipOver(tx, tz, w, twist),
      blow: { at: { x: f.x - c.ax * 0.15, y: f.y + (swept ? 0.5 : 1.05), z: f.z - c.az * 0.15 }, dv: { x: c.ax * hit, y: swept ? 0.5 : 0, z: c.az * hit } },
      avoid: { car, ax: c.ax, az: c.az, ox: c.ox, oz: c.oz, half: half + 0.9, push: along, seconds: 0.7 + k * 0.5 },
      ignore: car, ignoreFor: 0.25 + k * 0.35,
      least: 0.6, most: 1.45 + k * 0.85, brake: 11 + k * 2, rest: 0.1 + k * 0.25, rise: 0.85 + k * 0.15, voiced: false, dragged: false,
    },
    ...(hard && { watch: { dx, dz, side, strength: k * 0.8, reach: 3 + k * 6 } }),
  };
}

export const bailsLoose = (car: Pick<Vehicle, 'kind'>, speed: number) => twoWheels(car) || speed >= ROLLS;

export function bailStart(car: Vehicle, x: number, z: number, ox: number, oz: number): Start {
  const speed = Math.hypot(x, z), ax = x / speed, az = z / speed, small = twoWheels(car);
  const k = small ? clamp((speed - 8) / 10, 0, 1) : clamp((speed - ROLLS) / 16, 0, 1);
  const along = small ? clamp(speed * 0.6, 4.5, 9) : Math.min(speed * 0.9, 20), aside = small ? 1.8 : 4.5;
  const vx = ax * along + ox * aside, vz = az * along + oz * aside, n = Math.hypot(vx, vz), dx = vx / n, dz = vz / n;
  const side = sideOf(ax, az, ox, oz), sprawl = speed >= SPRAWLS;
  const hx = ax * 0.6 + ox * 0.8, hz = az * 0.6 + oz * 0.8;
  return {
    land: Math.min(speed, 12), ...(!small && { shed: { rate: 30, to: clamp(speed * 0.4, 5.5, 8.5) } }),
    begin: {
      cause: 'bailout', vehicle: car, style: sprawl ? 'dive' : 'flung',
      velocity: { x: vx, y: small ? 1.8 + k : 2.4 + k * 1.2, z: vz }, spin: tipOver(hx, hz, 2.6 + k * 0.6, -side * (1 + k * 1)),
      ignore: car, ignoreFor: 0.6,
      ...(!small && { avoid: { car, ax, az, ox, oz, half: car.size.x / 2 + 1, push: along, seconds: 0.8 } }),
      least: 0.6, most: 1.5 + k * 0.8, brake: 10 + k * 3, rest: sprawl ? 0.2 + k * 0.25 : 0.05, rise: 0.8 + k * 0.2, voiced: false, dragged: false,
    },
    ...(sprawl && { watch: { dx, dz, side, strength: k * 0.8, reach: 5 + k * 6 } }),
  };
}

export function dropStart(f: V3, speed: number, vx: number, vy: number, vz: number, fx: number, fz: number, air = 0): Start {
  const k = clamp((speed - HARD_FALL) / (LETHAL_FALL - HARD_FALL), 0, 1), sp = Math.hypot(vx, vz);
  const dx = sp > 1 ? vx / sp : fx, dz = sp > 1 ? vz / sp : fz;
  const carry = air ? Math.min(sp, 8) : clamp(sp * 0.6, 1.8, 5);
  return {
    begin: {
      cause: 'drop', style: 'drop', velocity: { x: dx * carry, y: air ? vy : -4 - k, z: dz * carry },
      spin: tipOver(dx, dz, air ? 0.8 + k * 0.4 : 2 + k * 0.6, 0.5),
      ...(!air && { blow: { at: { x: f.x, y: f.y + 0.3, z: f.z }, dv: { x: -dx * 0.8, y: 0.3, z: -dz * 0.8 } } }),
      least: 0.6 + air, most: 1.4 + k * 0.5 + air, brake: 9, rest: 0.3 + k * 0.3, rise: 1 + k * 0.15, voiced: false,
    },
  };
}

export function knockoutStart(at: V3, dx: number, dz: number, k: number, mx: number, mz: number, vy = 0): Start {
  const push = 0.6 + k * 1.4;
  return {
    begin: {
      cause: 'knockout', style: 'slump', velocity: { x: dx * push + mx * 0.5, y: vy || k * 0.4, z: dz * push + mz * 0.5 },
      spin: tipOver(dx, dz, 1 + k * 0.8, 0.4),
      ...(k > 0 && { blow: { at: { x: at.x, y: at.y, z: at.z }, dv: { x: dx * (1.2 + k * 1.6), y: 0, z: dz * (1.2 + k * 1.6) } } }),
      least: 0.8, most: 1.8, brake: 9, rest: 0, rise: 1,
    },
  };
}
