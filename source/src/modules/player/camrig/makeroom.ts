import type { V3 } from '../../../core/physics.ts';

export class MakeRoom {
  x = 0;
  z = 0;
  speed = 0;
  private armed = 0;
  private calm = 9;
  private n = { x: 0, z: 0 };
  private waited = 0;
  private left = 0;
  private lastX = 0;
  private lastZ = 0;
  private again = false;

  get going() { return this.speed > 0; }

  reset() { this.speed = this.armed = this.waited = this.left = 0; this.again = false; }

  update(dt: number, at: V3, yaw: number, turned: number, room: number, may: boolean, way: (at: V3, x: number, z: number, most: number) => number, out?: (at: V3, yaw: number, n: { x: number; z: number }) => boolean) {
    if (!may) { this.reset(); return; }
    if (this.speed > 0) {
      const went = Math.hypot(at.x - this.lastX, at.z - this.lastZ);
      this.lastX = at.x; this.lastZ = at.z;
      this.left -= went; this.waited += dt;
      if (this.left <= 0 || this.waited > 1.2 || (room > 1.6 && this.calm >= 0.05)) this.reset();
      else if (this.x * -Math.sin(yaw) + this.z * -Math.cos(yaw) < 0.3) { this.reset(); this.armed = 1; this.again = true; }
      return;
    }
    this.calm = Math.abs(turned) > 0.5 * dt ? 0 : this.calm + dt;
    this.armed = Math.min(3, Math.max(0, this.armed + Math.abs(turned) - dt * 0.5));
    const moving = this.calm < 0.05;
    if (!moving && this.waited < 0) this.waited = 0;
    this.waited = this.armed > 0.8 && room < (moving ? 0.6 : 0.9) ? this.waited + dt : 0;
    if (this.waited < 0.05 || (moving && this.again)) return;
    let x = 0, z = 0, far = 0;
    if (moving) {
      if (!out || !out(at, yaw, this.n)) { this.waited = -0.2; return; }
      yaw = Math.atan2(-this.n.x, -this.n.z);
    }
    for (const a of [0, 0.5, -0.5]) {
      x = -Math.sin(yaw + a); z = -Math.cos(yaw + a);
      if ((far = way(at, x, z, Math.min(1, 1.25 - room))) >= 0.35) break;
    }
    this.armed = this.waited = 0; this.again = false;
    if (far < 0.35) return;
    this.x = x; this.z = z; this.speed = 1.6; this.left = far - 0.12;
    this.lastX = at.x; this.lastZ = at.z;
  }
}
