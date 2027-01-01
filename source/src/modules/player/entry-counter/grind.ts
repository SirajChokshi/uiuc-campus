import type { Coming, Puppet } from '../brawl/api.ts';
import { clamp } from '../melee/rules.ts';

export class Grind {
  private run = 0; private since = 9; private over = 0; private slips = 0; private after = false;

  tick(f: Puppet, dt: number) {
    const after = f.state === 'strike' || f.state === 'recover';
    if (after && !this.after && f.went === 'evaded') this.slips = Math.min(2, this.slips + 1);
    this.after = after;
    this.since += dt;
    if (f.state !== 'down' && f.state !== 'rising') { this.over = Math.max(0, this.over - dt * 0.25); this.slips = Math.max(0, this.slips - dt * 0.08); }
  }

  saw(c: Coming, earned: boolean) {
    if (earned || this.since > 1.1) this.run = 0;
    if (earned || c.m.name === 'haymaker') return;
    this.since = 0; this.run++;
    if (this.run > 2 || (this.run > 1 && c.step <= 1)) this.over = Math.min(6, this.over + 1);
  }

  get keep() { return 1 - 0.7 * clamp((this.over - 0.5) / 1.5, 0, 1) * clamp(this.slips * 1.5, 0, 1); }
}
