import type * as THREE from 'three/webgpu';
import type { Ctx } from '../../core/types.ts';
import type { DisplaySpot, VehicleDisplay } from '../vehicles/api.ts';
import { isVehicle, type Parked } from './indoor-cars.ts';
import type { Plan } from './plan.ts';
import type { Sight } from './sight.ts';

export function spotsOf(plan: Plan): DisplaySpot[] {
  const out: DisplaySpot[] = [];
  for (const it of plan.items as Parked[]) {
    if (!isVehicle(it) || !it.vehicle) continue;
    out.push({ role: it.vehicle, x: it.x, y: it.y, z: it.z, yaw: it.yaw, w: it.w, h: it.h, l: it.d, seed: Math.abs(Math.round(it.tint)), livery: it.livery, tag: it.room });
  }
  return out;
}

export class IndoorCars {
  private ctx: Ctx; private plan: Plan; private sight: Sight; private parent: THREE.Object3D;
  private shown: VehicleDisplay | null = null;
  private seen: Uint8Array | null = null;
  private key = ''; private x = 0; private z = 0; private stale = false;
  private visible = (room: number) => {
    if (this.stale) { this.stale = false; this.seen = this.sight.from(this.x, this.z, 80); }
    return !this.seen || !!this.seen[room];
  };

  constructor(ctx: Ctx, plan: Plan, sight: Sight, parent: THREE.Object3D) {
    this.ctx = ctx; this.plan = plan; this.sight = sight; this.parent = parent;
  }

  sync() {
    const spots = spotsOf(this.plan), key = spots.map((s) => `${s.role}${s.x.toFixed(1)},${s.z.toFixed(1)}`).join(';');
    if (key === this.key) return;
    this.dispose();
    this.key = key;
    if (!spots.length) return;
    this.shown = this.ctx.services.vehicles?.display?.(spots, this.visible) ?? null;
    if (this.shown) this.parent.add(this.shown.group);
  }

  update(cam: THREE.Camera) {
    if (!this.shown) return;
    const e = cam.matrixWorld.elements;
    [this.x, this.z] = this.plan.frame.toLocal(e[12], e[14]);
    this.stale = true;
    this.shown.update(cam);
  }

  dispose() { this.shown?.dispose(); this.shown = null; this.key = ''; }
}
