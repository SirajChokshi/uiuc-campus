
import { budgetFor, footprint, type Footprint, type Level, type WalkBudget } from '../../../core/hillclimb/walkin-budget.ts';
import type { Ctx, Quality } from '../../../core/types.ts';
import { guess } from './inslice-cap.ts';

const MB = 1048576;

export interface Limits {
  area: number;
  far: number;
  keep: number; linger: number;
  slice: number;
}

export const LIMITS: Record<Quality, Limits> = {
  low: { area: 15000, far: 16, keep: 26, linger: 20, slice: 3 },
  medium: { area: 15000, far: 20, keep: 32, linger: 30, slice: 3 },
  high: { area: 15000, far: 24, keep: 36, linger: 45, slice: 3 },
  ultra: { area: 15000, far: 24, keep: 36, linger: 60, slice: 3 },
};

export class Budget {
  readonly limits: Limits;
  readonly shared: WalkBudget;
  readonly stats = { refused: 0, evicted: 0, mb: 0 };
  private known = new Map<string, number>();
  private key: string | null = null;
  private size: Footprint = footprint(0, 0);
  private level: Level = 'ahead';
  private evict: () => boolean | void = () => {};
  private quality: Quality;

  constructor(quality: Quality, shared: WalkBudget) {
    this.limits = LIMITS[quality] ?? LIMITS.medium;
    this.shared = shared;
    this.quality = quality;
  }
  static of(ctx: Ctx) { return new Budget(ctx.config.quality, budgetFor(ctx)); }

  fitsBuilding(area: number) { return area > 0 && area <= this.limits.area; }
  mayPlan(level: Level) { return this.shared.room(level) > 20 * MB; }

  reserve(id: string, area: number, level: Level, evict: () => boolean | void, expect?: number) {
    this.release();
    const mb = this.known.get(id) ?? expect, f = mb ? footprint(mb * 0.1 * MB, mb * 0.9 * MB, mb * 1.2 * MB) : guess(area, this.quality);
    if (!this.shared.admit(f, level)) { this.stats.refused++; return false; }
    this.key = `generated:${id}`; this.size = f; this.evict = evict;
    this.charge(level);
    return true;
  }

  settle(id: string, cpu: number, gpu: number) {
    if (!this.key) return;
    this.size = footprint(cpu, gpu);
    this.known.set(id, this.size.bytes / MB);
    this.charge(this.level);
  }

  fitsKept() {
    const key = this.key, f = this.size;
    if (!key) return true;
    this.shared.drop(key);
    const ok = f.bytes <= this.shared.room('near') && this.shared.admit(f, 'near', key);
    this.charge(this.level);
    return ok;
  }

  rank(level: Level) { if (this.key && level !== this.level) this.charge(level); }

  private charge(level: Level) {
    const key = this.key!;
    this.level = level; this.stats.mb = Math.round(this.size.bytes / MB);
    this.shared.hold(key, this.size, level === 'now' ? null : () => {
      if (this.key !== key) return;
      this.key = null;
      if (this.evict() === false) { this.key = key; return false; }
      this.stats.evicted++; this.stats.mb = 0;
    }, level);
  }

  release() {
    if (this.key) this.shared.drop(this.key);
    this.key = null; this.stats.mb = 0;
  }
}
