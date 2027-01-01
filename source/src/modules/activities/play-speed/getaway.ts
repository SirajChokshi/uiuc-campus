import type { Body, Field } from '../packs/racing/driver.ts';
import { clamp, REFERENCE, type Track } from '../packs/racing/track.ts';

interface Racer { readonly t: Track; readonly s: number; readonly v: number; readonly halfL: number }

const HOLD = 3.5, SETTLE = 3;

const ceilings = new WeakMap<Track, Float32Array>();
function ceiling(t: Track) {
  let c = ceilings.get(t);
  if (!c) {
    const f = t.ch.bike ? REFERENCE.bike : REFERENCE.car;
    c = t.profile(t.ch.bike ? 15.5 : 58, t.ch.bike ? 8 : 12, f.brake, 0, false, true);
    ceilings.set(t, c);
  }
  return c;
}

export class Getaway {
  pull = 0;
  private age = 0;
  private was = 0;
  private surge = 0;
  private held = 0;
  private going = false;
  private shadow = 0;
  private gained = 0;
  private repay: boolean;

  constructor(repay = true) { this.repay = repay; }

  get on() { return this.going && this.age < HOLD; }

  pace(d: Racer, f: Field, goal: number, own: number, dt: number) {
    this.age += dt;
    this.pull = 0;
    const t = d.t, bike = t.ch.bike, u = bike ? 0.45 : 1;
    if (this.age > HOLD + SETTLE) {
      if (!this.repay || this.gained <= 0) return goal;
      const ease = goal * 0.08;
      this.gained -= ease * dt;
      return goal - ease;
    }
    const c = ceiling(t), top = Math.min(c[t.i(d.s)], c[t.i(d.s + Math.max(0, d.v) * 0.35)]);
    let want = 0;
    if (this.age < HOLD) {
      let p: Body | undefined;
      for (const q of f.bodies) if (q.player) { p = q; break; }
      if (p) {
        if (this.age > 0.1) this.surge += (clamp((p.v - this.was) / dt, 0, bike ? 10 : 20) - this.surge) * Math.min(1, dt * 6);
        this.was = p.v;
        if (p.v > 0.8) this.going = true;
        if (this.going) {
          const base = bike ? 6 : 10, gap = d.s - p.s - p.halfL - d.halfL, room = bike ? 3 : 7;
          want = p.v + this.surge * 0.25 + (bike ? 1 : 2.5) + clamp((room - gap) * 0.7, -2 * u, 5 * u);
          this.pull = Math.max(base, this.surge * 1.3) + (d.s > p.s && gap < room ? base * 0.3 : 0);
          want = Math.min(top, want);
          this.held = Math.min(want, d.v + 2 * u);
        }
      }
    } else if (this.held > 0) {
      this.held = Math.max(0, Math.min(this.held, d.v + 0.5) - (bike ? 1.2 : 3.5) * dt);
      want = Math.min(top, this.held);
    }
    this.shadow = goal > this.shadow ? Math.min(goal, this.shadow + own * dt) : Math.max(goal, this.shadow - t.ch.brake * dt);
    this.gained = clamp(this.gained + (d.v - this.shadow) * dt, 0, 100 * u);
    return Math.max(goal, want);
  }
}
