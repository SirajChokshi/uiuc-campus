import type { RideChassis } from '../twowheel/chassis.ts';

const G = 9.81;
export const PLUNGE = 11.8;
const nrm = { x: 0, y: 1, z: 0 };

export class Plunge {
  private c: RideChassis | null = null;
  private apex = -Infinity;
  private seen = 0;

  step(c: RideChassis) {
    if (c !== this.c || c.landings < this.seen) { this.c = c; this.apex = -Infinity; this.seen = c.landings; }
    const y = c.body.translation().y;
    if (c.landings === this.seen) { this.apex = c.aloft > 0 ? Math.max(this.apex, y) : -Infinity; return 0; }
    this.seen = c.landings;
    const fell = this.apex - y;
    this.apex = -Infinity;
    if (c.touchdown < PLUNGE) return 0;
    let down = fell > 0 ? Math.min(c.touchdown, Math.sqrt(2 * G * (fell + 0.3))) : c.touchdown;
    let ease = 0, n = 0;
    for (let i = 0; i < 4; i++) {
      if (!c.ctl.wheelIsInContact(i)) continue;
      const m = c.ctl.wheelContactNormal(i, nrm);
      if (!m || m.y < 0.75) continue;
      ease += Math.max(0, (m.x * c.preVel.x + m.z * c.preVel.z) / m.y); n++;
    }
    if (n) down -= ease / n;
    return down >= PLUNGE ? down : 0;
  }
}
