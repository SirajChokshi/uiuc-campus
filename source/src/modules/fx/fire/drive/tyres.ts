import type { V3 } from '../../../../core/physics.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import type { FirePatch, FireService } from '../api.ts';
import { DriveSource, clamp01, place } from './source.ts';

export class TyreSmoke {
  private src: DriveSource;
  private outs: V3[];
  private v: Vehicle;
  private wheels: [number, number][];
  private any = false;
  private floor = 0;

  constructor(v: Vehicle, wheels: [number, number][], k: number, life: number) {
    this.v = v; this.wheels = wheels;
    this.outs = wheels.map(() => ({ x: 0, y: 0.3, z: 1 }));
    const patches: FirePatch[] = wheels.map(([x, z], i) => ({ at: { x, y: 0.2, z }, width: 0.8 * k, length: 1.2 * k, shape: 'area', out: this.outs[i] }));
    this.src = new DriveSource('tyres', {
      fuel: 'vehicle', pose: (p) => place(p, this.v.position.x, this.floor, this.v.position.z, this.v.yaw),
      linger: 0.45 * life, clear: 0.4,
    }, patches);
    this.src.spec.velocity = this.src.vel;
  }

  begin() { this.src.each.fill(0); this.any = false; }

  wheel(i: number, smoke: number, heat: number, spin: number, way: number, gy: number, g: number) {
    const [x] = this.wheels[i], rear = i < (this.wheels.length === 2 ? 1 : 2), side = Math.sign(x);
    const q = this.src.patches[i], o = this.outs[i];
    q.at.x = x + side * 0.22; q.at.y = gy - g + 0.2; q.at.z = this.wheels[i][1] + (rear ? 0.35 * way : 0);
    o.x = side * 0.8; o.y = 0.4 + spin * 0.4; o.z = way * (0.3 + spin * 3);
    this.src.each[i] = clamp01(((7 + smoke * 23) / 30) * (0.75 + 0.25 * heat) * (rear ? 1 : 0.6) * (0.15 + smoke * 0.17) / 0.32);
    this.any = true;
  }

  end(s: FireService, share: number, vx: number, vz: number, g: number, mine: boolean, dt: number) {
    if (!this.any || share <= 0) { this.src.rest(dt); return; }
    this.floor = g;
    this.src.smoke = 0.8 * Math.min(1.2, share);
    this.src.soot = 0;
    this.src.spec.floor = g;
    this.src.spec.ceiling = g + 2.2;
    this.src.vel.x = vx * 1.2; this.src.vel.z = vz * 1.2;
    this.src.hold(s, mine);
  }

  stop() { this.src.end(); }
}
