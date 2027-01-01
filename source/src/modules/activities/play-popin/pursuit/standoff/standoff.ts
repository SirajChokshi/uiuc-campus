import type { XZ } from '../../../../../core/data.ts';

export const GRACE = 4;
export const PATIENCE = 8;
export const COST = 0.2;
export const YIELDED = { title: 'They gave up!', note: 'Stuck fast, they threw in the towel' };

export interface Moment { at: XZ; gap: number; speed: number; driving: boolean;   busy: boolean }

export class Standoff {
  private grace = GRACE; private t = 0; private x = 0; private z = 0;

  get share() { return Math.min(1, this.t / PATIENCE); }

  tick(dt: number, m: Moment) {
    const moved = Math.hypot(m.at[0] - this.x, m.at[1] - this.z);
    if (m.busy || !m.driving) { this.grace = GRACE; this.reset(m.at); return false; }
    if (moved > 8 || m.gap > 10 || m.speed > 5) { this.reset(m.at); this.grace -= dt; return false; }
    if ((this.grace -= dt) > 0) return false;
    this.t += dt;
    return this.t >= PATIENCE;
  }
  private reset(at: XZ) { this.t = 0; this.x = at[0]; this.z = at[1]; }
}
