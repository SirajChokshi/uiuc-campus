import { ease, wrap } from '../motionfx/pose.ts';
import type { ShiftKind } from './shift.ts';

export class Gate {
  private fuss = 0;
  private was = 0; private aim = 0; private held = 9; private free = 9; private easy = 0; private resumed = false; private glide = 0;

  reset() { this.fuss = this.was = this.aim = this.easy = 0; this.held = this.free = 9; this.resumed = false; this.glide = 0; }

  get chop() { return ease(0.9, 2.5, this.fuss); }
  get settled() { return this.free > 0.1; }

  hear(want: number, aim: number, dt: number) {
    const on = want >= 1.2, before = this.was >= 1.2;
    this.fuss = Math.max(0, this.fuss - dt * 1.8);
    if (on && !before) {
      if (this.free < 0.35 && this.fuss > 0.2) this.fuss = Math.min(4, this.fuss + 1.2);
      this.resumed = this.free < 0.35 && Math.abs(wrap(aim - this.aim)) < 0.7;
      this.held = 0;
      this.free = 0;
    } else if (!on && before) {
      this.fuss = Math.min(4, this.fuss + (this.held < 0.4 ? 1.4 : 0.5));
      this.free = 0;
    } else if (on && Math.abs(wrap(aim - this.aim)) > 1) {
      if (this.held < 0.35) this.fuss = Math.min(4, this.fuss + 1);
      this.held = 0;
    }
    if (on) { this.held += dt; this.aim = aim; } else this.free += dt;
    if (want >= 0.3 && want < 2.2) this.easy += dt;
    else if (want >= 2.4) { if (this.was < 2.4) this.glide = this.easy > 0.25 ? 0.3 : 0; this.easy = 0; }
    else if (want < 0.3) this.easy = this.glide = 0;
    if (this.held > 0.1) this.resumed = false;
    this.glide = Math.max(0, this.glide - dt);
    this.was = want;
  }

  allow(kind: ShiftKind) {
    const c = this.chop;
    switch (kind) {
      case 'start': return this.glide <= 0 && !(this.resumed && this.fuss > 1) && c < 0.45;
      case 'stop': return c < 0.2;
      case 'pivot': return c < 0.6;
      default: { const never: never = kind; return never; }
    }
  }
}
