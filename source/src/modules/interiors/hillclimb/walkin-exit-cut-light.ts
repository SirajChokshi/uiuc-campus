

export const FROM = 3, TO = 0.3;
export const MOST = 0.6;
export const RATE = 1.2;

export const leadAt = (depth: number) => MOST * Math.max(0, Math.min(1, (FROM + depth) / (FROM - TO)));

export class Lead {
  v = 0;
  private on = false;

  reset() { this.v = 0; this.on = false; }

  step(dt: number, inside: boolean, depth: number, bound: boolean, away: boolean, off = false, pace = 1 / 1.5) {
    const t = Math.max(0, dt);
    if (!inside) {
      this.on = false;
      if (this.v > 0) this.v = Math.min(1, this.v + t * pace);
      return this.v;
    }
    if (bound) this.on = true;
    if (away || off) this.on = false;
    const want = this.on ? leadAt(depth) : 0, by = t * RATE;
    this.v = this.v < want ? Math.min(want, this.v + by) : Math.max(want, this.v - by);
    return this.v;
  }
}
