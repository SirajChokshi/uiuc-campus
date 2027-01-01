import { FREE, SAME_CRASH, type Give, type Hit } from './rules.ts';

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

export interface Feel {
  car: object;
  motion: number;
  rebound: number;
  push: number; hold: number;
}

const SHOCK: Record<Give, number> = { solid: 1, sturdy: 0.6, light: 0.25, flimsy: 0, ground: 0 };
export const MOST_REBOUND = FREE * 0.9;

export function feelOf(car: object, h: Hit, share: number, health: number): Feel {
  const motion = SHOCK[h.give] * h.square * clamp01(share);
  const worn = clamp01((60 - health) / 40);
  return { car, motion, rebound: h.give === 'solid' ? (0.8 + 0.2 * worn) * motion : 0, push: 0.3 + 0.5 * worn, hold: 1 + 1.5 * worn };
}

let now: Feel | null = null;
export const setFeel = (f: Feel | null) => { now = f; };
export const feelFor = (car: object) => (now?.car === car ? now : null);

export class Follow {
  private car: object | null = null;
  private since = -Infinity;
  private worst = 0;
  share(car: object, now: number, cost: number) {
    const echo = car === this.car && now - this.since <= SAME_CRASH && now >= this.since;
    if (!echo || cost > this.worst * 2) {
      if (cost > 0 || echo) { this.car = car; this.since = now; this.worst = cost; }
      return 1;
    }
    const more = Math.max(0, cost - this.worst);
    this.worst = Math.max(this.worst, cost);
    return cost > 0 ? more / cost : 0;
  }
}
