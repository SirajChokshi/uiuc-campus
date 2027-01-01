import type { XZ } from '../../../core/data.ts';
import { centroid, inPolygon, isDrivable } from '../../../core/geo.ts';
import { dist } from '../graph.ts';
import { SOLEMN, UNSUITABLE } from '../landmarks.ts';
import type { Sites } from '../sites.ts';

export const RING = 7;
export interface Ground { at: XZ; place: string;   marker: XZ }

const HOMES = [/^Huff Hall/i, /Campus Recreation Center East/i, /Activities and Recreation Center/i, /Kenney Gymnasium$/i];

export function findGround(sites: Sites, taken: readonly XZ[], clutter: (p: XZ, r: number) => { x: number; z: number; r: number }[] = mapped(sites)): Ground | null {
  const homes: { at: XZ; place: string }[] = [];
  for (const re of HOMES) {
    const b = sites.data.buildings.find((q) => q.name && re.test(q.name));
    if (b) homes.push({ at: centroid(b.polygon[0]), place: b.name! });
  }
  homes.push({ at: sites.spawn, place: '' });
  const shut = (sites.data.areas ?? []).filter((a) => a?.polygon?.[0]?.length >= 3 && (/parking|water|pitch|track|wood|garden|construction/.test(a.kind) || (!!a.name && (UNSUITABLE.test(a.name) || SOLEMN.test(a.name)))));
  for (const home of homes) {
    const R = 260, stuff = clutter(home.at, R + 20);
    const near = shut.filter((a) => a.polygon[0].some((q) => dist(q, home.at) < R + 200) || inPolygon(a.polygon, home.at[0], home.at[1]));
    const others = taken.filter((q) => dist(q, home.at) < R + 60);
    const roomy = (p: XZ, r: number) => !sites.blocked(p, r) && sites.fenceNear(p, r + 1) > r
      && !sites.geo.roadsNear(p[0], p[1], r + 14, isDrivable).some((h) => h.dist < h.road.width / 2 + r + 2)
      && !stuff.some((o) => Math.hypot(o.x - p[0], o.z - p[1]) < r + o.r)
      && !near.some((a) => inPolygon(a.polygon, p[0], p[1]));
    for (let d = 20; d <= R; d += 8) {
      const n = Math.ceil((d * 6.28) / 8);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2, p: XZ = [home.at[0] + Math.cos(a) * d, home.at[1] + Math.sin(a) * d];
        if (others.some((q) => dist(q, p) < 40) || sites.inVista(p)) continue;
        const way = sites.geo.nearestRoad(p[0], p[1], 30, (r) => r.kind === 'footway' || r.kind === 'path' || r.kind === 'cycleway');
        if (!way || way.dist < way.road.width / 2 + RING - 1 || way.dist > 24) continue;
        if (!roomy(p, RING + 2)) continue;
        const k = (RING + 2.5) / way.dist, marker: XZ = [p[0] + (way.x - p[0]) * k, p[1] + (way.z - p[1]) * k];
        if (sites.blocked(marker, 1.5) || sites.fenced(p, [way.x, way.z])) continue;
        return { at: p, place: home.place, marker };
      }
    }
  }
  return null;
}

const mapped = (sites: Sites) => (p: XZ, r: number) => (sites.data.props ?? []).filter((q) => q.at && !q.points && q.kind !== 'crossing' && dist(q.at, p) < r).map((q) => ({ x: q.at[0], z: q.at[1], r: Math.min(5, q.radius || 0.8) }));
