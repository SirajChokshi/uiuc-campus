import type { Road } from '../../../../core/data.ts';
import type { Geo } from '../../../../core/geo.ts';

const street = (r: Road) => (r.kind === 'primary' || r.kind === 'secondary' || r.kind === 'tertiary' || r.kind === 'residential') && !r.tunnel && !r.tags?.junction;

export function oncoming(geo: Pick<Geo, 'roadsNear'>, x: number, z: number, ux: number, uz: number) {
  const hits = geo.roadsNear(x, z, 14, street);
  let found = false;
  for (const h of hits) {
    const r = h.road, half = r.width / 2;
    if (h.dist > half - 0.3) continue;
    const dot = ux * h.dx + uz * h.dz;
    if (Math.abs(dot) < 0.85) return false;
    if (r.oneway) {
      if (dot > 0) return false;
      found = true; continue;
    }
    if (r.width < 7) return false;
    const left = -((x - h.x) * -uz + (z - h.z) * ux);
    const t = r.tags ?? {}, f = Number(t['lanes:forward']) || 0, b = Number(t['lanes:backward']) || 0;
    const shared = Number(t['lanes:both_ways']) > 0 || r.lanes % 2 === 1 ? 1.8 : 0;
    const skew = f && b && f !== b ? 3.3 * Math.max(0, dot > 0 ? f - b : b - f) * 0.5 : 0;
    if (left < 1.1 + shared + skew) return false;
    found = true;
  }
  return found;
}
