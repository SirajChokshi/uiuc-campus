import { clamp, damp, ease } from '../../motionfx/pose.ts';
import { Mass } from './spring.ts';

export class Idle {
  weight = 0;
  breath = 0; effort = 0;
  glance = 0; nod = 0; roll = 0; shrug = 0;
  get aim() { return this.look; }
  private r: number;
  private side = -1; private hold = 0.4; private goal = -0.6; private look = 0; private lookHold = 0.8; private dip = 0;
  private w = new Mass(); private g = new Mass(); private n = new Mass(); private s = new Mass();
  private phase = 0; private t = 0; private fidget = 0; private next = 5;

  constructor(seed: number) { this.r = (Math.floor(seed * 2 ** 30) % 2147483646) + 1; }

  private rand() { this.r = (this.r * 16807) % 2147483647; return this.r / 2147483647; }

  reset() { this.w.clear(); this.g.clear(); this.n.clear(); this.s.clear(); this.weight = this.glance = this.nod = this.roll = this.shrug = 0; }

  settle() { this.hold = Math.min(this.hold, 0.15); this.lookHold = Math.min(this.lookHold, 0.3); this.next = Math.min(this.next, 0.5); }

  update(dt: number, speed: number) {
    if (dt <= 0) return;
    this.t += dt;
    const load = ease(2.5, 7.5, speed);
    this.effort += (load - this.effort) * damp(load > this.effort ? 0.5 : 0.12, dt);
    const rate = 0.24 + 0.5 * this.effort;
    this.phase = (this.phase + dt * rate) % 1;
    const p = this.phase;
    this.breath = p < 0.4 ? ease(0, 0.4, p) : 1 - ease(0.4, 1, p);

    this.hold -= dt;
    if (this.hold <= 0) {
      this.side = -this.side;
      this.goal = this.side * (0.6 + 0.4 * this.rand());
      if (this.rand() < 0.1) this.goal *= 0.4;
      this.hold = 1.4 + 1.6 * this.rand();
    }
    const drift = 0.45 * Math.sin(this.t * 1.2 + 0.5) + 0.2 * Math.sin(this.t * 2.1 + 1);
    this.weight = this.w.step(this.goal + drift, 3.2, 1, dt);

    this.lookHold -= dt;
    if (this.lookHold <= 0) {
      this.look = this.rand() < 0.35 ? 0 : (this.rand() * 2 - 1);
      this.dip = this.rand() * 1.4 - 0.5;
      this.lookHold = 1.2 + 2 * this.rand();
    }
    this.glance = this.g.step(this.look, 4.5, 0.95, dt);
    this.nod = this.n.step(this.dip, 4, 1, dt);

    this.next -= dt;
    if (this.next <= 0) { this.fidget = 1.4; this.next = 5 + 5 * this.rand(); }
    this.fidget = Math.max(0, this.fidget - dt);
    const u = 1 - this.fidget / 1.4, env = this.fidget > 0 ? Math.sin(Math.PI * u) : 0;
    this.roll = this.s.step(env * Math.sin(u * Math.PI * 2), 8, 1, dt);
    this.shrug = clamp(env * 0.8);
  }
  sway(k: number) { return Math.sin(this.t * 0.9 * k + k) * 0.6 + Math.sin(this.t * 1.7 * k + 2 * k) * 0.4; }
}
