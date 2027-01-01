import type { Opponent, Threat } from '../nhome/fightread.ts';

export function followUp(foes: readonly Opponent[], first: Threat | null): { who: Opponent; close: number } | null {
  if (!first?.who.mind) return null;
  let who: Opponent | null = null, soon = Infinity, close = 0;
  for (const f of foes) {
    if (f === first.who || f.state !== 'windup' || !f.warning || f.t === undefined || (f.dist ?? 0) > 5) continue;
    const left = Math.max(0, f.warning - f.t);
    if (left < soon) { soon = left; who = f; close = Math.min(1, f.t / f.warning); }
  }
  return who && { who, close };
}

export class Spent {
  on = false;
  began() { this.on = false; }
  worked() { this.on = true; }
}
