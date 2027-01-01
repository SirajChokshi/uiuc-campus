
import type { Interaction } from '../../../core/interactions.ts';
import type { V3 } from '../../../core/physics.ts';
import { along, aside, type Doorway, type Threshold } from '../hillclimb/walkin-api.ts';

type Frame = Pick<Doorway, 'at' | 'nx' | 'nz' | 'width'>;

export interface Mouth {
  reach: number; side: number;
  span?: boolean;
}

const SQUARE = 0.5;
const SQUARED = 0.7;
const HOLD = 0.07;

const A = (d: Frame, x: number, z: number) => along(d as Doorway, x, z);
const S = (d: Frame, x: number, z: number) => aside(d as Doorway, x, z);

export function aim(d: Frame, m: Mouth, p: V3, wx: number, wz: number, side: number, range: number, slack = 0): number {
  if (Math.abs(p.y - d.at.y) > 1.6) return Infinity;
  const a = A(d, p.x, p.z) * side, mid = m.span ? m.side / 2 : m.side, s = S(d, p.x, p.z) - mid;
  const toward = -(wx * d.nx + wz * d.nz) * side, across = wz * d.nx - wx * d.nz;
  if (a < -0.6 || a > m.reach + range) return Infinity;
  const half = d.width / 2 + (m.span ? Math.abs(m.side) / 2 : 0);
  if (a < 0.1 && Math.abs(s) < half + 0.1) return toward > 0.2 ? Math.abs(s) * 0.5 : Infinity;
  if (toward < SQUARE - slack * 0.15) return Infinity;
  const run = Math.max(0, a - m.reach) / toward, hit = s + across * run;
  const room = half + slack + (toward >= SQUARED ? 0.35 : 0.1) + Math.min(0.5, run * 0.08);
  if (Math.abs(hit) > room) return Infinity;
  return Math.abs(hit) + run * 0.25 + (1 - toward) * 2;
}

export function pick<T>(list: Iterable<T>, score: (t: T) => number): T | null {
  let best: T | null = null, low = Infinity;
  for (const t of list) { const c = score(t); if (c < low) { low = c; best = t; } }
  return best;
}

export class Intent<T> {
  now: T | null = null;
  private next: T | null = null;
  private t = 0;
  private idle = 0;

  step(seen: T | null, moving: boolean, dt: number, sure = false, lapse = 0.35): T | null {
    if (seen !== null && seen === this.now) { this.idle = 0; this.next = null; return this.now; }
    if (seen !== null) {
      if (seen !== this.next) { this.next = seen; this.t = 0; }
      this.t += dt;
      if (sure || this.t >= HOLD) { this.now = seen; this.next = null; this.idle = 0; return this.now; }
    } else this.next = null;
    if (this.now !== null && (this.idle += moving ? dt : dt * 0.5) > lapse) this.now = null;
    return this.now;
  }
  set(t: T | null) { this.now = t; this.next = null; this.idle = this.t = 0; }
}

const where = (i: Interaction): V3 | null => { try { return typeof i.at === 'function' ? i.at() : i.at; } catch { return null; } };
export const labelOf = (i: Interaction) => { try { return typeof i.label === 'function' ? i.label() : i.label; } catch { return ''; } };

export function thresholdOfPrompt(shown: Iterable<Threshold>, i: Interaction, of?: (at: V3) => Interaction | undefined): Threshold | null {
  const at = where(i);
  if (!at) return null;
  let best: Threshold | null = null, low = 20;
  for (const t of shown) {
    if (t.at === i.at) return t;
    if (typeof i.at !== 'function') continue;
    if (of?.(t.at)?.run === i.run) return t;
    const c = Math.hypot(t.at.x - at.x, t.at.z - at.z);
    if (c < low && Math.abs(t.at.y - at.y) < 0.01) { low = c; best = t; }
  }
  return best;
}

export const FAIR = 1.2, MOST = 2.5;
export const givesUp = (t: number, done: number, left = 0) => t > MOST || (t > FAIR && done < 0.6) || (t > 0.3 && t + left > MOST);
