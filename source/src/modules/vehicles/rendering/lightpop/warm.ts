import * as THREE from 'three/webgpu';
import type { Ctx } from '../../../../core/types.ts';
import { aimHeadlamps } from '../../carlights.ts';
import type { Car } from '../../vehicle.ts';

const UP = 0.3, DOWN = 0.2;
const JUMP = 30, QUIET = 0.2;

const base = new THREE.Matrix4();
const FULL = [0, 0];

export class WarmLamps {
  private car: Car | null = null;
  private level = 0;
  private full = 0;
  private always: boolean;
  private quiet = QUIET;
  private x = 0;
  private z = 0;

  constructor(ctx: Pick<Ctx, 'config' | 'events'>) {
    this.always = !!ctx.config.capture;
    ctx.events?.on('player:teleport', () => { this.quiet = QUIET; });
  }

  step(light: THREE.SpotLight, car: Car | null, dt: number) {
    let snap = this.always || this.quiet > 0;
    this.quiet = Math.max(0, this.quiet - dt);
    if (car !== this.car) { this.car = car; this.level = this.full = 0; }
    else if (car && Math.hypot(car.position.x - this.x, car.position.z - this.z) > JUMP) snap = true;
    if (!car) return;
    this.x = car.position.x; this.z = car.position.z;
    const two = car.spec.two ? 1 : 0, given = light.intensity;
    if (!FULL[two]) { aimHeadlamps(light, car.model, car.object.matrix, 1, !!two); FULL[two] = light.intensity; light.intensity = given; }
    const asked = given / FULL[two];
    if (asked > 0) this.full = asked;
    this.level = snap ? (asked > 0 ? 1 : 0) : Math.min(1, Math.max(0, this.level + (asked > 0 ? dt / UP : -dt / DOWN)));
    const k = this.full * this.level * this.level * (3 - 2 * this.level);
    light.userData.share = k;
    if (k === asked) return;
    if (asked > 0) light.intensity *= k / asked;
    else aimHeadlamps(light, car.model, base.copy(car.object.matrix), k, !!car.spec.two);
  }
}
