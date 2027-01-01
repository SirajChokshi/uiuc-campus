import { hardness, mix } from '../../../../packs/jobs/rules.ts';
import type { Chase } from '../../contract.ts';

const SLOWING = 7;
const GRACE = 3;

export class Stall {
  private t = -1; private cap = Infinity; private mine = Infinity; private held = 0;
  private readonly hold: number;

  constructor(level: number) { this.hold = mix(4.5, 3.5, hardness(level)); }

  get on() { return this.t >= 0; }

  start(c: Chase) { this.t = 0; this.held = 0; this.cap = Math.max(4, c.suspect.v.speed); }

  tick(c: Chase, dt: number) {
    if (this.mine !== Infinity && c.cap === this.mine) c.cap = Infinity;
    this.mine = Infinity;
    if (!this.on) return;
    this.cap = Math.max(0, this.cap - SLOWING * dt);
    if (this.cap <= 2) this.t += dt;
    if (this.t > this.hold) {
      if ((c.suspect.grip?.holding ?? 0) > 0 && this.held < GRACE) this.held += dt;
      else { this.t = -1; return; }
    }
    c.boost = Math.min(c.boost, 0.5);
    if (this.cap < c.cap) c.cap = this.mine = this.cap;
  }
}
