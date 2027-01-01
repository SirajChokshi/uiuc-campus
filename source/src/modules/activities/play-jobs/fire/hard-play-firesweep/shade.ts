import type { XZ } from '../../../../../core/data.ts';
import type { TreeInfo } from '../../../../nature/api.ts';
import type { Sites } from '../../../sites.ts';
import type { Place } from '../api.ts';
import { liveOf, safely } from '../scout/ground.ts';

const TURNS = [0, 0.5, -0.5, 1, -1];

function crosses(t: TreeInfo, eye: XZ, to: XZ) {
  const dx = to[0] - eye[0], dz = to[1] - eye[1], L2 = dx * dx + dz * dz || 1;
  const u = Math.max(0, Math.min(1, ((t.x - eye[0]) * dx + (t.z - eye[1]) * dz) / L2));
  const h = 7 - 5.5 * u;
  return h > (t.evergreen ? 0.3 : 2) && h < t.height && Math.hypot(eye[0] + dx * u - t.x, eye[1] + dz * u - t.z) < t.radius * 0.8;
}

export function shade(sites: Sites, p: Place): number {
  const nature = liveOf(sites)?.nature;
  if (!nature?.treesNear) return 0;
  const to = p.center, from = p.stop.center;
  let dx = from[0] - to[0], dz = from[1] - to[1], L = Math.hypot(dx, dz);
  if (p.facade) [dx, dz] = p.facade.out;
  else if (L < 1) return 0;
  else { dx /= L; dz /= L; }
  const far = Math.max(14, Math.min(26, L + 6));
  const trees = safely(() => nature.treesNear(to[0], to[1], far + 12), [] as TreeInfo[]).filter((t) => t.height > 4);
  if (!trees.length) return 0;
  let hid = 0;
  for (const a of TURNS) {
    const c = Math.cos(a), s = Math.sin(a), eye: XZ = [to[0] + (dx * c - dz * s) * far, to[1] + (dx * s + dz * c) * far];
    if (trees.some((t) => crosses(t, eye, to))) hid++;
  }
  return hid / TURNS.length;
}

export const overgrown = (sites: Sites, p: Place) => shade(sites, p) >= 0.6;
