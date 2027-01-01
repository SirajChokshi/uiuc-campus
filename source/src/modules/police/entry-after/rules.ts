
const at = (row: readonly number[], L: number) => row[Math.max(0, Math.min(row.length - 1, Math.round(L)))];

export const squadAt = (L: number) => at([1, 1, 2, 3, 4, 4], L);
export const REACH = 7;
export const STAGGER = 0.7;

export function lullFor(L: number, ko: boolean, again: number) {
  const base = at([3.2, 3.2, 3, 2.8, 2.3, 2], L) + (ko ? 1 : 0);
  return Math.max(1.2, base * Math.max(0.5, 1 - 0.25 * again));
}

export const boltShare = (L: number) => at([1, 1, 1, 1, 0.75, 0.65], L);

export const letsGo = (L: number) => (L >= 4 ? 2 : 3);

export const balkFor = (L: number) => at([2.4, 2.4, 2.2, 1.8, 0.7, 0.6], L);
export const balkReach = (L: number) => (L >= 4 ? 10 : 25);
export const balkKeeps = (L: number) => (L >= 4 ? 0.5 : 0);

export const calls = (L: number, fought: number, floored: number, since: number) =>
  L >= 2 && since > 25 && ((floored > 0 && fought > at([0, 0, 12, 8, 4, 4], L)) || fought > at([0, 0, 20, 16, 12, 10], L));

export const BACKUP = ['Dispatch, we need another unit here!', 'Officer needs assistance. Send backup!', 'Requesting backup. Bring the fast ones.'];
export const COVER = ['I\'ve got you, partner!', 'Stay down, I\'ll cover you!', 'Back off from my partner!'];
export const SURROUND = ['Spread out! Surround {him}!', 'Fan out, don\'t let {him} slip past!', 'Box {him} in!'];

export const runs = (speed: number, sprinting: boolean) => speed > 4.5 || (sprinting && speed > 2.5);

export const strays = (gap: number, away: number) => gap > 10 || away > 4;

export const LEFT_MOST = 8;

export const loosens = (L: number, ko: boolean) => L === 3 && ko;

export const SPENT = 20;
