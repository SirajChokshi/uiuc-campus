import { boundsOf, SpatialHash, yawForward } from '../../../../core/geo.ts';
import type { Ctx } from '../../../../core/types.ts';
import { clamp } from '../../nav.ts';

export const GLOW: Record<string, [range: number, ahead: number]> = {
  lamp: [24, 2.3], post_lamp: [15, 0], lot_lamp: [28, 0], floodlight: [45, 10], bike_shelter: [10, 0],
};
const FARTHEST = 56;

export const ramp = (v: number, a: number, b: number) => clamp((v - a) / (b - a), 0, 1);

export const dusk = (night: number) => ramp(night, 0.4, 0.8);

export const glow = (d: number, range: number) => clamp((range * 0.85 - d) / (range * 0.5), 0, 1);

interface Lamp { x: number; z: number; range: number }

export class Lamps {
  private ctx: Ctx;
  private open: (ax: number, az: number, bx: number, bz: number) => boolean;
  private near: Lamp[] = [];
  private at = [Infinity, 0];
  private mapped: SpatialHash<Lamp> | null = null;

  constructor(ctx: Ctx, open: (ax: number, az: number, bx: number, bz: number) => boolean) { this.ctx = ctx; this.open = open; }

  light(x: number, z: number) {
    if (Math.hypot(x - this.at[0], z - this.at[1]) > 15) { this.at = [x, z]; this.near = this.gather(x, z, FARTHEST + 15); }
    let best = 0;
    for (const l of this.near) {
      const d = Math.hypot(l.x - x, l.z - z), g = glow(d, l.range);
      if (g > best && (d < 4 || this.open(l.x, l.z, x, z))) best = g;
    }
    return best;
  }

  private gather(x: number, z: number, r: number): Lamp[] {
    const world = this.ctx.services.world;
    if (world?.propsNear) {
      const out: Lamp[] = [];
      for (const p of world.propsNear(x, z, r)) {
        const g = GLOW[p.kind];
        if (!g) continue;
        const [fx, fz] = yawForward(p.yaw);
        out.push({ x: p.x + fx * g[1], z: p.z + fz * g[1], range: g[0] });
      }
      return out;
    }
    if (!this.mapped) {
      this.mapped = new SpatialHash<Lamp>(32);
      for (const p of this.ctx.data?.props ?? []) if (p.kind === 'lamp' && p.at) this.mapped.insert({ x: p.at[0], z: p.at[1], range: p.tags?.lamp_use === 'walkway' ? 15 : 24 }, boundsOf([p.at]));
    }
    return this.mapped.query(x, z, r);
  }
}
