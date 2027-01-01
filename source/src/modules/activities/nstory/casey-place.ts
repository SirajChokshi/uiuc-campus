import type { XZ } from '../../../core/data.ts';
import { dist } from '../graph.ts';
import { friendlyWords } from '../peaceful-missions/intro-guard.ts';
import type { Sites } from '../sites.ts';
import { allowPlace } from './casey-allow.ts';
import { clearOf, inCar, type Hull } from './casey-cars.ts';
import { POST, the } from './firstday-lines.ts';

export const ELSEWHERE = 'the campus path';

export function placeName(sites: Sites, at: XZ, post: XZ) {
  let best = '', top = 45;
  const consider = (name: string, gap: number) => {
    if (!name || gap >= top) return;
    const n = the(name.trim());
    if (!friendlyWords(n)) return;
    best = n; top = gap;
  };
  for (const l of sites.landmarks) consider(l.name, Math.max(0, dist(l.at, at), dist(l.center, at) - l.size) - (l.known ? 5 : 0));
  if (!best) for (const b of sites.buildingsAround(at, 0, 40, /./, 6, (q) => !!q.name)) consider(b.name, Math.max(0, dist(b.center, at) - b.size));
  if (!best) {
    const street = sites.streetAt(at);
    if (street) consider(street, 0);
  }
  const name = best || (dist(at, post) < 8 ? POST : ELSEWHERE);
  allowPlace(name);
  return name;
}

export function waitSpot(sites: Sites, at: XZ, avoid: readonly XZ[], cars: readonly Hull[] = []): XZ {
  const clear = (q: XZ) => avoid.every((a) => dist(a, q) > 6) && !inCar(cars, q, 0.6);
  if (!sites.onRoadway(at) && !sites.blocked(at, 0.3) && clear(at)) return [at[0], at[1]];
  for (const r of [3, 5, 8, 11]) for (let k = 0; k < 8; k++) {
    const q: XZ = [at[0] + Math.cos(k * 0.785) * r, at[1] + Math.sin(k * 0.785) * r];
    if (!sites.onRoadway(q) && !sites.blocked(q, 0.5) && clear(q) && sites.clearLine(at, q) && !sites.fenced(at, q)) return q;
  }
  return clearOf(cars, sites.onRoadway(at) || sites.blocked(at, 0.3) ? sites.open(at, 10, 0.6) : [at[0], at[1]], sites, 0.6);
}
