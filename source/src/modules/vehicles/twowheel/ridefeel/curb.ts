const EVERY = 0.1, OVER = 3;

export class CurbSense {
  private past = [0, 0, 0];
  private n = 0;
  private x = 0; private z = 0;
  private quiet = 0;

  reset() { this.n = 0; this.quiet = 0; }

  step(x: number, z: number, lift: (x: number, z: number) => number) {
    const d = Math.hypot(x - this.x, z - this.z);
    if (!this.n || d > 4) { this.past.fill(lift(x, z)); this.n = 1; this.quiet = 0; this.x = x; this.z = z; return 0; }
    const k = Math.floor(d / EVERY);
    if (!k) return 0;
    const ux = ((x - this.x) / d) * EVERY, uz = ((z - this.z) / d) * EVERY;
    let found = 0;
    for (let i = 0; i < k; i++) {
      this.x += ux; this.z += uz;
      const h = lift(this.x, this.z), slot = this.n++ % OVER, base = this.past[slot];
      this.past[slot] = h;
      if (this.quiet > 0) { this.quiet -= EVERY; continue; }
      const rise = h - base;
      if (Math.abs(rise) <= 0.07) continue;
      const whole = lift(this.x + ux * 2, this.z + uz * 2) - base;
      this.quiet = 0.8;
      if (Math.abs(whole) > 0.07 && Math.abs(whole) < 0.45) found = whole;
    }
    return found;
  }
}
