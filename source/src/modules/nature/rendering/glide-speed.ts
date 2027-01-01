

export const LASTS = 0.4;
const STRETCH = 1.15;
const MOST = 0.35;
const CALM = 8;
const EASE = 6;

export class Pace {
  speed = 0;
  private used = 0;
  private x = NaN; private y = 0; private z = 0;

  follow(eye: { x: number; y: number; z: number }, dt: number): boolean {
    const d = Math.hypot(eye.x - this.x, eye.y - this.y, eye.z - this.z);
    this.x = eye.x; this.y = eye.y; this.z = eye.z;
    if (!(d < 20)) { this.speed = 0; return false; }
    if (dt <= 0) return false;
    const v = d / dt;
    this.speed = v > this.speed ? this.speed + (v - this.speed) * Math.min(1, dt * 4) : Math.max(v, this.speed - EASE * dt);
    if (this.speed < 0.5 && v < 0.5) this.speed = 0;
    return Math.max(this.speed, this.used) > CALM && Math.abs(this.speed - this.used) > 1.5;
  }
  use() { this.used = this.speed; }

  from(end: number, usual: number, floor = 0) {
    const wide = Math.min(end * MOST, this.used * LASTS * STRETCH, end - floor);
    return wide > end * usual ? end - wide : end * (1 - usual);
  }
}
