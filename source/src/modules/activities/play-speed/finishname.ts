import type { Road, XZ } from '../../../core/data.ts';
import { inPolygon, isDrivable } from '../../../core/geo.ts';
import { dist } from '../graph.ts';
import { SOLEMN, UNSUITABLE } from '../landmarks.ts';
import type { Sites } from '../sites.ts';

export const KERB = 18, WALL = 32;
const GAIN = 30;

const unfit = (n: string) => n.length > 40 || UNSUITABLE.test(n) || SOLEMN.test(n) || /annex|pavilion|#|\d|^building\b|garage|parking|connector|church|chapel|school\b|\bmain$| [A-Z]$/i.test(n);
const NOTABLE = /^(academic|university|college|library|dorm|dining|museum|cultur|athlet|stadium|arena|civic)/;
const named = (r: Road) => (r.name?.length ?? 0) > 4 && r.kind !== 'service' && !r.tunnel && isDrivable(r);

function edge(ring: readonly XZ[], p: XZ) {
  let best = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz;
    const t = l ? Math.min(1, Math.max(0, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l)) : 0;
    best = Math.min(best, Math.hypot(a[0] + dx * t - p[0], a[1] + dz * t - p[1]));
  }
  return best;
}

const kerb = (sites: Sites, p: XZ, name: string, r: number) => {
  const h = sites.geo.nearestRoad(p[0], p[1], r, (q) => q.name === name && named(q));
  return h ? Math.max(0, h.dist - h.road.width / 2) : r;
};

export function finishName(sites: Sites, start: XZ, end: XZ): string {
  let best = '', low = Infinity;
  const offer = (name: string, d: number, was: number, bias: number) => {
    if (was - d < GAIN) return;
    const score = d + bias + (name.length > 28 ? 8 : 0);
    if (score < low) { low = score; best = name; }
  };
  const seen = new Set<string>();
  for (const h of sites.geo.roadsNear(end[0], end[1], KERB + 15, named)) {
    const name = h.road.name!, d = Math.max(0, h.dist - h.road.width / 2);
    if (d > KERB || seen.has(name)) continue;
    seen.add(name);
    offer(name, d, kerb(sites, start, name, 200), 4);
  }
  for (const l of sites.landmarks) {
    if (dist(l.at, end) > 200 || unfit(l.name)) continue;
    const b = l.buildingId ? sites.geo.buildings.get(l.buildingId) : undefined;
    if (b?.polygon[0]?.length) {
      const d = edge(b.polygon[0], end);
      if (d <= WALL) offer(l.name, d, edge(b.polygon[0], start), l.known ? -10 : -4);
    } else if (!l.grounds) {
      const d = Math.max(0, dist(l.center, end) - l.size);
      if (d <= WALL) offer(l.name, d, Math.max(0, dist(l.center, start) - l.size), l.known ? -10 : -4);
    }
  }
  for (const b of sites.geo.buildingsNear(end[0], end[1], WALL)) {
    if (!b.name || (b.polygon?.[0]?.length ?? 0) < 3 || unfit(b.name) || !NOTABLE.test(b.kind ?? '')) continue;
    const d = edge(b.polygon[0], end);
    if (d <= WALL) offer(b.name, d, edge(b.polygon[0], start), 6);
  }
  if (best) return best;
  for (const l of sites.landmarks) {
    if (!l.grounds || l.buildingId || dist(l.center, end) > 400 || unfit(l.name)) continue;
    const a = sites.data.areas?.find((q) => q.id === l.id);
    if (a?.polygon?.[0] && inPolygon(a.polygon, end[0], end[1]) && !inPolygon(a.polygon, start[0], start[1]) && edge(a.polygon[0], start) > GAIN) return l.name;
  }
  return '';
}
