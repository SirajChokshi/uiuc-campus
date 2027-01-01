import type { Ctx } from '../../../core/types.ts';
import { Brisk, rushed } from '../brisk/brisk.ts';

export const CALM = 1.1;
export const URGENT = 0.55;
const STOOD = 0.9;
const CLEAR = 0.75;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export class Pace {
  rate: number;
  stop: number;
  private clip: number;
  private entering: boolean;
  private full: number;
  private quick: number;
  private urgent = false;
  private brisk: Brisk | null = null;
  private at = 0;

  constructor(entering: boolean, clip: number, full: number) {
    this.entering = entering; this.clip = clip; this.full = clip * full;
    this.quick = clamp(this.full / URGENT, 1, 4);
    this.stop = entering ? this.full : clip * STOOD;
    this.rate = clamp(this.stop / CALM, 1, 4);
  }

  get length() { return this.stop / this.rate; }

  temper(ctx: Ctx) { if (!rushed(ctx)) this.brisk = new Brisk(this.entering, this.clip, this.rate); }

  gain(old: number) { return this.brisk && !this.urgent ? this.brisk.gain : old; }

  rush() {
    this.urgent = true;
    this.rate = this.quick; this.stop = this.full;
  }

  advance(dt: number, hurry: boolean, real = dt, at = this.at) {
    if (hurry && !this.urgent && this.brisk) {
      this.stop = this.brisk.stop;
      const d = this.brisk.advance(at, real);
      this.at = at + d;
      return d;
    }
    if (!hurry || this.urgent) { this.at = at + dt * this.rate; return dt * this.rate; }
    if (!this.entering) this.stop = this.clip * CLEAR;
    return dt * this.quick;
  }
}

export function pressed(ctx: Ctx) {
  const S = ctx.services;
  return (S?.police?.level ?? 0) > 0 || S?.player?.mode === 'locked';
}
