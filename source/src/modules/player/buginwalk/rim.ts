
import { GROUP, type Physics } from '../../../core/physics.ts';
import { dipped, type Body } from '../body.ts';

const REACH = 0.6;
const RING = Array.from({ length: 8 }, (_, i) => [Math.cos((i * Math.PI) / 4) * REACH, Math.sin((i * Math.PI) / 4) * REACH]);
const STEP = 0.4;

interface Inside { building: { baseY: number }; interior: { floors?: readonly { y: number }[] } }

const indoors = (ph: Physics, c: Parameters<Physics['tagOf']>[0]) => { const k = ph.tagOf(c)?.kind; return k === 'interior' || k === 'home'; };

export function besideRim(ph: Physics, b: Body, inside: Inside, geo: { height(x: number, z: number): number }): boolean {
  const { x, y, z } = b.feet;
  let held: boolean | undefined;
  for (const [dx, dz] of RING) {
    const px = x + dx, pz = z + dz, t = geo.height(px, pz);
    if (t < y + 0.05) continue;
    if (held === undefined) {
      const f = b.floorAt(x, y + 0.2, z, 0.5, GROUP.static);
      held = !!f && indoors(ph, f.collider);
    }
    if (!held) return false;
    if (!dipped.get(ph)?.(px, y, pz) && !inside.interior.floors?.some((f) => inside.building.baseY + f.y < t - 0.05)) continue;
    const f = b.floorAt(px, Math.min(y + STEP, t - 0.05), pz, 2 * STEP, GROUP.static);
    if (f && f.ny > 0.64 && f.y > y - STEP && indoors(ph, f.collider)) return true;
  }
  return false;
}
