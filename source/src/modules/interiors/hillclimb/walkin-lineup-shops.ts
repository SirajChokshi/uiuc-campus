import type { XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import type { WayIn } from '../../signage/api.ts';
import type { HeroExit, HeroSpec } from '../hero-spec.ts';
import { levelOff } from './walkin-dh-seat2-hook.ts';

export function wayThrough(spec: HeroSpec, x: HeroExit): WayIn {
  const [fx, fz] = yawForward(x.at.yaw), [dx, dz] = yawForward(x.door.yaw), [ax, az] = x.at.at, y = x.at.y - spec.lift - levelOff(spec.origin, x.at.level);
  if (!(fx * dx + fz * dz > 0.7)) return { at: x.door.at, yaw: x.door.yaw, y, width: x.width, close: true };
  const out = (x.door.at[0] - ax) * fx + (x.door.at[1] - az) * fz, at: XZ = [ax + fx * out, az + fz * out];
  return { at, yaw: x.at.yaw, y, width: x.width, close: true };
}
