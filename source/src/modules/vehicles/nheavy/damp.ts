import { looseness } from '../drive/balance.ts';
import { approach, clamp, ramp } from '../drive/tune.ts';
import { footing } from '../handling/steering.ts';
import type { Tune } from '../handling/profiles.ts';

const LOSS = 0.28;
const SOAK = 1 / 30;

const roadFor = (l: number) => 1 - (0.03 + 0.17 * l);

export class Damp {
  private seen = -1; private ground = 1;
  wet = -1;

  sense(dt: number, wetness: number, ground: number) {
    const now = clamp(Number.isFinite(wetness) ? wetness : 0, 0, 1), jump = Math.abs(now - this.seen);
    this.seen = now; this.ground = ground;
    this.wet = this.wet < 0 || jump > 0.2 || now <= this.wet ? now : approach(this.wet, now, Math.max(0, dt) * SOAK);
  }

  grip(surface: number) {
    return this.wet < this.seen ? surface * ((1 - LOSS * this.wet) / (1 - LOSS * this.seen)) : surface;
  }

  feel(u: Tune, road: number) {
    if (this.wet <= 0 || this.wet >= 1 || this.ground < 1) return road;
    const full = looseness(footing(u, 1 - LOSS)), even = full * ramp(this.wet, 0.05, 1);
    return even > 0 ? roadFor(even) : 1;
  }
}
