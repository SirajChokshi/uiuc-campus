import type { XZ } from '../../../core/data.ts';
import { isDrivable, yawForward, type Geo } from '../../../core/geo.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { RideStop } from '../cabby-core/api.ts';
import { dist } from '../graph.ts';

export const ALONG = 13, BEYOND = 3.5, AROUND = 9;
export const FRINGE = 8, PATIENCE = 2.5;
export const CRAWL = 3.5;

export interface Zone {
  at: XZ;
  mid: XZ;
  dir: XZ;
  along: number;
  across: number;
}

export function zoneOf(stop: RideStop, geo?: Pick<Geo, 'roadsNear'>, along = ALONG): Zone {
  let [fx, fz] = yawForward(Number.isFinite(stop.yaw) ? stop.yaw : 0);
  let mid: XZ = stop.at, half = 5;
  const hits = geo?.roadsNear?.(stop.at[0], stop.at[1], 12, (r) => isDrivable(r) && r.kind !== 'busway') ?? [];
  const parallel = (h: { dx: number; dz: number }) => Math.abs(h.dx * fx + h.dz * fz) > 0.7;
  const hit = hits.find((h) => h.road.kind !== 'service' && parallel(h) && h.dist < h.road.width / 2 + 2)
    ?? hits.find((h) => parallel(h) && h.dist < h.road.width / 2 + 2)
    ?? hits.find((h) => h.dist < h.road.width / 2);
  if (hit) {
    mid = [hit.x, hit.z]; fx = hit.dx; fz = hit.dz;
    half = Math.max(3, Math.min(14, hit.road.width / 2));
  } else {
    const side = Math.abs((stop.curb[0] - stop.at[0]) * -fz + (stop.curb[1] - stop.at[1]) * fx);
    if (side > 1 && side < 12) {
      const sign = Math.sign((stop.curb[0] - stop.at[0]) * -fz + (stop.curb[1] - stop.at[1]) * fx);
      half = Math.max(4, Math.min(10, side));
      mid = [stop.at[0] + fz * sign * half * 0.5, stop.at[1] - fx * sign * half * 0.5];
    }
  }
  return { at: stop.at, mid, dir: [fx, fz], along, across: half + BEYOND };
}

export function outside(z: Zone, p: XZ) {
  const dx = p[0] - z.mid[0], dz = p[1] - z.mid[1];
  const a = Math.max(0, Math.abs(dx * z.dir[0] + dz * z.dir[1]) - z.along);
  const c = Math.max(0, Math.abs(dz * z.dir[0] - dx * z.dir[1]) - z.across);
  return Math.min(Math.hypot(a, c), Math.max(0, dist(p, z.at) - AROUND));
}

export class Pull {
  zone: Zone;
  private crawl: number;
  private need: number;
  private edge: number;
  private held = 0;
  private lingered = 0;
  off = Infinity;
  constructor(zone: Zone, crawl = CRAWL, need = 0.35, edge = crawl) { this.zone = zone; this.crawl = crawl; this.need = need; this.edge = edge; }
  get inside() { return this.off <= 0; }
  get near() { return this.off <= FRINGE; }
  reset() { this.held = this.lingered = 0; this.off = Infinity; }
  tick(p: XZ, speed: number, dt: number, reach?: XZ, queued?: () => boolean) {
    const v = Math.abs(speed);
    this.off = outside(this.zone, p);
    if (reach && this.off > 0) this.off = Math.min(this.off, Math.max(0, dist(p, reach) - 7));
    const z = this.zone, along = Math.abs((p[0] - z.mid[0]) * z.dir[0] + (p[1] - z.mid[1]) * z.dir[1]);
    const most = along < z.along * 0.5 ? this.crawl : this.edge;
    this.held = this.off <= 0 && v < most ? this.held + dt : 0;
    this.lingered = this.off <= FRINGE && v < 0.8 ? this.lingered + dt : 0;
    if (this.held > this.need) return true;
    if (this.lingered <= PATIENCE) return false;
    if (this.off > 0 && queued?.()) { this.lingered = PATIENCE - 1; return false; }
    return true;
  }
}

export function queued(car: Vehicle, at: XZ, near: ((x: number, z: number, r: number) => readonly Vehicle[]) | undefined) {
  if (!near) return false;
  const x = car.position.x, z = car.position.z, d = Math.hypot(at[0] - x, at[1] - z) || 1, ux = (at[0] - x) / d, uz = (at[1] - z) / d;
  let ahead = false;
  for (const o of near(x, z, d + 6)) {
    if (o === car) continue;
    const ox = o.position.x - x, oz = o.position.z - z;
    if (Math.hypot(o.position.x - at[0], o.position.z - at[1]) < 5) return false;
    const along = ox * ux + oz * uz;
    if (o.driver === 'ai' && along > 2 && along < Math.min(d, 14) && Math.abs(oz * ux - ox * uz) < 2.5) ahead = true;
  }
  return ahead;
}
