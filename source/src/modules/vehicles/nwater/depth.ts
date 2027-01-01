import type { Area, Polygon } from '../../../core/data.ts';
import { boundsOf, inPolygon } from '../../../core/geo.ts';

export const DEEP = 1.2;
const STEPS = [[0.35, 0.2], [0.7, 0.45], [1, 0.7]] as const;
const RING = Array.from({ length: 12 }, (_, i) => [Math.cos((i * Math.PI) / 6), Math.sin((i * Math.PI) / 6)]);

interface Bed { poly: Polygon; minX: number; minZ: number; maxX: number; maxZ: number; rank: number;   reach: number }

function bedOf(a: Area, size: number, width: number): [number, number] | null {
  const t = a.tags ?? {}, w = t.water ?? t.waterway ?? '';
  if (w === 'swimming_pool' || t.leisure === 'swimming_pool' || (!w && !t.natural && size < 3000 && (/\bpool\b/i.test(a.name ?? '') || (!!t.access && size < 1500)))) return [1.6, 1.2];
  if (/river|stream|canal|ditch|drain/.test(w)) return null;
  const [depth, shelf] = w === 'lake' || w === 'reservoir' || size > 15000 ? [2.6, 11] : [1.8, 7];
  const k = Math.min(1, Math.max(0.45, width / (shelf * 2.2)));
  return [depth * k, shelf * k];
}

function bedsOf(areas: readonly Area[]) {
  const out: Bed[] = [];
  for (const a of areas) {
    const r = a.polygon?.[0];
    if (a.kind !== 'water' || !r || r.length < 3) continue;
    let s = 0, per = 0;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) { s += r[j][0] * r[i][1] - r[i][0] * r[j][1]; per += Math.hypot(r[i][0] - r[j][0], r[i][1] - r[j][1]); }
    const size = Math.abs(s / 2);
    if (size < 4) continue;
    const t = a.tags ?? {}, bed = bedOf(a, size, (2 * size) / per);
    const reach = bed && bed[0] > DEEP ? -0.45 * bed[1] * Math.log(1 - DEEP / bed[0]) : Infinity;
    out.push({ poly: a.polygon, ...boundsOf(r), reach, rank: (t.inferred === 'outline' ? 0 : 2e9) + (t.water || t.waterway ? 1e9 : 0) + size });
  }
  return out.sort((p, q) => q.rank - p.rank);
}

const cache = new WeakMap<readonly Area[], Bed[]>();

export function wheelDepth(areas: readonly Area[], wet: (x: number, z: number) => boolean, x: number, z: number): number | undefined {
  let beds = cache.get(areas);
  if (!beds) cache.set(areas, (beds = bedsOf(areas)));
  const bed = beds.find((b) => x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ && inPolygon(b.poly, x, z));
  if (!bed || bed.reach === Infinity) return undefined;
  for (const [share, depth] of STEPS) {
    const r = bed.reach * share;
    for (const [c, s] of RING) if (!wet(x + c * r, z + s * r)) return depth;
  }
  return 1;
}
