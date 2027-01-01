export type Outcome = 'conceded' | 'truce' | 'won' | 'chased' | 'floored';

export interface Bout {
  age: number;
  lull: number;
  away: number;
  left: number;
  unanswered: number;
  taken: number;
  passed: number;
  asked: boolean;
}

export const bout = (): Bout => ({ age: 0, lull: 0, away: 0, left: 1, unanswered: 0, taken: 0, passed: 0, asked: false });

export const BEATEN = 0.6;
export const OFFER_AFTER = 1.2;

export const beaten = (b: Bout) => b.left <= BEATEN;

export const ENOUGH = 10;

export const taught = (b: Bout) => b.taken >= ENOUGH || b.unanswered >= 3;

export const holds = (b: Bout) => beaten(b) && b.lull > 1.5 && (b.unanswered > 0 || b.passed >= 2);

export function verdict(b: Bout): Outcome | null {
  if (b.asked) return beaten(b) ? 'conceded' : 'truce';
  if (beaten(b)) {
    if ((b.lull > 4.5 && (b.unanswered > 0 || b.passed >= 2)) || b.lull > 9 || (b.away > 0.5 && b.lull > 1)) return 'conceded';
    return null;
  }
  if (taught(b) && b.lull > 4) return 'won';
  if (b.lull > 14) return 'truce';
  return null;
}
