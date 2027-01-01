import type { Ctx } from '../../../core/types.ts';
import { inDoorway, walkAboard, walkOff } from '../../player/ncam/buswalk.ts';
import type { DoorGrip } from '../../vehicles/api.ts';
import type { LiveBus } from '../fleet.ts';
import type { Site } from '../layout.ts';

const SEEN = 40;

const sideOf = (b: LiveBus, x: number, z: number) => (z - b.z) * b.dx - (x - b.x) * b.dz;

export function byDoors(b: LiveBus, x: number, z: number, site?: Site) {
  const side = sideOf(b, x, z);
  if (side >= 0) return true;
  return !!site && sideOf(b, site.x, site.z) < -b.vehicle.size.x / 2;
}

export function boardByDoor(ctx: Ctx, b: LiveBus, go: () => void) { walkAboard(ctx.services.player, b.vehicle, go); }

export function leaveByDoor(ctx: Ctx, b: LiveBus) { if (b.trip.dwelling) walkOff(ctx.services.player, b.vehicle); }

export const passing = (ctx: Ctx, b: LiveBus | null) => !!b && inDoorway(ctx.services.player, b.vehicle);

export function waitsFor(ctx: Ctx, b: LiveBus) {
  if (!inDoorway(ctx.services.player, b.vehicle)) return false;
  b.dwell = Math.max(b.dwell, 0.6);
  return true;
}

class OpenDoors {
  private ctx: Ctx;
  private open = new Map<LiveBus, { grip: DoorGrip; age: number }>();
  constructor(ctx: Ctx) { this.ctx = ctx; }

  update(dt: number, buses: readonly LiveBus[], ride: LiveBus | null) {
    const p = this.ctx.services.player, foot = p.mode === 'foot' && !this.ctx.services.interiors?.inside;
    const wanted = (b: LiveBus) => b.trip.dwelling && (b === ride || inDoorway(p, b.vehicle) || (foot && Math.hypot(b.x - p.position.x, b.z - p.position.z) < SEEN));
    for (const [b, o] of this.open) {
      if ((o.age += dt) < 10 && buses.includes(b) && wanted(b)) continue;
      o.grip.release(); this.open.delete(b);
    }
    if (!foot && !ride) return;
    for (const b of buses) {
      if (this.open.has(b) || !wanted(b)) continue;
      const grip = b.vehicle.doors?.use('driver', { sound: false, seconds: 1, keys: [0, 0.1, 0.9, 1], progress: () => 0.5 });
      if (grip) this.open.set(b, { grip, age: 0 });
    }
  }
}

const kept = new WeakMap<Ctx, OpenDoors>();
export function openDoors(ctx: Ctx, dt: number, buses: readonly LiveBus[], ride: LiveBus | null) {
  let d = kept.get(ctx);
  if (!d) kept.set(ctx, (d = new OpenDoors(ctx)));
  d.update(dt, buses, ride);
}
