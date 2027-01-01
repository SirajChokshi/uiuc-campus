import type { Polygon, WorldData } from '../../core/data.ts';
import { boundsOf, centroid, inPolygon } from '../../core/geo.ts';

export interface Haunt { x: number; z: number; r: number; poly?: Polygon; margin: number }

const MAIN = /\bmain\s+quad(rangle)?\b/i, ANY = /\bquad(rangle)?\b/i;

function edgeDist(p: Polygon, x: number, z: number) {
  let best = Infinity;
  const r = p[0];
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [ax, az] = r[j], [bx, bz] = r[i], dx = bx - ax, dz = bz - az, l = dx * dx + dz * dz;
    const t = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l)) : 0;
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
}

export function findHaunt(d: Pick<WorldData, 'flavor' | 'areas' | 'places'>): Haunt | null {
  const lore = d.flavor?.find((f) => f.id === 'squirrels');
  const areas = (d.areas ?? []).filter((a) => a.polygon?.[0]?.length > 2);
  let area = lore?.place ? areas.find((a) => a.name?.toLowerCase() === lore.place!.toLowerCase()) : undefined;
  if (!area && lore?.at) area = areas.find((a) => inPolygon(a.polygon, lore.at![0], lore.at![1]));
  area ??= areas.find((a) => MAIN.test(a.name ?? '')) ?? (lore ? undefined : areas.find((a) => ANY.test(a.name ?? '') && (a.kind === 'grass' || a.kind === 'park')));
  if (area) {
    const [x, z] = centroid(area.polygon[0]), b = boundsOf(area.polygon[0]), margin = 35;
    return { x, z, poly: area.polygon, margin, r: Math.hypot(b.maxX - b.minX, b.maxZ - b.minZ) / 2 + Math.hypot(x - (b.minX + b.maxX) / 2, z - (b.minZ + b.maxZ) / 2) + margin };
  }
  const at = lore?.at ?? (d.places ?? []).find((p) => MAIN.test(p.name))?.at ?? (d.places ?? []).find((p) => ANY.test(p.name) || p.kind === 'quad')?.at;
  return at ? { x: at[0], z: at[1], r: 130, margin: 0 } : null;
}

export function inHaunt(h: Haunt | null, x: number, z: number) {
  if (!h || Math.hypot(x - h.x, z - h.z) > h.r) return false;
  return !h.poly || inPolygon(h.poly, x, z) || edgeDist(h.poly, x, z) < h.margin;
}
