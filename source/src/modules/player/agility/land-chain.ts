import { BUFFER } from '../jumpb/arc.ts';
import { rollOf } from '../njump/touchdown.ts';
import type { Host } from './host.ts';

const EARLY = 0.4;
const SETTLE = 0.15;

export class Chain {
  private h: Host;
  private kept = false;
  constructor(h: Host) { this.h = h; }

  reset() { this.kept = false; rollOf(this.h).on = false; }

  frame() {
    const h = this.h, c = h.climber, m = c.move;
    const roll = rollOf(h);
    if (h.carryOn <= 0) roll.on = false;
    const rolling = !m && roll.on && h.knocked <= 0;
    if (m || rolling) {
      if (!h.ctx.input.pressed('jump')) return;
      const left = m ? m.duration - c.t : h.carryOn, into = m ? c.t : roll.into;
      if (left < EARLY && into > SETTLE) this.kept = true;
      return;
    }
    if (!this.kept) return;
    if (!h.active && h.stun > 0 && h.stun < 0.05 && h.knocked <= 0 && !h.busy) return;
    this.kept = false;
    if (h.active && h.body.grounded && !h.melee.target && h.jumpBuffer <= 0) h.jumpBuffer = BUFFER;
  }
}

export const closeFor = (kind: 'vault' | 'mantle', speed: number) => (kind === 'mantle' ? 0.75 + speed * 0.05 : 1.0 + speed * 0.04);

export class RunUp {
  private h: Host;
  private left = 0;
  private dx = 0; private dz = 0;
  private x = 0; private z = 0;
  private close = 0;
  private slow = 0;
  constructor(h: Host) { this.h = h; }

  reset() { this.left = 0; }

  frame() { if (this.left > 0 && this.h.busy) this.left = 0; }

  step(dt: number) {
    const h = this.h, b = h.body, v = b.vel, sp = Math.hypot(v.x, v.z);
    const ok = h.active && b.grounded && h.wishSpeed > 0 && sp > 2.5 && !h.jumps.winding && !h.melee.target;
    if (this.left > 0) {
      this.left -= dt;
      const ahead = (this.x - b.feet.x) * this.dx + (this.z - b.feet.z) * this.dz;
      if (!ok || sp < this.slow || this.left <= 0 || ahead <= this.close || h.wishX * this.dx + h.wishZ * this.dz < 0.8) { this.left = 0; if (h.active) h.jumpBuffer = BUFFER; }
      else h.jumpBuffer = 0;
      return;
    }
    if (!ok || h.jumpBuffer <= dt) return;
    const m = h.climber.peek(b, h.wishX, h.wishZ, h.gait.reach(sp));
    if (!m) return;
    const close = closeFor(m.kind, sp);
    if (m.near < close + 0.15) return;
    this.dx = h.wishX; this.dz = h.wishZ; this.close = close;
    this.x = b.feet.x + m.dx * m.near; this.z = b.feet.z + m.dz * m.near;
    this.left = 0.4; this.slow = sp * 0.7;
    h.jumpBuffer = 0;
  }
}
