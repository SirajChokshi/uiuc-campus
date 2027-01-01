import type { Vehicle } from '../../vehicles/api.ts';

const SPAN = 0.7;

export const sharedSpins = new WeakSet<Vehicle>();

export class Jolt {
  t = 0;
  readonly v: Vehicle;
  private dir: number;
  private power: number;
  private drag: number;
  constructor(v: Vehicle, dir: number, power: number, drag: number) { this.v = v; this.dir = dir; this.power = power; this.drag = drag; }

  step(dt: number, counter: boolean) {
    const b = this.v.body;
    if (this.power && sharedSpins.has(this.v)) return false;
    if ((this.t += dt) > SPAN || !b || !b.isValid()) return false;
    if (this.v.handling?.airborne) return true;
    const ease = (Math.sin((Math.PI * this.t) / SPAN) * Math.PI) / (2 * SPAN);
    const a = this.dir * this.power * (counter ? 0.55 : 1) * ease * dt;
    if (a) {
      const q = b.rotation(), sn = Math.sin(a / 2), cs = Math.cos(a / 2);
      b.setRotation({ x: cs * q.x + sn * q.z, y: cs * q.y + sn * q.w, z: cs * q.z - sn * q.x, w: cs * q.w - sn * q.y }, true);
      const w = b.angvel();
      b.setAngvel({ x: w.x, y: a / Math.max(dt, 1e-3), z: w.z }, true);
    }
    const l = b.linvel(), c = Math.cos(a * 0.5), s = Math.sin(a * 0.5), k = Math.max(0, 1 - this.drag * ease * dt);
    b.setLinvel({ x: (l.x * c + l.z * s) * k, y: l.y, z: (l.z * c - l.x * s) * k }, true);
    return true;
  }
  get way() { return this.dir; }
}
