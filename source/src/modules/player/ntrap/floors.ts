import { yawForward } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Body } from '../body.ts';

const MOVED = 0.6;

export function floorSpot(ctx: Ctx, body: Body, from: V3, presses: number, yaw: number): V3 | null {
  const I = ctx.services.interiors;
  const at = (x?: number, z?: number): V3 | null => {
    const f = x === undefined ? I.freeSpot() : I.freeSpot([x, z!]);
    return f ? { x: f.at[0], y: f.y, z: f.at[1] } : null;
  };
  const off = (p: V3) => Math.hypot(p.x - from.x, p.z - from.z);
  const near = at();
  if (!near || off(near) >= MOVED) return near;

  const want = Math.min(1.5 + presses, 5), [fx, fz] = yawForward(yaw);
  let other: V3 | null = null;
  for (let i = 0; i < 12; i++) {
    const k = i % 2 ? (i + 1) / 2 : -i / 2, a = (k / 12) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    const p = at(from.x + (fx * c - fz * s) * want, from.z + (fz * c + fx * s) * want);
    if (!p || off(p) < MOVED || !body.free(p.x, p.y, p.z)) continue;
    if (body.clearLine({ x: from.x, y: from.y + 1.2, z: from.z }, { x: p.x, y: p.y + 1.2, z: p.z })) return p;
    other ??= p;
  }
  return other ?? near;
}
