import { yawForward } from '../../core/geo.ts';
import type { V3 } from '../../core/physics.ts';
import { locate, type HeroExit, type HeroSpec } from './hero-spec.ts';

const PAST = 0.3, FAR = 8;
const SIDE = 1.5;
const RISE = 1, DROP = 3;

export function walkedOut(spec: HeroSpec, p: V3, floored: (x: number, y: number, z: number) => boolean): HeroExit | null {
  for (const e of spec.exits) {
    const dx = p.x - e.at.at[0], dz = p.z - e.at.at[1], up = p.y - Math.min(e.at.y, e.inside.y);
    if (up < -DROP || p.y > Math.max(e.at.y, e.inside.y) + RISE || Math.abs(dx) + Math.abs(dz) > 2 * FAR + e.width) continue;
    const [fx, fz] = yawForward(e.at.yaw);
    const back = (e.at.at[0] - e.inside.at[0]) * fx + (e.at.at[1] - e.inside.at[1]) * fz;
    if (back < 0.5) continue;
    const out = dx * fx + dz * fz;
    if (out < PAST || out > FAR || Math.abs(dz * fx - dx * fz) > e.width / 2 + SIDE + out) continue;
    if (locate(spec, p.x, p.y, p.z).r || locate(spec, p.x, e.at.y, p.z).r) continue;
    if (!floored(p.x, p.y, p.z)) return e;
  }
  return null;
}
