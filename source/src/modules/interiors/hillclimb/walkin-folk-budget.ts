
import type { Ctx, Quality } from '../../../core/types.ts';

export interface Allowance {
  interiors: number;
  each: number; ms: number;
  read: number;
  reach: number; drop: number;
  linger: number;
  lease: number;
}

const TIERS: Record<Quality, Allowance> = {
  low: { interiors: 1, each: 1, ms: 1, read: 1, reach: 10, drop: 18, linger: 6, lease: 20 },
  medium: { interiors: 1, each: 2, ms: 1.5, read: 1.5, reach: 12, drop: 22, linger: 8, lease: 20 },
  high: { interiors: 1, each: 2, ms: 2, read: 2, reach: 14, drop: 24, linger: 10, lease: 20 },
  ultra: { interiors: 2, each: 3, ms: 2, read: 2, reach: 14, drop: 26, linger: 12, lease: 20 },
};

export type Urgency = 'idle' | 'ahead' | 'near' | 'now';
export interface Shared { admit(bytes: number, urgency?: string): boolean; hold(key: string, bytes: number, evict: (() => boolean | void) | null, urgency?: string): void; drop(key: string): void; tight(): boolean }

const found = (): ((ctx: Ctx) => Shared) | null => {
  try { return Object.values(import.meta.glob<(ctx: Ctx) => Shared>('./walkin-budget.ts', { eager: true, import: 'budgetFor' }))[0] ?? null; } catch { return null; }
};

const EACH = 400 * 1024, BASE = 2 * 1024 * 1024;
export const AGAIN = 5;

export class Budget {
  readonly allow: Allowance;
  private shared: Shared | null;
  private held = new Map<string, { bytes: number; how: Urgency }>();
  private refused = new Map<string, number>();
  private clock = 0;

  constructor(ctx: Ctx, shared?: Shared | null) {
    this.allow = TIERS[ctx.config.quality] ?? TIERS.high;
    let s = shared ?? null;
    if (shared === undefined) try { s = found()?.(ctx) ?? null; } catch { s = null; }
    this.shared = s;
  }

  tick(dt: number) { this.clock += dt; }
  get bytes() { let n = 0; for (const h of this.held.values()) n += h.bytes; return n; }
  get count() { return this.held.size; }
  get full() { return this.held.size >= this.allow.interiors; }
  waits(id: string) { return (this.refused.get(id) ?? -Infinity) > this.clock; }
  refuse(id: string) { if (this.refused.size > 32) this.refused.clear(); this.refused.set(id, this.clock + AGAIN); }

  private record(id: string, bytes: number, how: Urgency, evict: () => void) {
    this.shared?.hold(`folk:${id}`, bytes, how === 'now' ? null : () => { this.held.delete(id); this.refuse(id); evict(); }, how);
  }
  take(id: string, people: number, how: Urgency, evict: () => void) {
    const bytes = BASE + Math.min(people, 140) * EACH;
    if (how !== 'now' && this.shared) {
      if (this.waits(id)) return false;
      if (!this.shared.admit(bytes, how)) { this.refuse(id); return false; }
    }
    this.refused.delete(id);
    this.record(id, bytes, how, evict);
    this.held.set(id, { bytes, how });
    return true;
  }
  mark(id: string, how: Urgency, evict: () => void) {
    const h = this.held.get(id);
    if (!h || h.how === how) return;
    h.how = how;
    this.record(id, h.bytes, how, evict);
  }
  free(id: string) { if (this.held.delete(id)) this.shared?.drop(`folk:${id}`); }
}
