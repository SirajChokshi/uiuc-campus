export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
export const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
export const ramp = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export class Spring {
  x = 0;
  v = 0;
  set(x: number) { this.x = x; this.v = 0; return x; }
  to(goal: number, time: number, dt: number, maxSpeed = Infinity) {
    if (dt <= 0) return this.x;
    const w = 2 / time, k = Math.exp(-w * dt), span = maxSpeed * time;
    const g = this.x + clamp(goal - this.x, -span, span), d = this.x - g;
    const v = d * this.v < 0 && Math.abs(this.v) > w * Math.abs(d) ? -w * d : d === 0 ? 0 : this.v;
    const t = (v + w * d) * dt;
    this.v = (v - w * t) * k;
    this.x = g + (d + t) * k;
    return this.x;
  }
}

export class Track {
  x = 0;
  v = 0;
  rate = 0;
  private last = 0;
  private sensed = 0;
  set(x: number) { this.x = this.last = x; this.v = this.rate = this.sensed = 0; return x; }
  shiftLast(by: number) { this.last += by; }
  to(goal: number, time: number, dt: number, ff = 0.8, sense = 8, most = Infinity) {
    if (dt <= 0) return this.x;
    this.sensed += ((goal - this.last) / dt - this.sensed) * damp(sense, dt);
    this.rate = clamp(this.sensed, -most, most);
    this.last = goal;
    const carry = this.rate * ff, w = 2 / time, k = Math.exp(-w * dt);
    const g = goal - carry * dt, d = this.x - g, u = this.v - carry, t = (u + w * d) * dt;
    this.v = (u - w * t) * k + carry;
    this.x = goal + (d + t) * k;
    return this.x;
  }
}

export const wander = (t: number, seed: number) =>
  Math.sin(t + seed) * 0.5 + Math.sin(t * 2.31 + seed * 1.7) * 0.32 + Math.sin(t * 4.13 + seed * 2.9) * 0.18;

export const rampArea = (from: number, rise: number, dt: number) => {
  const up = Math.min(dt, (1 - from) * rise);
  return up * (from + (up / rise) / 2) + (dt - up);
};
