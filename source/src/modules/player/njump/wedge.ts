import type { RAPIER, V3 } from '../../../core/physics.ts';

const PATIENCE = 0.2;

class Wedge {
  private still = 0;
  private x = 0; private y = 0; private z = 0;

  rests(f: V3, dy: number, dt: number) {
    const moved = Math.hypot(f.x - this.x, f.y - this.y, f.z - this.z);
    this.x = f.x; this.y = f.y; this.z = f.z;
    this.still = dy < -0.5 * dt && moved < 0.15 * dt ? this.still + dt : 0;
    if (this.still < PATIENCE) return false;
    this.still = 0;
    return true;
  }
  reset() { this.still = 0; }
}

const wedges = new WeakMap<RAPIER.Collider, Wedge>();

export function wedged(self: RAPIER.Collider, f: V3, grounded: boolean, dy: number, dt: number) {
  let w = wedges.get(self);
  if (grounded) { w?.reset(); return true; }
  if (!w) wedges.set(self, (w = new Wedge()));
  return w.rests(f, dy, dt);
}
