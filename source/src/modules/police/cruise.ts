import type { TrafficService } from '../traffic/api.ts';
import type { Vehicle } from '../vehicles/api.ts';
import type { Driver } from './driver.ts';

interface Cruiser { v: Vehicle; d: Driver; y: number; mode: string; repath: number; edge?: unknown }
interface State { on: boolean; retry: number; bar: number }

const state = new WeakMap<Cruiser, State>();

const calm = (c: Cruiser) => c.mode === 'patrol' || c.mode === 'leave';

function follow(c: Cruiser) {
  const { v, d } = c;
  d.x = v.position.x; d.z = v.position.z; d.yaw = v.yaw; d.speed = v.speed; c.y = v.position.y;
}

export function takeBack(c: Cruiser, t: TrafficService | undefined, rest = 0) {
  const s = state.get(c);
  if (!s?.on) return;
  follow(c);
  const speed = c.d.speed;
  t?.release(c.v);
  s.on = false; s.bar = rest; c.edge = undefined;
  if (c.v.driver === 'ai') {
    if (c.v.kinematic === false) { c.v.control(0, 0, 0); c.v.setKinematic(true); }
    c.v.place(c.d.x, c.y, c.d.z, c.d.yaw, speed);
  }
  c.d.recover(); c.d.setPath([]); c.d.steer = 0; c.d.speed = Math.max(0, speed);
  c.repath = 0;
}

export function joinTraffic(c: Cruiser, t: TrafficService | undefined) {
  if (!t?.cruise) return true;
  if (!t.cruise(c.v, true)) return false;
  state.set(c, { on: true, retry: 0, bar: 0 });
  follow(c);
  return true;
}

export function cruising(c: Cruiser, t: TrafficService | undefined, dt: number, waiting: boolean) {
  if (!t?.cruise) return false;
  let s = state.get(c);
  if (!s) state.set(c, (s = { on: false, retry: 0, bar: 0 }));
  if (s.on) {
    const info = c.v.driver === 'ai' ? t.info?.(c.v) : null;
    if (!info || c.v.kinematic === false) { takeBack(c, t, 4); return false; }
    if (!calm(c) || waiting || c.v.health <= 0 || c.v.siren) { takeBack(c, t); return false; }
    follow(c);
    const jammed = info.waiting === 'blocked' || info.waiting === 'none' || info.waiting === 'ped' || info.waiting === 'held';
    c.d.stuck = Math.abs(c.d.speed) > 0.5 ? 0 : c.d.stuck + dt * (jammed ? 0.4 : info.waiting === 'red' ? 0 : 0.2);
    return true;
  }
  if (!calm(c) || waiting || c.v.health <= 0 || c.d.shoved || c.d.speed < -0.1 || c.v.kinematic === false) return false;
  if ((s.bar -= dt) > 0 || (s.retry -= dt) > 0) return false;
  s.retry = 1;
  if (!t.cruise(c.v)) return false;
  s.on = true;
  follow(c);
  c.d.recover(); c.d.setPath([]); c.d.steer = 0;
  return true;
}
