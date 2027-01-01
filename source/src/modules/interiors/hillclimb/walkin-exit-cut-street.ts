
import type { Quality } from '../../../core/types.ts';
import { Policy, UNSEEN, type Phase } from '../../../core/hillclimb/walkin-street-policy.ts';

export const NEAR: Record<Quality, number> = { low: 0, medium: 8, high: 10, ultra: 12 };
export const SLACK = 3;
export const AHEAD = 1.5;
export const BLIND = 2;
const HEADING = 0.7;

export const composed = () => (globalThis as { __exitview?: { near?: boolean } }).__exitview?.near === true;

export function due(near: number, d: number, closing: number, held: boolean, told = false) {
  if (near <= 0) return false;
  if (told) return true;
  if (d < near + (held ? SLACK : 0)) return true;
  return closing > HEADING && d - closing * AHEAD < near;
}

export class NearPolicy extends Policy {
  near = 0;
  kept = false;
  private blind = 0;

  override reset() { super.reset(); this.kept = false; this.blind = 0; }

  override step(dt: number, d: number, seen: number): Phase {
    const p = super.step(dt, d, seen);
    this.kept = due(this.near, d, this.closing, this.kept, composed());
    this.blind = seen <= UNSEEN ? this.blind + dt : 0;
    if (!this.kept || (this.blind > BLIND && this.closing <= HEADING)) return p;
    if (p !== 'whole') { this.phase = 'whole'; this.age = 0; }
    else this.age = Math.min(this.age, 0.3);
    this.detail = 1;
    return 'whole';
  }
}
