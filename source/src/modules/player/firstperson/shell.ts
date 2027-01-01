import type * as THREE from 'three/webgpu';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { fit, INSIDE } from '../../vehicles/shell/inside.ts';
import type { Car } from '../../vehicles/vehicle.ts';

export class Shell {
  private car: Car | null = null;
  private hidden: THREE.Object3D[] = [];
  constructor(_ctx: Ctx) {}

  has(v: Vehicle | null) { return !!v?.cabin && v.kind !== 'bike' && v.kind !== 'scooter' && fit(v as Car); }

  hold(v: Vehicle | null, _dt: number) {
    const car = v as Car | null;
    if (car !== this.car) {
      this.leave();
      if (car) { this.car = car; car.object.userData[INSIDE] = true; }
    }
    if (!car) return;
    const own = car.rider?.object;
    if (own) own.visible = false;
    const seat = car.cabin?.find('driver')?.at ?? car.seat;
    if (!seat) return;
    for (const o of car.object.children) {
      if (o === own || o.name !== 'character' || !o.visible) continue;
      if (Math.abs(o.position.x - seat.x) < 0.3 && Math.abs(o.position.z - seat.z) < 0.45) { o.visible = false; this.hidden.push(o); }
    }
  }

  get held(): Vehicle | null { return this.car; }

  private leave() {
    const car = this.car;
    if (!car) return;
    this.car = null;
    delete car.object.userData[INSIDE];
    if (car.rider) car.rider.object.visible = true;
    for (const o of this.hidden) o.visible = true;
    this.hidden.length = 0;
  }
}
