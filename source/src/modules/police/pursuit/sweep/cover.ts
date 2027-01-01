import type { Area, Building, Road, XZ } from '../../../../core/data.ts';
import { boundsOf, inPolygon, isDrivable, ringArea, SpatialHash } from '../../../../core/geo.ts';
import { dist, isStreet } from '../../nav.ts';
import { nookAt } from '../../people-search/nooks.ts';
import { isHide, type Kind, type Plan } from './plan.ts';

export interface Map2 {
  buildings(x: number, z: number, r: number): Iterable<Building>;
  lots(x: number, z: number, r: number): Area[];
  lanes(x: number, z: number, r: number): Road[];
}

export function indexCover(areas: readonly Area[], roads: readonly Road[], patrolled: (r: Road) => boolean) {
  const lots = new SpatialHash<Area>(128), lanes = new SpatialHash<Road>(128);
  for (const a of areas) if (a.kind === 'parking' && a.polygon?.[0]?.length > 2 && Math.abs(ringArea(a.polygon[0])) > 250 && !/multi|underground|rooftop/.test(a.tags?.parking ?? '')) lots.insert(a, boundsOf(a.polygon[0]));
  for (const r of roads) if (r.kind === 'service' && r.points.length > 1 && isDrivable(r) && !patrolled(r) && r.tags?.service !== 'drive-through') lanes.insert(r, boundsOf(r.points));
  return { lots: (x: number, z: number, r: number) => lots.query(x, z, r), lanes: (x: number, z: number, r: number) => lanes.query(x, z, r) };
}

export function* survey(P: Plan, m: Map2): Generator<void> {
  const [x, z] = P.at, R = P.field ? P.field.reach : P.most * 1.2, apart = P.driving ? 35 : 13;
  let found = 0;
  const most = P.driving ? 14 : 22;
  const add = (kind: Kind, px: number, pz: number, look: XZ) => {
    if (found >= most || dist(px, pz, x, z) > R || !P.obs.free(px, pz, P.driving ? 1.2 : 0.5)) return false;
    let near = false;
    P.around(px, pz, apart, (p, d) => { if ((isHide(p.kind) && !p.e) || (p.e && d < (P.driving ? 14 : 6))) near = true; });
    if (near) return false;
    const far = P.farAt(px, pz);
    if (far < 0) return false;
    const kerb = P.kerbFor(px, pz, P.driving ? 70 : 80);
    const p = P.add(kind, px, pz, far, look);
    p.kerb = kerb;
    if (p.opens > P.most) { p.skip = true; return false; }
    found++;
    return true;
  };
  const byNear = <T>(list: T[], at: (t: T) => XZ) => list.map((t) => { const q = at(t); return { t, d: dist(q[0], q[1], x, z) }; }).filter((o) => o.d < R + 20).sort((a, b) => a.d - b.d).map((o) => o.t);

  for (const r of byNear(m.lanes(x, z, R), (r) => r.points[r.points.length >> 1]).slice(0, 30)) {
    const a = r.points[0], b = r.points[r.points.length - 1];
    if (dist(a[0], a[1], b[0], b[1]) < 15) continue;
    const c = r.points[r.points.length >> 1], q: XZ = r.points.length > 2 ? c : [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const s = P.roads.snap(q[0], q[1], 30, (e) => isStreet(e.road));
    if (s && s.dist - s.edge.road.width / 2 < 10) continue;
    add('alley', q[0], q[1], s && dist(s.x, s.z, a[0], a[1]) < dist(s.x, s.z, b[0], b[1]) ? b : a);
    yield;
  }
  for (const a of byNear(m.lots(x, z, R), (a) => a.polygon[0][0]).slice(0, 12)) {
    const ring = a.polygon[0];
    let mx = 0, mz = 0;
    for (const q of ring) { mx += q[0] / ring.length; mz += q[1] / ring.length; }
    if (inPolygon(a.polygon, mx, mz)) add('lot', mx, mz, ring[0]);
    yield;
  }
  const mid = (b: Building): XZ => { const ring = b.polygon[0]; let mx = 0, mz = 0; for (const q of ring) { mx += q[0] / ring.length; mz += q[1] / ring.length; } return [mx, mz]; };
  const bs = [...m.buildings(x, z, R)].filter((b) => b.polygon?.[0]?.length > 2 && b.height >= 2.5 && Math.abs(ringArea(b.polygon[0])) > (P.driving ? 300 : 60));
  for (const b of byNear(bs, mid).slice(0, 40)) {
    if (found >= most) break;
    const [mx, mz] = mid(b), d = dist(mx, mz, x, z) || 1, ux = (mx - x) / d, uz = (mz - z) / d;
    let depth = 0;
    for (const q of b.polygon[0]) depth = Math.max(depth, (q[0] - mx) * ux + (q[1] - mz) * uz);
    const out = depth + (P.driving ? 5 : 2), px = mx + ux * out, pz = mz + uz * out;
    if (!P.obs.inBuilding(px, pz)) {
      const n = P.driving ? null : nookAt(P.obs, P.roads, px, pz, false);
      add(n === 'gap' || n === 'corner' ? 'nook' : 'behind', px, pz, [px - uz * 10, pz + ux * 10]);
    }
    yield;
  }
}
