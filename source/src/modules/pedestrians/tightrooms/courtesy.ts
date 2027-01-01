
export class Courtesy {
  private held = 0;
  private pass = 0;

  holdOff(p: { x: number; z: number }, ox: number, oz: number, fx: number, fz: number, dt: number, gap = 0.62) {
    const dx = p.x - fx, dz = p.z - fz, d = Math.hypot(dx, dz), was = Math.hypot(ox - fx, oz - fz);
    if (d >= gap || d >= was) {
      if (was > gap + 0.25) this.held = this.pass = 0;
      return;
    }
    if (this.pass > 0) { this.pass = Math.max(0, this.pass - dt); return; }
    if ((this.held += dt) > 0.6) { this.held = 0; this.pass = 1.5; return; }
    if (d < 1e-4) { p.x = ox; p.z = oz; return; }
    const keep = Math.min(gap, was) / d;
    p.x = fx + dx * keep; p.z = fz + dz * keep;
  }
}
