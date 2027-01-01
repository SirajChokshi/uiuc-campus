import type { Building, Road } from '../../../core/data.ts';
import { inPolygon } from '../../../core/geo.ts';
import { GROUP } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { TreeInfo } from '../../nature/api.ts';
import { clamp, dist, type Obstacles } from '../nav.ts';
import type { P3, View } from './flight.ts';

type Tree = Pick<TreeInfo, 'x' | 'y' | 'z' | 'height' | 'radius' | 'evergreen'>;

export function foliage(trees: readonly Tree[], eye: P3, at: P3, car: boolean) {
  const dx = eye.x - at.x, dy = eye.y - at.y, dz = eye.z - at.z, pad = car ? 0.5 : 0;
  let sum = 0;
  for (const t of trees) {
    if (t.height < 5 || t.radius < 1.5) continue;
    const mid = t.y + t.height * (t.evergreen ? 0.5 : 0.68), u = clamp((mid - at.y) / Math.max(dy, 1), 0, 1);
    const r = t.radius + pad;
    const over = dist(t.x, t.z, at.x, at.z), across = dist(t.x, t.z, at.x + dx * u, at.z + dz * u);
    const thick = (d: number) => clamp((1 - d / r) * 1.8, 0, 1);
    const size = clamp(t.radius / 4, 0.5, 1.2);
    sum += Math.max(thick(over), thick(across) * 0.6) * size;
  }
  return clamp(sum / 1.4, 0, 1);
}

const bridged = (r: Road) => !!r.bridge;
const floats = (b: Building) => b.height >= 2.5 && (b.kind === 'canopy' || (!!b.parts?.length && b.parts.every((p) => p.minHeight > 2.5)));

export class Canopy {
  private ctx: Ctx;
  private obs: Obstacles;
  private trees: Tree[] = [];
  private from: [number, number] = [Infinity, 0];
  constructor(ctx: Ctx, obs: Obstacles) { this.ctx = ctx; this.obs = obs; }

  roofed(at: P3) {
    const { physics, geo, services } = this.ctx;
    const up = (x: number, z: number) => physics?.raycast({ x, y: at.y + 2.2, z }, { x: 0, y: 1, z: 0 }, 30, GROUP.ground | GROUP.static);
    if (up(at.x, at.z) && (up(at.x + 1.2, at.z) || up(at.x, at.z + 1.2))) return true;
    const W = services.world;
    if (W && geo?.nearestRoad?.(at.x, at.z, 4, bridged) && W.groundY(at.x, at.z, at.y + 40) > at.y + 3) return true;
    for (const b of geo?.buildingsNear?.(at.x, at.z, 1) ?? []) {
      if (floats(b) && b.polygon?.[0]?.length > 2 && at.y < b.baseY + Math.min(b.height - 1, 6) && inPolygon(b.polygon, at.x, at.z)) return true;
    }
    return false;
  }

  view(eye: P3, at: P3, car: boolean): View {
    if (this.obs.inBuilding(at.x, at.z) || this.roofed(at)) return { k: 1, why: 'roof' };
    if (!this.obs.seesFromAir(eye.x, eye.y, eye.z, at.x, at.y + 1, at.z)) return { k: 1, why: 'wall' };
    if (dist(at.x, at.z, this.from[0], this.from[1]) > 12) {
      this.from = [at.x, at.z];
      this.trees = this.ctx.services.nature?.treesNear?.(at.x, at.z, 60) ?? [];
    }
    const k = foliage(this.trees, eye, at, car);
    return { k, why: k > 0 ? 'trees' : 'open' };
  }
}
