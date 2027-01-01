import type { Vector3 } from 'three';
import { clamp, follow, ramp } from '../drive/tune.ts';

const GENTLE = 0.035;
const felt = (g: number) => Math.sign(g) * Math.min(0.35, Math.max(0, Math.abs(g) - GENTLE));

export class Slopes {
  along = 0; across = 0;
  drag = 0;
  grip = 1;

  reset() { this.along = this.across = this.drag = 0; this.grip = 1; }

  step(dt: number, n: Vector3, dx: number, dz: number, v: number, top: number, turn: number, push: number, decel: number, grounded: boolean) {
    const ok = grounded && n.y > 0.7;
    const along = ok ? -(n.x * dx + n.z * dz) / n.y : this.along, across = ok ? (n.x * dz - n.z * dx) / n.y : this.across;
    this.along = follow(this.along, along, 5, dt); this.across = follow(this.across, across, 5, dt);
    if (!ok) { this.drag = 0; this.grip = 1; return; }
    const a = felt(this.along), c = felt(this.across);
    if (a > 0) {
      const pull = 6 * a;
      this.drag = push > 0 ? Math.min(pull, push * 0.4) : pull * ramp(v, 0, 2);
    } else if (a < 0) {
      const pull = -4.5 * a * ramp(v, 2, 8) * (1 - ramp(v, top * 0.9, top));
      this.drag = -Math.min(pull, Math.max(0, decel) + 0.6);
    } else this.drag = 0;
    this.grip = 1 + clamp(turn * v * 0.1, -1, 1) * clamp(c * 0.8, -0.12, 0.12);
  }
}
