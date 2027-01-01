import type { Road, XZ } from '../../../core/data.ts';
import { isDrivable } from '../../../core/geo.ts';
import type { Path } from '../graph.ts';
import { keepOff } from '../packs/encounters/layout.ts';
import type { Sites } from '../sites.ts';

const street = (r: Road) => isDrivable(r) && r.kind !== 'service' && !r.tunnel;
const LOOK = 30;

export function inStreet(sites: Sites, p: XZ, margin = 0.4) {
  return sites.geo.roadsNear(p[0], p[1], 25, street).some((h) => h.dist < h.road.width / 2 + margin);
}

export function haltAt(sites: Sites, path: Path, s: number, from = 0, onward = true): number {
  const at = Math.min(s, path.length);
  if (!inStreet(sites, path.sample(at).at)) return s;
  for (const room of [1.2, 0.6]) {
    const clear = (k: number) => k > from + 1 && k <= path.length && !inStreet(sites, path.sample(k).at, room);
    for (let k = 1; k <= LOOK; k++) {
      if (clear(at + k)) return at + k;
      if (!onward && k > 3 && clear(at - (k - 3))) return at - (k - 3);
    }
    if (onward) for (let k = 1; k <= LOOK; k++) if (clear(at - k)) return at - k;
  }
  return s;
}

export function footway(sites: Sites, way: Path): Path {
  if (way.length < 12) return way;
  const a = way.points[0].at, b = way.points[way.points.length - 1].at;
  return keepOff(sites, way, [a[0], a[1]], [b[0], b[1]]);
}

export function closeIn(sites: Sites, from: XZ, to: XZ, gap: number, most = 9.5): XZ {
  const d = Math.hypot(from[0] - to[0], from[1] - to[1]) || 1, ux = (from[0] - to[0]) / d, uz = (from[1] - to[1]) / d;
  const at = (k: number): XZ => [to[0] + ux * k, to[1] + uz * k];
  const want = at(gap);
  if (!inStreet(sites, want)) return want;
  for (let k = gap - 0.5; k >= 2; k -= 0.5) if (!inStreet(sites, at(k), 1)) return at(k);
  for (let k = gap + 0.5; k < Math.min(d, most); k += 0.5) if (!inStreet(sites, at(k), 1)) return at(k);
  return want;
}
