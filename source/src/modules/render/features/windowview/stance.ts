import type { Polygon } from '../../../../core/data.ts';
import { inPolygon } from '../../../../core/geo.ts';
import type { WindowView } from '../../api.ts';
import { outline } from './edge.ts';
import { REACH } from './model.ts';

type Span = Omit<WindowView, 'near'>;
export interface Ground { span: Span; edges: [number, number, number, number][] }

export const STRIDE: [number, number] = [0, 0.8];
export const GIRTH = 0.9, STATURE = 2.3;

export const groundOf = (v: WindowView): Ground[] => [v, ...(v.near ?? [])].slice(0, 3).map((span) => ({ span, edges: outline(span.rooms) }));

const inside = (rooms: Polygon[], x: number, z: number) => rooms.some((r) => inPolygon(r, x, z));

export function clearance(ground: Ground[], x: number, y: number, z: number) {
  let best = REACH;
  for (const { span, edges } of ground) {
    if (y + 1 < span.bottom - 0.3 || y + 1 > span.top + 0.3) continue;
    let d = REACH;
    for (const [ax, az, bx, bz] of edges) {
      const dx = bx - ax, dz = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
      d = Math.min(d, Math.hypot(x - ax - t * dx, z - az - t * dz));
    }
    best = Math.min(best, inside(span.rooms, x, z) ? -d : d);
  }
  return best;
}

export function bodyShare(d: number) {
  const t = Math.min(1, Math.max(0, (d - STRIDE[0]) / (STRIDE[1] - STRIDE[0])));
  return t * t * (3 - 2 * t);
}
