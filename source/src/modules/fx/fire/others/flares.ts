import type { Ctx } from '../../../../core/types.ts';
import { fireOf, type Fire, type FirePatch } from '../api.ts';
import { otherPatches, shapeOf } from './kinds.ts';
import { otherFire } from './light.ts';

interface Stick { kind: string; x: number; y: number; z: number; yaw: number }
interface Row { fire: Fire; x: number; y: number; z: number; was: number[] }

const TIP = -0.2, UP = 0.08, SPIT = { x: -0.75, y: 0.66, z: 0 };
const SHAPE = shapeOf('flare', { width: 0.05, length: 0.05, height: 0.4 });
const rows = new WeakMap<object, Row>();

export function roadFlares(ctx: Ctx, owner: object, list: readonly Stick[]) {
  const fire = fireOf(ctx);
  if (!fire) return false;
  let r = rows.get(owner);
  const now: number[] = [];
  for (const o of list) if (o.kind === 'flare') now.push(o.x, o.y, o.z, o.yaw);
  if (!now.length) { r?.fire.stop(); rows.delete(owner); return true; }
  const moved = !r || r.was.length !== now.length || now.some((v, i) => Math.abs(v - r!.was[i]) > 0.01);
  if (r?.fire.burning && !moved) { r.fire.keep(); return true; }
  const x = r?.fire.burning ? r.x : now[0], y = r?.fire.burning ? r.y : now[1], z = r?.fire.burning ? r.z : now[2];
  const base = otherPatches('flare', SHAPE)[0], patches: FirePatch[] = [];
  for (let i = 0; i < now.length; i += 4) {
    const c = Math.cos(now[i + 3]), s = Math.sin(now[i + 3]);
    patches.push({ ...base, at: { x: now[i] + TIP * c - x, y: now[i + 1] + UP - y, z: now[i + 2] - TIP * s - z }, out: { x: SPIT.x * c, y: SPIT.y, z: -SPIT.x * s }, smoke: 0.6 });
  }
  if (r?.fire.burning) { r.fire.reshape(patches); r.fire.keep(); r.was = now; return true; }
  const f = otherFire(fire, 'flare', { x, y, z }, SHAPE, { owner, patches, lease: 0.3, light: 0, floor: y });
  rows.set(owner, (r = { fire: f, x, y, z, was: now }));
  return true;
}
