import { GROUP, type Physics } from '../../../../core/physics.ts';
import type { Ground } from '../../live.ts';

const REACH = 0.45;
const UNDER = 0.05;

export function pastOverhang(probe: Ground, physics: Pick<Physics, 'raycast'>, built: () => boolean): Ground {
  const from = { x: 0, y: 0, z: 0 }, down = { x: 0, y: -1, z: 0 };
  return (x, y, z, out) => {
    if (!probe(x, y, z, out)) return false;
    if (out.y - y < UNDER || !built()) return true;
    from.x = x; from.y = y + REACH; from.z = z;
    if (physics.raycast(from, down, REACH * 2, GROUP.static)?.tag?.kind !== 'interior_floor') return true;
    const hit = physics.raycast(from, down, REACH * 2, GROUP.ground);
    if (!hit || hit.normal.y < 0.6) return false;
    out.y = hit.point.y; out.nx = hit.normal.x; out.ny = hit.normal.y; out.nz = hit.normal.z;
    return true;
  };
}
