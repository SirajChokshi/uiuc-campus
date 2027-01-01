import type { Ctx } from '../../../core/types.ts';

export const BRISK_IN = 0.6, BRISK_OUT = 0.5;
const IN_END = 0.76, OUT_END = 0.72;
const LEAD = 0.2, LEAD_GAIN = 1.5;
const PICKUP = 0.12;

export function rushed(ctx: Ctx) {
  const S = ctx.services;
  return (S?.police?.level ?? 0) > 0 || S?.player?.mode === 'locked' || !!S?.activities?.holdsTravel;
}

export class Brisk {
  readonly stop: number;
  readonly gain: number;
  private clip: number;
  private calm: number;
  private rate: number;
  private t = 0;

  constructor(entering: boolean, clip: number, calm: number) {
    this.clip = clip; this.calm = calm;
    this.stop = clip * (entering ? IN_END : OUT_END);
    const time = entering ? BRISK_IN : BRISK_OUT, lead = clip * LEAD;
    this.rate = Math.max(calm, (lead / LEAD_GAIN + this.stop - lead) / (time - PICKUP / 4));
    this.gain = Math.max(1, this.stop / time / calm);
  }

  advance(at: number, dt: number) {
    this.t += dt;
    const k = Math.min(1, this.t / PICKUP), u = at / this.clip;
    const lead = 1 + (LEAD_GAIN - 1) * Math.min(1, Math.max(0, (LEAD + 0.05 - u) / 0.1));
    return dt * (this.calm + (this.rate * lead - this.calm) * k);
  }
}
