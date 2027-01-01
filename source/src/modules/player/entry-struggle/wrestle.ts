import { VARIANTS, type Move } from '../melee/rules.ts';

export const MOST = 1.1, LET_GO = 0.4;
export const AGAIN = 9;
export const pressesAt = (stars: number) => (stars >= 4 ? 3 : 2);

interface Hurt { t: number; len: number }

export type Freed = 'broke' | 'thrown' | 'lost';

export class Wrestle {
  need: number; got = 0;
  t = 0; since = 9;
  end: Freed | null = null;
  at = MOST;
  hurt: Hurt | null = null;
  constructor(stars: number) { this.need = pressesAt(stars); }
  get on() { return !this.end; }
  press() {
    if (!this.on) return;
    this.got++; this.since = 0;
    if (this.got >= this.need) this.finish('broke');
  }
  finish(how: Freed) {
    if (!this.on) return;
    this.end = how; this.at = this.t;
    const h = this.hurt;
    if (h) h.len = Math.min(h.len, h.t + (how === 'broke' ? 0.2 : how === 'thrown' ? 0.3 : 0.1));
  }
}

const held = new WeakMap<object, Wrestle>();
export const wrestleOf = (melee: object) => held.get(melee);
export function seize(melee: object, w: Wrestle | null) { if (w) held.set(melee, w); else held.delete(melee); }

export function wrestle(melee: object, a: Hurt, q: string | null) {
  const w = held.get(melee);
  if (!w) return false;
  w.hurt ??= a;
  if (w.hurt !== a || !w.on) return false;
  if (q !== null) w.press();
  return true;
}

export interface Reversal extends Move { reversal: true; take: string }
export function reversal(m: Move): Reversal {
  const base = VARIANTS[2];
  return { ...base, reversal: true, take: 'cop_reversal', damage: m.damage, poise: m.poise, force: Math.max(m.force, 0.7), stop: Math.max(m.stop, 0.09), push: 0.7, across: 0, windup: 0.08, impact: 0.2, chain: 0.36, recover: 0.42, total: 0.6 };
}
export const reverses = (m: Move) => !m.heavy;
export const isReversal = (m: Move | null | undefined) => !!(m as Partial<Reversal> | null | undefined)?.reversal;
