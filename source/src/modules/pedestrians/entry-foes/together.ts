import type { Fighter } from '../../player/api.ts';
import { verdict, type Bout, type Outcome } from '../ntrap/verdict.ts';

export interface Side { f: Fighter; b: Bout; out: Outcome | null }

export function shared(side: readonly Side[]): Bout {
  const all = { ...side[0].b, age: 0, lull: 0, away: 0, left: 0, unanswered: 0, passed: 0 };
  for (const { b, f } of side) {
    all.age = Math.max(all.age, b.age); all.lull = Math.max(all.lull, b.lull); all.away = Math.max(all.away, b.away);
    all.left = Math.max(all.left, f.health / f.maxHealth);
    all.unanswered += b.unanswered; all.passed += b.passed;
  }
  return all;
}

export function together(me: Side, fights: Iterable<Side>): Outcome | null {
  if (me.out) return me.out;
  if (me.b.asked) return verdict(me.b);
  const side = [...fights].filter((k) => k === me || k.f.health > 0);
  if (side.length < 2) return verdict(me.b);
  const out = verdict(shared(side));
  if (out) for (const k of side) k.out = out;
  return out;
}

export class Chorus {
  private out: Outcome | null = null; private at = -100;
  echoes(out: Outcome, now: number) {
    if (out === 'floored') return false;
    if (out === this.out && now - this.at < 4) return true;
    this.out = out; this.at = now;
    return false;
  }
}

export const hushed = <S extends { say?: unknown }>(steps: S[]): S[] => steps.map((s) => (s.say ? { ...s, say: undefined } : s));
