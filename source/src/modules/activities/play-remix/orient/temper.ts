import { clamp } from '../../packs/explore/rules.ts';

export type Slip = 'decoy' | 'help' | 'gear' | 'shove' | 'knock' | 'punch' | 'vehicle';
export type Tone = 'mild' | 'cross' | 'fed';

const WEIGHT: Record<Slip, number> = { decoy: 0.5, help: 0.8, gear: 0.3, shove: 0.2, knock: 0.6, punch: 1, vehicle: 1 };
export const TEMPER = {
  recover: 1 / 90,
  unseen: 0.4,
  cost: 0.2,
  most: 0.5,
  quit: 1.6,
};

export interface Blow { cause: string; force: number; speed?: number; down?: boolean; ko?: boolean }
export function severity(b: Blow) {
  const f = Number.isFinite(b.force) ? clamp(b.force) : 0.5;
  const base = b.cause === 'vehicle' && b.speed !== undefined ? clamp(Math.abs(b.speed) / 12) : b.cause === 'punch' ? 0.35 + f * 0.65 : f;
  return clamp(base + (b.down ? 0.15 : 0) + (b.ko ? 0.2 : 0), 0.05, 1);
}

export interface Verdict { cost: number; tone: Tone; seen: boolean; quit: boolean }

export class Patience {
  value = 1;
  tick(dt: number) { this.value = clamp(this.value + dt * TEMPER.recover); }
  wear(k: number): Tone {
    const heat = k + (1 - this.value) * 0.8;
    this.value = clamp(this.value - k * 0.7);
    return heat < 0.25 ? 'mild' : heat < 0.55 ? 'cross' : 'fed';
  }
}

export class Conduct {
  readonly patience = new Patience();
  lost = 0;
  private rough = 0;
  tick(dt: number) { this.patience.tick(dt); this.rough = Math.max(0, this.rough - dt * TEMPER.recover * 1.5); }
  slip(kind: Slip, bad: number, seen: boolean): Verdict {
    const k = WEIGHT[kind] * clamp(bad, 0.05, 1), felt = k * (seen ? 1 : TEMPER.unseen);
    const cost = Math.min(TEMPER.most - this.lost, felt * TEMPER.cost * (1 + (1 - this.patience.value) * 0.5));
    this.lost += cost;
    const tone = this.patience.wear(felt);
    if (kind === 'punch' || kind === 'vehicle' || kind === 'knock') this.rough += k;
    return { cost, tone, seen, quit: this.rough >= TEMPER.quit };
  }
}

export const decoyBad = (apart: number) => clamp(apart / 45, 0.4, 1);
export const helpBad = (left: number, leg: number) => clamp(0.4 + (0.6 * left) / Math.max(1, leg), 0.4, 1);
