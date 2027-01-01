import type { Building, Polygon, WorldData, XZ } from '../../core/data.ts';
import { area, inPoly } from './kit.ts';
import { OSM, type Model } from './site.ts';

export interface Found { model: Model; building: Building | null; poly: Polygon | null; at: XZ | null; extra: Building[] }

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const keyOf = (s: string) => s.toLowerCase().trim().replace(/[\s-]+/g, '_');
const size = (p: Polygon) => Math.abs(area(p[0]));

export function findLandmarks(models: Model[], data: Pick<WorldData, 'buildings' | 'props' | 'areas' | 'places' | 'manifest'>): Found[] {
  const byKey = new Map<string, Model>();
  for (const m of models) for (const k of [m.key, ...(m.alias ?? [])]) byKey.set(k, m);
  const found = new Map<Model, Found>();
  const take = (m: Model, b: Building) => {
    const prev = found.get(m);
    if (!prev || size(b.polygon) > size(prev.poly!)) found.set(m, { model: m, building: b, poly: b.polygon, at: null, extra: [] });
  };
  const ok = (b: Building) => b.polygon?.[0]?.length >= 3;
  for (const b of data.buildings) {
    const m = b.landmark ? byKey.get(keyOf(b.landmark)) : undefined;
    if (m && ok(b)) take(m, b);
  }
  const keyed = new Set(found.keys());
  const open = (b: Building) => ok(b) && !(b.landmark && byKey.has(keyOf(b.landmark)));
  const byOsm = new Map(models.flatMap((m) => (keyed.has(m) ? [] : (m.ids ?? OSM[m.key] ?? []).map((id) => [id, m] as const))));
  for (const b of data.buildings) { const m = byOsm.get(b.id); if (m && open(b)) { take(m, b); keyed.add(m); } }
  const named = models.filter((m) => !keyed.has(m) && m.match && m.match.source !== '(?!)');
  if (named.length) for (const b of data.buildings) {
    if (!b.name || !open(b)) continue;
    const n = norm(b.name), m = named.find((q) => q.match.test(n));
    if (m) take(m, b);
  }
  for (const m of models) {
    if (!m.site || found.has(m)) continue;
    type Rec = { landmark?: string; name?: string; tags?: Record<string, string> };
    const isKey = (o: Rec) => !!o.landmark && byKey.get(keyOf(o.landmark)) === m;
    const isName = (o: Rec) => m.match.test(norm(o.name ?? o.tags?.name ?? ''));
    const area = (f: typeof isKey) => {
      const ar = data.areas?.find((a) => a.polygon?.[0]?.length >= 3 && f(a));
      if (ar) found.set(m, { model: m, building: null, poly: ar.polygon, at: null, extra: [] });
      return !!ar;
    };
    const point = (f: typeof isKey) => {
      const pt = data.props?.find((p) => p.at && !(p.points && p.points.length > 1) && f(p)) ?? data.places?.find((p) => p.at && !p.buildingId && f(p));
      if (pt) found.set(m, { model: m, building: null, poly: null, at: pt.at, extra: [] });
      return !!pt;
    };
    const order = m.rigid ? [point, area] : [area, point];
    if ([isKey, isName].some((f) => order.some((find) => find(f)))) continue;
    const mf = data.manifest, [x0, z0, x1, z1] = m.ref, bb = mf.bounds;
    const sameFrame = Math.abs(mf.frame.origin.lat - 40.1075) < 1e-6 && Math.abs(mf.frame.origin.lon + 88.2272) < 1e-6;
    if (!mf.fixture && sameFrame && x0 > bb.minX && x1 < bb.maxX && z0 > bb.minZ && z1 < bb.maxZ) found.set(m, { model: m, building: null, poly: null, at: null, extra: [] });
  }
  for (const f of found.values()) for (const [x, z] of f.model.absorbs ?? []) {
    const b = data.buildings.find((q) => ok(q) && q !== f.building && size(q.polygon) < 2000 && inPoly(q.polygon, x, z));
    if (b) f.extra.push(b);
  }
  return models.flatMap((m) => found.get(m) ?? []);
}
