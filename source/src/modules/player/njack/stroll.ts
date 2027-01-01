import { GROUP, type V3 } from '../../../core/physics.ts';
import type { Body } from '../body.ts';

export class Stroll {
  x = 0;
  z = 0;
  speed = 0;
  private to = { x: 0, z: 0 };
  private left = 0;
  private pace = 0;

  get going() { return this.speed > 0; }
  stop() { this.speed = 0; }

  static start(body: Body, at: V3, from: { x: number; z: number }): V3 | null {
    const mask = GROUP.static | GROUP.prop | GROUP.vehicle, back = Math.hypot(from.x - at.x, from.z - at.z);
    if (!(back >= 1.5) || back > 12) return null;
    const bx = (from.x - at.x) / back, bz = (from.z - at.z) / back;
    let best: V3 | null = null, y = at.y;
    for (let d = 0.25; d <= back + 1e-6; d += 0.25) {
      const x = at.x + bx * d, z = at.z + bz * d, f = body.floorAt(x, y + 0.4, z, 0.8);
      if (!f || !body.free(x, f.y, z, mask)) break;
      y = f.y;
      if (d >= 1.5) best = { x, y, z };
    }
    return best;
  }

  begin(from: V3, to: V3, pace: number) {
    this.to = { x: to.x, z: to.z }; this.pace = pace;
    this.left = Math.hypot(to.x - from.x, to.z - from.z) / pace + 1.5;
    this.speed = pace;
    this.step(from, 0, true);
  }

  step(at: V3, dt: number, may: boolean) {
    const dx = this.to.x - at.x, dz = this.to.z - at.z, d = Math.hypot(dx, dz);
    if (!may || d < 0.3 || (this.left -= dt) <= 0) { this.speed = 0; return false; }
    this.x = dx / d; this.z = dz / d; this.speed = this.pace;
    return true;
  }
}
