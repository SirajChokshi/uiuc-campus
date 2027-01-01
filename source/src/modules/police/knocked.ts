import { yawForward } from '../../core/geo.ts';
import type { GiveWay, Vehicle } from '../vehicles/api.ts';
import type { Driver } from './driver.ts';

interface Cruiser { v: Vehicle; d: Driver; y: number; mode: string; repath: number; cutting: boolean; pulling: boolean }
interface Knock { struck: boolean; t: number; calm: number; until: number }

export const yields = (hit: Parameters<GiveWay>[0], standing: boolean) =>
  hit.jolt >= (standing ? 2.5 : 4.5) && hit.closing >= (standing ? 5 : 7) && hit.struck >= 5 && hit.struck >= hit.striking;

const state = new WeakMap<Cruiser, Knock>();

export function knockable(c: Cruiser) {
  const k: Knock = { struck: false, t: 0, calm: 0, until: 0 };
  state.set(c, k);
  c.v.giveWay = (hit) => {
    if (c.v.driver !== 'ai' || !yields(hit, Math.abs(c.d.speed) < 2)) return false;
    k.struck = true; k.t = k.calm = 0; k.until = Math.min(3.2, 1.6 + hit.jolt * 0.12);
    return true;
  };
}

const follow = (c: Cruiser) => {
  const { v, d } = c, b = v.body;
  d.x = v.position.x; d.z = v.position.z; d.yaw = v.yaw; c.y = v.position.y;
  const l = b?.linvel(), [fx, fz] = yawForward(d.yaw);
  d.speed = l ? l.x * fx + l.z * fz : v.speed;
  return l ? Math.hypot(l.x, l.z) : 0;
};

export function reeling(c: Cruiser, dt: number): boolean {
  const k = state.get(c);
  if (!k?.struck) return false;
  const { v, d } = c;
  if (v.kinematic !== false || v.driver !== 'ai') { k.struck = false; return false; }
  k.t += dt;
  if (k.t - dt === 0) v.control(0, 0, 0.7);
  const sp = follow(c), spin = Math.abs(v.body?.angvel().y ?? 0), q = v.object.quaternion, up = 1 - 2 * (q.x * q.x + q.z * q.z);
  k.calm = sp < 2.5 && spin < 0.6 && !v.handling?.airborne ? k.calm + dt : 0;
  if (k.t < 0.6 || (k.calm < 0.25 && k.t < k.until) || (v.health <= 0 && k.t < 6) || (up < 0.7 && k.t < 4.5)) return true;
  k.struck = false;
  if (up < 0.7) { v.recover?.(); follow(c); }
  const keep = Math.max(0, d.speed);
  v.control(0, 0, 0);
  v.setKinematic(true);
  d.recover(); d.setPath([]); d.steer = 0;
  d.shove(0, 0.5);
  d.speed = keep;
  v.place(d.x, c.y, d.z, d.yaw, d.speed);
  c.repath = 0; c.cutting = c.pulling = false;
  return false;
}
