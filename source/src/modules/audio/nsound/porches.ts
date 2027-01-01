import type { Building, Road, XZ } from '../../../core/data.ts';
import type { Geo } from '../../../core/geo.ts';
import { smoothstep } from '../dsp.ts';

const isThrough = (r: Road) => !!r.tunnel || (r.tags?.covered === 'yes' && !r.bridge && r.tags.indoor !== 'yes');

function inset(r: XZ[], x: number, z: number) {
  let best = Infinity, [ax, az] = r[r.length - 1];
  for (const [bx, bz] of r) {
    const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz, t = l2 > 0 ? Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / l2)) : 0;
    best = Math.min(best, Math.hypot(ax + dx * t - x, az + dz * t - z));
    ax = bx; az = bz;
  }
  return best;
}

export function coverUnder(geo: Geo, b: Building, x: number, z: number) {
  if (b.kind === 'canopy') return 0.25;
  if (b.kind === 'parking' || b.openings?.some((o) => o.kind === 'passage') || geo.nearestRoad(x, z, 6, isThrough)) return 1;
  return 0.2 + 0.6 * smoothstep(2, 8, inset(b.polygon[0], x, z));
}

export const droneOf = (cover: number) => smoothstep(0.4, 1, cover) * 0.8;
export const UNDERPASS = 0.5;
