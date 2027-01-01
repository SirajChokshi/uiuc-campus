import { allows, type Rough } from '../../../core/peaceful.ts';
import { PEOPLE_ACTS } from '../peaceful-missions/people.ts';
import type { Verdict } from '../peaceful-missions/kinds.ts';

export type Act = keyof typeof PEOPLE_ACTS;

export const spared: Partial<Record<Act, number>> = {};

const gate = (v: Exclude<Verdict, 'friendly'>): Rough => {
  switch (v) {
    case 'fight': return 'fight';
    case 'theft': return 'theft';
    case 'harm': return 'harm';
    case 'chase': case 'getaway': case 'raid': return 'mission';
    default: { const never: never = v; return never; }
  }
};

export function may(act: Act): boolean {
  const v: Verdict = PEOPLE_ACTS[act];
  return v === 'friendly' || allows(gate(v));
}

export function spares(act: Act): boolean {
  if (may(act)) return false;
  spared[act] = (spared[act] ?? 0) + 1;
  return true;
}

const ROUGH = /^(hit|shove|punch|jab|uppercut|tackle|stagger|stumble|guard|tumble_|react_)/;
export function calmPose<T extends string>(a: T, lent = false): T {
  if (may('topple') || !(ROUGH.test(a) || (lent && (a === 'down' || a === 'get_up')))) return a;
  return 'idle' as T;
}
