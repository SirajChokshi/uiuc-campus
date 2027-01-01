import { Blaze, clamp, hardness, mix } from '../packs/jobs/rules.ts';

export type Twist = 'rescue' | 'fireworks' | 'surge';
export const TWISTS: readonly Twist[] = ['rescue', 'fireworks', 'surge'];

export const twistFor = (level: number, i: number, seed: number): Twist => (level === 1 && i === 0 ? 'rescue' : TWISTS[(Math.abs(Math.floor(seed)) % 7 + level + i) % TWISTS.length]);

export const TWIST_TIME = 12;
export const TWIST_REACH = 0.8;

export const twistWindow = (t: Twist, level: number) => Math.round(t === 'rescue' ? mix(24, 16, hardness(level)) : mix(20, 13, hardness(level)));

export class Fuse {
  left: number; full: number;
  constructor(full: number) { this.left = this.full = full; }
  get share() { return clamp(this.left / this.full); }
  burn(dt: number) { if (this.left <= 0) return false; this.left = Math.max(0, this.left - dt); return this.left <= 0; }
}

export class Shaped extends Blaze {
  scale: () => number; regrow: boolean;
  constructor(heat: number, scale: () => number, regrow = true) { super(heat); this.scale = scale; this.regrow = regrow; }
  override douse(dt: number, flow: number, toughness: number) { return super.douse(dt, flow * this.scale(), toughness); }
  override grow(dt: number) { if (this.regrow) super.grow(dt); }
}

export class Surge {
  t = 0; every: number; count = 0;
  constructor(level: number) { this.every = mix(9, 7, hardness(level)); }
  get gather() { return clamp((this.t - (this.every - 3)) / 3); }
  tick(dt: number, wet: boolean): '' | 'warn' | 'held' | 'burst' {
    const was = this.gather;
    this.t += dt;
    if (this.t < this.every) return was === 0 && this.gather > 0 ? 'warn' : '';
    this.t = 0; this.count++;
    return wet ? 'held' : 'burst';
  }
}
