import type { Road } from '../../core/data.ts';
import { isDrivable, yawFromDir, type Geo } from '../../core/geo.ts';
import type { TreeGrates } from './api.ts';
import type { Model } from './model.ts';

const PAVED = /sidewalk|concrete|paver|brick|limestone|stone/;
const CORNERS = [[-0.7, -0.7], [0.7, -0.7], [0.7, 0.7], [-0.7, 0.7]];
const half = (r: Road) => Math.max(isDrivable(r) ? 1.25 : 0.4, (r.width || (isDrivable(r) ? 7 : 2)) / 2);

export class Grates implements TreeGrates {
  private M: Model;
  private geo: Geo;
  private drawn = new Map<string, { x: number; z: number }[]>();
  claimed = false;

  constructor(M: Model, geo: Geo) { this.M = M; this.geo = geo; }

  spot(x: number, z: number, trunk: number) {
    const M = this.M, at = (a: number, b: number) => M.ground(a, b, -1e9);
    if (trunk > 0.32) return null;
    const g = at(x, z), y = g.y;
    if (!PAVED.test(g.key) || this.geo.buildingAt(x, z)) return null;
    const h = this.geo.nearestRoad(x, z, 14, isDrivable) ?? this.geo.nearestRoad(x, z, 8, () => true);
    if (!h || (isDrivable(h.road) && h.dist < half(h.road) + 0.8) || h.road.bridge || (h.road.kind === 'service' && h.road.tags?.service === 'alley')) return null;
    const front = M.fronts.lift(x, z) >= 0;
    const yaw = yawFromDir(h.dx, h.dz), c = Math.cos(yaw), n = Math.sin(yaw);
    let hard = 0, top = y;
    for (const [u, v] of CORNERS) {
      const px = x + u * c + v * n, pz = z - u * n + v * c, q = at(px, pz);
      if (Math.abs(q.y - y) > 0.08) return null;
      top = Math.max(top, q.y);
      if (PAVED.test(q.key)) hard++;
      if (front && (M.fronts.lift(px, pz) < 0 || M.L.band(px, pz) || M.kerbs?.pad(px, pz))) return null;
    }
    return hard < 2 || Math.abs(y - this.geo.height(x, z)) > 0.4 ? null : { y: top + 0.004, yaw };
  }

  claim() { this.claimed = true; }
  add(x: number, z: number) {
    const k = `${Math.floor(x / 16)},${Math.floor(z / 16)}`, l = this.drawn.get(k);
    if (l) l.push({ x, z }); else this.drawn.set(k, [{ x, z }]);
  }
  has(x: number, z: number) {
    for (let i = Math.floor((x - 1) / 16); i <= Math.floor((x + 1) / 16); i++) for (let j = Math.floor((z - 1) / 16); j <= Math.floor((z + 1) / 16); j++)
      if (this.drawn.get(`${i},${j}`)?.some((q) => Math.hypot(q.x - x, q.z - z) < 1)) return true;
    return false;
  }
}
