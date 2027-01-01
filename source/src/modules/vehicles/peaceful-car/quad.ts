import type { Area, Road, XZ } from '../../../core/data.ts';
import { inPolygon, isDrivable } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';

const SIDE = 75, END = 20;
const MARGIN = 3;
interface Box { x0: number; z0: number; x1: number; z1: number }
interface Quad extends Box { lots: (Box & { area: Area })[] }
const boxes = new WeakMap<object, Quad | null>();

const street = (r: Road) => isDrivable(r) && r.kind !== 'service';
const inside = (b: Box, x: number, z: number, m: number) => x >= b.x0 - m && x <= b.x1 + m && z >= b.z0 - m && z <= b.z1 + m;
const bounds = (ring: readonly XZ[]): Box => {
  const b = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };
  for (const [x, z] of ring) { b.x0 = Math.min(b.x0, x); b.z0 = Math.min(b.z0, z); b.x1 = Math.max(b.x1, x); b.z1 = Math.max(b.z1, z); }
  return b;
};

function boxOf(ctx: Ctx) {
  const areas = ctx.data?.areas;
  if (!areas) return null;
  let b = boxes.get(areas);
  if (b !== undefined) return b;
  const ring = areas.find((a) => a.name === 'Main Quad')?.polygon[0];
  b = null;
  if (ring?.length) {
    const q = bounds(ring);
    const lots = areas.filter((a) => a.kind === 'parking' && a.polygon[0]?.length && a.tags?.access !== 'no')
      .map((area) => ({ ...bounds(area.polygon[0]), area }))
      .filter((l) => l.x1 < q.x0 || l.x0 > q.x1 || l.z1 < q.z0 || l.z0 > q.z1);
    b = { x0: q.x0 - SIDE, z0: q.z0 - END, x1: q.x1 + SIDE, z1: q.z1 + END, lots };
  }
  boxes.set(areas, b);
  return b;
}

export function onQuad(ctx: Ctx, x: number, z: number, m = MARGIN) {
  const b = boxOf(ctx);
  if (!b || !inside(b, x, z, m)) return false;
  if (b.lots.some((l) => inside(l, x, z, 0) && inPolygon(l.area.polygon, x, z))) return false;
  return !ctx.geo.roadsNear?.(x, z, 15, street).some((h) => h.dist <= Math.max(2, (h.road.width || 4) / 2) + 1);
}

export function quadKerb(ctx: Ctx, x: number, z: number): XZ {
  const h = ctx.geo.nearestRoad?.(x, z, 300, (r) => street(r) && r.kind !== 'busway' && !r.bridge && !r.tunnel);
  return h ? [h.x, h.z] : [x, z];
}

export function crossesQuad(ctx: Ctx, path: readonly XZ[]) {
  for (let i = 0; i < path.length; i++) {
    const [x, z] = path[i], [u, v] = path[Math.max(0, i - 1)], n = Math.max(1, Math.ceil(Math.hypot(x - u, z - v) / 4));
    for (let k = 1; k <= n; k++) if (onQuad(ctx, u + ((x - u) * k) / n, v + ((z - v) * k) / n, 0)) return true;
  }
  return false;
}
