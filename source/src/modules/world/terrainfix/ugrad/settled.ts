
import type { Area, Bounds, Building, Road, WorldData, XZ } from '../../../../core/data.ts';
import { FACTS } from '../../infra/construction/facts.ts';
import { area, bbox, cleanRing, dedupe, densify, dist, inPoly, segDist } from '../../util.ts';

const LOTS = new Set(['osm:way/720554300']);

const meets = (a: Bounds, b: Bounds) => a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;
const shops = (b: Building) => b.facade?.ground?.windowStyle === 'storefront' || !!b.entrances?.some((e) => e?.kind === 'storefront');

function closeGaps(ring: XZ[], areas: readonly Area[], roads: readonly Road[], walls: readonly Building[]): XZ[] {
  const REACH = 4, o = bbox(ring), far = { minX: o.minX - REACH, maxX: o.maxX + REACH, minZ: o.minZ - REACH, maxZ: o.maxZ + REACH };
  const lots = areas.filter((a) => (a?.kind === 'parking' || a?.kind === 'plaza') && a.polygon?.[0]?.length >= 3 && meets(bbox(a.polygon[0]), far));
  const segs: [XZ, XZ, number][] = [];
  for (const r of roads) {
    if (!(r?.points?.length > 1) || r.kind === 'rail' || r.tunnel || r.bridge || !meets(bbox(r.points), far)) continue;
    for (let i = 1; i < r.points.length; i++) segs.push([r.points[i - 1], r.points[i], (r.width || 2) / 2]);
  }
  const r = cleanRing(ring), side = area(r) > 0 ? 1 : -1, out: XZ[] = [];
  r.forEach((a, i) => {
    const b = r[(i + 1) % r.length], l = dist(a, b), nx = ((b[1] - a[1]) / l) * side, nz = (-(b[0] - a[0]) / l) * side;
    for (const [x, z] of densify([a, b], 2)) {
      let reach = 0;
      for (let t = 0.25; t <= REACH; t += 0.25) {
        const px = x + nx * t, pz = z + nz * t;
        if (walls.some((w) => inPoly(w.polygon, px, pz))) break;
        if (lots.some((q) => inPoly(q.polygon, px, pz)) || segs.some(([c, d, h]) => segDist(px, pz, c, d) < h)) { reach = t + 0.4; break; }
      }
      out.push([x + nx * reach, z + nz * reach]);
    }
  });
  return dedupe(out, 0.2);
}

export function settledAs(a: Area, buildings: readonly Building[], areas: readonly Area[] = [], roads: readonly Road[] = []): Area | null {
  const fact = FACTS[a.id];
  if (fact && fact.stage !== 'none') return null;
  const r = a.polygon[0], o = bbox(r), { surface: _, ...tags } = a.tags ?? {};
  const as = (kind: Area['kind'], surface?: string): Area => ({ ...a, kind, tags: surface ? { ...tags, surface } : tags });
  if (LOTS.has(a.id)) return as('parking');
  const near = buildings.filter((b) => b?.polygon?.[0]?.length >= 3 && meets(bbox(b.polygon[0]), o));
  if (!near.length) return fact ? as('grass') : null;
  const step = Math.max(1, Math.sqrt(Math.abs(area(r)) / 400));
  let all = 0, built = 0;
  const on = new Map<Building, number>();
  for (let x = o.minX + step / 2; x < o.maxX; x += step) for (let z = o.minZ + step / 2; z < o.maxZ; z += step) {
    if (!inPoly(a.polygon, x, z)) continue;
    all++;
    const b = near.find((q) => inPoly(q.polygon, x, z));
    if (b) { built++; on.set(b, (on.get(b) ?? 0) + 1); }
  }
  if (!fact && !(built > all * 0.25)) return null;
  const host = [...on].sort((p, q) => q[1] - p[1])[0]?.[0];
  return host && shops(host) ? { ...as('plaza', 'concrete'), polygon: [closeGaps(r, areas, roads, near), ...a.polygon.slice(1)] } : as('grass');
}

export function settleSites(data: Pick<WorldData, 'manifest' | 'areas' | 'buildings' | 'roads'>, _entries: unknown, params: URLSearchParams) {
  if (!data.areas || data.manifest?.fixture || params.has('raw')) return;
  const was = data.areas;
  data.areas = was.map((a) => (a?.kind === 'construction' && a.polygon?.[0]?.length >= 3 ? settledAs(a, data.buildings ?? [], was, data.roads ?? []) ?? a : a));
}
