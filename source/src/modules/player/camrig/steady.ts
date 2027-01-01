import { clamp, damp, ease } from './math.ts';

const TICK = 1 / 60;

export class Steady {
  x = 0;
  v = 0;
  rate = 0;
  private last = 0;
  private since = 0;

  set(x: number) { this.x = this.last = x; this.v = this.rate = this.since = 0; return x; }
  skip(by: number) { this.last += by; }

  to(goal: number, dt: number, lag: number, trail: number, gain: number, most: number, push: number) {
    if (dt <= 0) return this.x;
    this.since += dt;
    const moved = goal - this.last;
    if (this.since > TICK * 0.75 && (moved !== 0 || this.since > TICK * 1.5)) {
      const r = clamp(moved / this.since, -3, 3);
      this.rate += (r - this.rate) * damp(r * this.rate <= 0 || Math.abs(r) < Math.abs(this.rate) ? 14 : 5, this.since);
      this.last = goal; this.since = 0;
    }
    const carry = lag > 0 ? this.rate : 0, behind = lag > 0 ? trail * Math.tanh((carry * lag) / trail) : 0;
    const n = Math.ceil(dt / 0.0085), h = dt / n, from = goal - this.rate * dt - behind;
    for (let i = 1; i <= n; i++) {
      const err = from + this.rate * h * i - this.x, a = Math.abs(err);
      const close = Math.min(a * gain, Math.sqrt(1.3 * push * a));
      const want = clamp(carry + Math.sign(err) * close, -most, most);
      this.v += clamp((want - this.v) * damp(16, h), -push * h, push * h);
      this.x += this.v * h;
    }
    return this.x;
  }
}

export class Homecoming {
  private t = -1;
  private span = 1;
  private yaw = 0;
  private pitch = 0;
  outYaw = 0;
  outPitch = 0;

  get going() { return this.t >= 0; }
  stop() { this.t = -1; }
  start(yaw: number, pitch: number, span = Math.min(2.4, 0.8 + Math.max(Math.abs(yaw), Math.abs(pitch)) * 0.75)) {
    this.t = 0; this.yaw = this.outYaw = yaw; this.pitch = this.outPitch = pitch; this.span = span;
  }
  step(dt: number) {
    this.t += dt;
    const left = 1 - ease(Math.min(1, this.t / this.span));
    this.outYaw = this.yaw * left; this.outPitch = this.pitch * left;
    if (this.t >= this.span) this.t = -1;
  }
}
