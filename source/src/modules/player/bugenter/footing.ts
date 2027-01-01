import { yawForward } from '../../../core/geo.ts';
import { GROUP, type V3 } from '../../../core/physics.ts';
import type { Body } from '../body.ts';

interface Walking { readonly entering: boolean; readonly phase: string; readonly at: V3;   readonly progress: number }

const FLOOR = GROUP.ground | GROUP.static;
const RANGE = 1;
const SETTLE = 0.2;

const held = new WeakMap<object, number>();

export function tread(body: Body, s: Walking, frame: V3 & { yaw: number }, dt: number): number {
  if (!s.entering || s.phase !== 'walk') return 0;
  const [fx, fz] = yawForward(frame.yaw), a = s.at, level = frame.y + a.y;
  const x = frame.x - fz * a.x - fx * a.z, z = frame.z + fx * a.x - fz * a.z;
  const was = held.get(s), up = was === undefined ? 0.8 : Math.max(was, 0) + 0.45;
  const f = body.floorAt(x, level + up, z, up + RANGE, FLOOR);
  let want = f ? Math.min(RANGE, f.y - level) : was ?? 0;
  const left = -s.progress;
  if (left < SETTLE) want *= Math.max(0, left / SETTLE);
  const lift = was === undefined ? want : was + (want - was) * (1 - Math.exp(-18 * dt));
  held.set(s, lift);
  return lift;
}
