import type { BrawlMove } from '../../characters/melee/api.ts';
import { clamp, ease } from './body.ts';

export class Entry {
  upper = 0.06; lower = 0.08;
  private limb = 0.06;
  private arms = 1;

  begin(m: BrawlMove | null, w: number) {
    if (!m) return;
    this.arms = Math.min(this.arms, w);
    if (this.arms >= 1) return;
    if (m.hold) { this.upper = 0.1; this.limb = 0.16; this.lower = 0.12; }
    else if (!m.aim && (m.reel || m.upper || /^(hit|stagger|block_hit)/.test(m.clip))) {
      this.upper = 0.08; this.limb = 0.18; this.lower = 0.16;
    } else {
      this.upper = this.limb = this.lower = m.impact === undefined ? 0.12 : clamp(m.impact * 0.85, 0.06, 0.16);
    }
  }

  static rise(w: number, dt: number, over: number, due: number) { return Math.min(1, Math.max(w + dt / over, due)); }

  static due(m: BrawlMove | null | undefined, t: number) { return m?.aim && m.impact ? clamp(t / (m.impact * 0.85)) : 0; }

  step(w: number, dt: number, due = 0) {
    this.arms = Math.min(w, Entry.rise(this.arms, dt, this.limb, due));
    if (this.arms >= 1) this.reset();
    return ease(0, 1, this.arms);
  }

  reset() { this.arms = 1; this.upper = this.limb = 0.06; this.lower = 0.08; }
}
