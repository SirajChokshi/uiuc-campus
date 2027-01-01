import type { Road, XZ } from '../../../core/data.ts';
import type { Zone, Zones } from '../areas.ts';
import type { Patch } from '../grounds.ts';
import { bbox, cleanRing, inRing } from '../util.ts';
import type { Station } from './plan.ts';

export { fuelStations } from './host.ts';
export type { Station };

const ID = 'fuel:';
export const APRON_LIFT = 0.045;
export const isApron = (q: Patch | undefined) => !!q && q.id.startsWith(ID);
export const SLABS = 2.5;
export function apronsOf(zones: Zones): (x: number, z: number) => Zone | undefined {
  const list = zones.list.filter((q) => isApron(q.patch));
  for (const q of list) q.lift = APRON_LIFT;
  return (x, z) => {
    for (let i = 0; i < list.length; i++) {
      const q = list[i], b = q.b;
      if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ && inRing(q.poly[0], x, z)) return q;
    }
  };
}

export function withAprons(patches: Patch[], list: Station[] | undefined): Patch[] {
  if (!list?.length) return patches;
  const mine = new Set(list.map((s) => s.canopy).filter(Boolean));
  const out = patches.filter((q) => !((q as Patch & { overDrives?: boolean }).overDrives && mine.has(q.id.split('#')[0])));
  for (const s of list) {
    out.push({ id: `${ID}${s.id}`, polygon: [cleanRing(s.apron)], clear: true, felled: true, surface: s.surface, border: 0, order: 20 });
  }
  return out;
}

function over(ring: XZ[], pts: XZ[]) {
  let on = 0, all = 0;
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1], [bx, bz] = pts[i], l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(l / 2));
    for (let j = 0; j < n; j++) { const t = (j + 0.5) / n; all += l / n; if (inRing(ring, ax + (bx - ax) * t, az + (bz - az) * t)) on += l / n; }
  }
  return on > all / 2;
}

export function throughAprons(roads: Road[], list: Station[] | undefined): Road[] {
  if (!list?.length) return roads;
  const aprons = list.map((s) => ({ r: s.apron, b: bbox(s.apron), surface: s.surface }));
  return roads.map((r) => {
    if (r?.kind !== 'service' || !(r.points?.length > 1)) return r;
    const a = r.points[0], b = r.points[r.points.length - 1], x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2;
    const hit = aprons.find((q) => x > q.b.minX - 20 && x < q.b.maxX + 20 && z > q.b.minZ - 20 && z < q.b.maxZ + 20 && (inRing(q.r, x, z) || over(q.r, r.points)));
    return hit ? { ...r, surface: hit.surface, tags: { ...r.tags, service: 'parking_aisle' } } : r;
  });
}
