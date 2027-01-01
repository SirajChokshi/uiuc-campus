import type { Area, Polygon, Road, XZ } from '../../../core/data.ts';
import { boundsOf, inPolygon, SpatialHash } from '../../../core/geo.ts';
import { LANDMARK_IDS, LANDMARKS, recordId } from '../landmarks.ts';
import type { Sites } from '../sites.ts';

const keptOut = (a: Area) => {
  const k = (a.id ? LANDMARK_IDS.get(recordId(a.id)) : undefined) ?? (a.landmark ? LANDMARK_IDS.get(a.landmark) : undefined);
  return !!(k !== undefined ? LANDMARKS[k] : a.name ? LANDMARKS.find((l) => l.match.test(a.name!)) : undefined)?.keepOut;
};
const way = (r: Road) => r.kind !== 'rail' && r.kind !== 'steps';

export class NoLeaving {
  private sites: Sites;
  private areas = new SpatialHash<Polygon>(128);
  private water = new SpatialHash<Polygon>(128);

  constructor(sites: Sites) {
    this.sites = sites;
    for (const a of sites.data.areas ?? []) {
      if (!a?.polygon?.[0] || a.polygon[0].length < 3) continue;
      const to = keptOut(a) || /cemeter|infant|yingying/i.test(`${a.name ?? ''} ${a.tags?.landuse ?? ''}`) ? this.areas : a.kind === 'water' ? this.water : null;
      to?.insert(a.polygon, boundsOf(a.polygon[0]));
    }
  }

  at(p: XZ) {
    const s = this.sites;
    if (!s.blocked(p)) return false;
    const [x, z] = p, inside = (a: Polygon) => inPolygon(a, x, z);
    if (!s.inBounds(p) || this.areas.query(x, z).some(inside)) return true;
    const built = !!s.solidAt(x, z), wet = this.water.query(x, z).some(inside);
    if (!built && !wet) return false;
    return !s.geo.roadsNear(x, z, 8, way).some((h) => h.dist < h.road.width / 2 + 0.5 && (wet ? !!h.road.bridge : h.road.tags?.covered === 'yes' || h.road.tags?.tunnel === 'building_passage' || !!h.road.bridge));
  }
}
