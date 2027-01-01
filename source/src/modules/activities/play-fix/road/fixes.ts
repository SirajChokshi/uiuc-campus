import type { Road, XZ } from '../../../../core/data.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { dist, type Path, type RoadGraph } from '../../graph.ts';
import { add, fwd, runOut, type Rng } from '../../packs/encounters/layout.ts';
import { isCarRoad, type Sites } from '../../sites.ts';
import { driveOff } from '../stranded/onward.ts';

export const SHOVED = 15;

export const bringCar = (car: Vehicle | null | undefined, fits: (k: Vehicle['kind']) => boolean) => (car && fits(car.kind) ? '' : 'Bring your car over');

export function fixHint(car: Vehicle | null | undefined, gap: number, count: string) {
  if (!car || gap > 14) return count;
  return car.size.z > 3 ? 'Get out of the car' : 'Get off to fix it';
}

export function wayHome(g: RoadGraph, at: XZ, yaw: number, rng: Rng, geo?: Sites['geo']): XZ {
  const dir = fwd(yaw);
  const street = (p: XZ) => !geo || geo.roadsNear(p[0], p[1], 14, isCarRoad).every((h) => isStreet(h.road) || h.dist > 10) && !!geo.nearestRoad(p[0], p[1], 6, isStreet);
  const on = driveOff(g, at, yaw, rng, street);
  if (on) return on;
  const p = runOut(g, at, { len: 250, min: 60, dir, rng, strict: true, wiggle: 0 }) ?? runOut(g, at, { len: 250, min: 40, dir, rng, wiggle: 0.3 });
  if (p) return p.sample(p.length).at;
  for (const turn of [0, 1.2, -1.2, 2.4, -2.4]) {
    const n = g.empty ? -1 : g.nearest(add(at, fwd(yaw + turn), 200));
    if (n >= 0 && dist(g.nodes[n].at, at) > 60) return g.nodes[n].at;
  }
  return add(at, dir, 200);
}

export function once(go: (ok: boolean) => void, lost: () => boolean, most: number) {
  let done = false, t = 0;
  const fire = (ok: boolean) => { if (done) return; done = true; go(ok); };
  return { fire, tick(dt: number) { if (!done && ((t += dt) > most || lost())) fire(false); } };
}

const isStreet = (r: Road) => isCarRoad(r) && r.kind !== 'service';

export function pullUp(sites: Pick<Sites, 'onRoadway' | 'blocked'>, route: readonly XZ[], drop: XZ) {
  if (sites.blocked(drop, 1)) return false;
  const end = route[route.length - 1];
  if (!end) return true;
  const gap = dist(end, drop);
  if (gap < 10) return true;
  for (let k = 2; k < gap; k += 3) if (!sites.onRoadway([end[0] + ((drop[0] - end[0]) * k) / gap, end[1] + ((drop[1] - end[1]) * k) / gap])) return false;
  return true;
}

export function clearStretch(sites: Pick<Sites, 'onRoadway' | 'geo'>, path: Path, s: number) {
  const q = path.sample(s), a = path.sample(s - 15), b = path.sample(s + 12);
  if (a.dx * b.dx + a.dz * b.dz < 0.9 || !sites.onRoadway(q.at) || !sites.onRoadway(path.sample(s - 20).at)) return false;
  return !sites.geo?.roadsNear?.(q.at[0], q.at[1], 12, isStreet).some((o) => Math.abs(o.dx * q.dx + o.dz * q.dz) < 0.7);
}

export function stretchNear(sites: Pick<Sites, 'onRoadway' | 'geo'>, path: Path, s: number) {
  for (let k = 0; k <= 60; k += 6) for (const at of k ? [s + k, s - k] : [s]) {
    if (at > 40 && at < path.length - 30 && clearStretch(sites, path, at)) return at;
  }
  return s;
}
