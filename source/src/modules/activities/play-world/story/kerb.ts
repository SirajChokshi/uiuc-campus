import { isDrivable } from '../../../../core/geo.ts';
import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { attempt } from '../../packs/story/hooks.ts';
import { clearArea } from '../hooks.ts';
import { questWorld } from '../index.ts';
import { inLane } from '../sight.ts';

const EVERY = 0.5, ROUND = 30;

const at = (v: Vehicle): XZ => [v.position.x, v.position.z];

export function obstructs(ctx: Ctx, p: XZ, yaw: number) {
  const hit = ctx.geo?.nearestRoad?.(p[0], p[1], 30, isDrivable);
  return !!hit && hit.dist < hit.road.width / 2 + 0.8 && inLane(hit, yaw);
}

interface Watch { t: number; off?: () => void; spot?: XZ; jam: boolean }

export class Kerb {
  private w: Watch = { t: 0, jam: false };
  private ctx: Ctx;
  constructor(ctx: Ctx) { this.ctx = ctx; }

  get blocking() { return this.w.jam; }

  check(v: Vehicle) {
    const w = this.w, p = at(v), jam = v.driver !== 'player' && obstructs(this.ctx, p, v.yaw ?? 0);
    if (w.off && (!jam || !w.spot || Math.hypot(w.spot[0] - p[0], w.spot[1] - p[1]) > 5)) this.lift();
    w.jam = jam;
    if (jam && !w.off) { w.spot = p; w.off = attempt(() => clearArea(this.ctx, { at: p, r: ROUND }, { traffic: 'closed' }, (q, r) => questWorld(this.ctx).seen(q, r)).off); }
  }

  tend(v: Vehicle, dt: number) {
    const w = this.w;
    if ((w.t -= dt) > 0) return true;
    w.t = EVERY;
    this.check(v);
    if (!w.jam) return true;
    const W = questWorld(this.ctx), p = at(v);
    if (W.seen(p, 3)) return true;
    const q = attempt(() => this.ctx.services.vehicles.findSpawnSpot?.(v.kind, p[0], p[1], { yaw: v.yaw, radius: 40, where: 'curb' }));
    if (!q || obstructs(this.ctx, [q.x, q.z], q.yaw) || W.seen([q.x, q.z], 3)) { this.lift(); return false; }
    v.place(q.x, q.y, q.z, q.yaw, 0);
    this.lift();
    return true;
  }

  lift() { this.w.off?.(); this.w.off = undefined; this.w.spot = undefined; this.w.jam = false; }
}

export function kerbNear(ctx: Ctx, kind: Vehicle['kind'], p: XZ, yaw: number) {
  if (!obstructs(ctx, p, yaw)) return null;
  const q = attempt(() => ctx.services.vehicles.findSpawnSpot?.(kind, p[0], p[1], { yaw, radius: 12, where: 'curb' }));
  return q && Math.hypot(q.x - p[0], q.z - p[1]) < 12 && !obstructs(ctx, [q.x, q.z], q.yaw) ? q : null;
}
