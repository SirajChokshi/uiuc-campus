
export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
export const ramp = (a: number, b: number, x: number) => clamp((x - a) / (b - a), 0, 1);

export class Feel {
  speed = 0;
  accel = 0;
  lat = 0;
  heave = 0;
  rolled = 0;
  time = 0;
  private vy = 0;
  private y = NaN;

  sense(speed: number, accel: number, yawRate: number, y: number, heaveV: number, dt: number) {
    this.speed = speed; this.accel = clamp(accel, -14, 14); this.lat = clamp(yawRate * speed, -14, 14);
    this.time += dt; this.rolled += Math.abs(speed) * dt;
    if (!(dt > 0)) return;
    const vy = (Number.isFinite(this.y) ? clamp((y - this.y) / dt, -8, 8) : 0) + heaveV;
    this.y = y;
    const a = clamp((vy - this.vy) / dt, -30, 30);
    this.vy = vy;
    this.heave += (a - this.heave) * Math.min(1, dt * 20);
  }
  forget() { this.y = NaN; this.vy = this.heave = 0; }

  road(phase: number) {
    const r = this.rolled + phase;
    return (Math.sin(r * 1.7) * Math.sin(r * 0.63 + 1.3) * 0.7 + Math.sin(r * 4.1 + phase) * 0.3) * ramp(1, 12, Math.abs(this.speed));
  }
  gust(phase: number) {
    const t = this.time + phase;
    return Math.sin(t * 13.1) * 0.5 + Math.sin(t * 21.7 + 1.1) * 0.3 + Math.sin(t * 5.3 + 2) * 0.4;
  }
}

export class Hinge {
  x = 0; v = 0; rest = 0; lo = 0; hi = 1; k = 60; damp = 6; bounce = 0.35;

  set(rest: number, lo: number, hi: number, k: number, damp: number, bounce = 0.35) {
    this.rest = rest; this.lo = lo; this.hi = hi; this.k = k; this.damp = damp; this.bounce = bounce;
    return this;
  }

  step(dt: number, a: number, goal = this.rest) {
    for (let left = Math.min(dt, 0.1); left > 1e-6; left -= 1 / 90) {
      const h = Math.min(left, 1 / 90);
      this.v += ((goal - this.x) * this.k + a - this.v * this.damp) * h;
      this.x += this.v * h;
      if (this.x < this.lo) { this.x = this.lo; if (this.v < 0) this.v *= -this.bounce; }
      else if (this.x > this.hi) { this.x = this.hi; if (this.v > 0) this.v *= -this.bounce; }
    }
  }
}

export function swingBumper(drop: Hinge, out: Hinge, F: Feel, end: number, dt: number) {
  const air = ramp(4, 28, Math.abs(F.speed)), rough = F.road(end * 3.1);
  drop.step(dt, F.heave * 0.5 - F.accel * end * 0.12 + rough * 7 + F.gust(end) * air * 3);
  out.step(dt, -F.accel * end * 0.25 + rough * 1.5, out.rest - end * Math.sign(F.speed) * air * 0.04);
}

export function swingLid(h: Hinge, F: Feel, end: number, dt: number) {
  const air = end > 0 ? ramp(6, 26, F.speed) : ramp(8, 28, Math.abs(F.speed)) * 0.5;
  const rough = F.road(end * 5.7);
  const push = -F.heave * 0.35 + F.accel * end * 0.08 + rough * 4 + F.gust(end * 2) * air * 9;
  h.step(dt, push, h.rest + air * (end > 0 ? 0.035 : 0.015));
}

export function swingDoor(h: Hinge, F: Feel, side: number, dt: number) {
  const fling = F.lat * side, air = ramp(5, 25, F.speed);
  h.step(dt, fling * 0.45 - F.accel * 0.3 + F.road(side) * 0.8, h.rest - air * 0.03);
}

export function swingMirror(h: Hinge, F: Feel, side: number, dt: number) {
  h.step(dt, F.heave * 1.2 + F.lat * side * 0.8 - F.accel * 0.6 + F.road(side * 7) * 14 + F.gust(side) * ramp(8, 25, Math.abs(F.speed)) * 8);
}
