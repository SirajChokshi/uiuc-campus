import type { Road } from '../../../core/data.ts';
import { inPolygon, type Geo } from '../../../core/geo.ts';
import { GROUP, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { smoothstep } from '../dsp.ts';
import { roofY, type Ground } from '../space/geometry.ts';

const isSpan = (r: Road) => !!r.bridge || !!r.tunnel || r.tags?.covered === 'yes';
const UP: V3 = { x: 0, y: 1, z: 0 };

export function shelterAt(geo: Geo, p: V3, ground?: Ground): number {
  const b = geo.buildingAt(p.x, p.z);
  if (b && roofY(b) > p.y + 2) {
    const part = b.parts?.find((q) => q.minHeight > 2 && inPolygon(q.polygon, p.x, p.z));
    if (b.kind === 'canopy' || (part && b.baseY + part.minHeight > p.y + 2)) return 1;
  }
  let best = 0;
  for (const h of geo.roadsNear(p.x, p.z, 14, isSpan)) {
    const half = Math.max(h.road.width / 2, h.road.kind === 'rail' ? 4 : 1.5);
    if (h.dist > half + 1) continue;
    if (h.road.bridge) {
      const pts = h.road.points, a = pts[0], z = pts[pts.length - 1];
      const deck = ground ? ground(h.x, h.z, p.y + 60) : Math.max(geo.height(a[0], a[1]), geo.height(z[0], z[1]));
      const clear = deck - p.y;
      if (clear < 2.4 || clear > 25) continue;
    } else if (h.road.tunnel && !b && h.road.tags?.tunnel !== 'building_passage' && (h.road.layer ?? 0) >= 0) continue;
    best = Math.max(best, 1 - smoothstep(half - 1, half + 1, h.dist));
  }
  return best;
}

export class Overhead {
  shelter = 0;
  leaves = 0;
  private ctx: Ctx;
  private wait = 0;
  private from = { x: 0, y: 0, z: 0 };
  constructor(ctx: Ctx) { this.ctx = ctx; }

  reset() { this.wait = 0; this.shelter = this.leaves = 0; }

  look(dt: number, v: Vehicle) {
    if ((this.wait -= dt) > 0) return;
    this.wait = Math.max(0.05, Math.min(0.2, 2 / Math.max(1, Math.abs(v.speed))));
    const { geo, physics, services: s } = this.ctx, p = v.position, f = this.from;
    f.x = p.x; f.y = p.y + (v.size?.y ?? 1.5) + 0.3; f.z = p.z;
    if (physics) {
      const hit = physics.raycast(f, UP, 25, GROUP.static | GROUP.ground);
      this.shelter = hit && !/tree|prop|trunk|post|lamp|wire|sign/.test(hit.tag?.kind ?? '') ? 1 : 0;
    } else {
      const w = s.world;
      this.shelter = shelterAt(geo, p, w && ((x, z, y) => w.groundY(x, z, y)));
    }
    this.leaves = Math.min(1, s.nature?.canopyAt?.(p.x, p.z) || 0);
  }
}
