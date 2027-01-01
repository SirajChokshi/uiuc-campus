import type { Building, Road } from '../../../core/data.ts';
import { isDrivable, yawForward, type Geo } from '../../../core/geo.ts';
import type { Plant } from '../layout.ts';

const LANE = 0.6, DOOR = 1.2;
const onFoot = (r: Road) => !r.tunnel && !r.bridge && (r.layer ?? 0) >= 0;

export class HedgeSolids {
  private known = new WeakMap<Plant, boolean>();
  private geo: Geo;
  private doors: (b: Building) => Building['entrances'] | undefined;
  constructor(geo: Geo, doors: (b: Building) => Building['entrances'] | undefined = (b) => b.entrances) { this.geo = geo; this.doors = doors; }

  solid(p: Plant) {
    if (p.kind !== 'hedge') return false;
    if (!p.skin) return true;
    let v = this.known.get(p);
    if (v === undefined) this.known.set(p, (v = !this.crowds(p)));
    return v;
  }

  private crowds(p: Plant) {
    const ax = Math.sin(p.yaw), az = Math.cos(p.yaw), half = Math.max(0, p.sz / 2 - 0.15), wide = p.sx * 0.425;
    const at = (f: number): [number, number] => [p.x + ax * half * f, p.z + az * half * f];
    for (const f of [-1, -0.5, 0, 0.5, 1]) {
      const [x, z] = at(f);
      for (const h of this.geo.roadsNear(x, z, 14, onFoot)) {
        const keep = isDrivable(h.road) ? h.road.width / 2 + 0.3 : Math.min(LANE, h.road.width / 2);
        if (h.dist < keep + wide * 0.6) return true;
      }
    }
    for (const b of this.geo.buildingsNear(p.x, p.z, 8)) for (const e of this.doors(b) ?? b.entrances ?? []) {
      const [fx, fz] = yawForward(e.yaw);
      for (const d of [0.5, 1.5, 2.5]) {
        const qx = e.at[0] + fx * d - p.x, qz = e.at[1] + fz * d - p.z;
        const along = Math.max(0, Math.abs(qx * ax + qz * az) - half), across = Math.max(0, Math.abs(qx * az - qz * ax) - wide);
        if (Math.hypot(along, across) < DOOR) return true;
      }
    }
    return false;
  }
}
