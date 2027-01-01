import type { Body } from './driver.ts';

export const PAY = { cut: 15, corner: 5, miss: 5, drift: 5 } as const;
export type Stunt = keyof typeof PAY;
export const MOST_STYLE = 45;

export const styleName = (k: Stunt) => {
  switch (k) {
    case 'cut': return 'Shortcut!';
    case 'corner': return 'Corner cut';
    case 'miss': return 'Close shave';
    case 'drift': return 'Drift';
    default: { const never: never = k; return never; }
  }
};

export class Stunts {
  cash = 0;
  private bike: boolean;
  private side = new Map<object, boolean>();
  private wait = 4;
  private hurt = 0;
  private pending = 0;
  private drift = 0;
  constructor(bike: boolean) { this.bike = bike; }

  bumped() { this.hurt = 2; this.pending = 0; this.drift = 0; }

  earn(k: Stunt) {
    const got = Math.min(PAY[k], Math.max(0, MOST_STYLE - this.cash));
    this.cash += got;
    return got;
  }

  tick(dt: number, me: Body, bodies: readonly Body[], drift: number): Stunt | null {
    const bike = this.bike;
    this.wait -= dt; this.hurt -= dt;
    let got: Stunt | null = null;
    if (this.pending > 0 && (this.pending -= dt) <= 0 && this.hurt <= 0) { got = 'miss'; this.wait = 15; }
    for (const b of bodies) {
      if (b === me || b.player) continue;
      const k = (b.owner as object | undefined) ?? b.tag;
      if (!k) continue;
      const ds = b.s - me.s, gap = Math.abs(b.o - me.o) - b.halfW - me.halfW, len = b.halfL + me.halfL, was = this.side.get(k);
      if (was === undefined) {
        if (Math.abs(ds) < len && gap > 0 && gap < (bike ? 0.5 : 0.7) && me.v - b.v > (bike ? 3 : 10) && me.v > (bike ? 9 : 25)) this.side.set(k, true);
      } else if (was) {
        if (gap < -0.05 && Math.abs(ds) < len * 0.7) this.side.set(k, false);
        else if (ds > len + 10) this.side.delete(k);
        else if (ds < -len) { this.side.set(k, false); if (this.wait <= 0 && this.hurt <= 0) this.pending = 0.4; }
      } else if (Math.abs(ds) > 60) this.side.delete(k);
    }
    if (!bike) {
      if (drift > 0.35 && me.v > 12) this.drift += dt;
      else {
        if (this.drift > 0.9 && !got && this.wait <= 0 && this.hurt <= 0) { got = 'drift'; this.wait = 12; }
        this.drift = 0;
      }
    }
    return got;
  }
}
