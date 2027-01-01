import type { ChaseGauge, ChaseStatus } from '../api.ts';

const at = (row: readonly number[], L: number) => row[Math.max(0, Math.min(row.length - 1, Math.round(L)))];

export const rosterAt = (L: number) => at([1, 1, 2, 3, 4, 4], L);
export const gritAt = (L: number) => at([1, 1, 0.85, 1, 1, 1], L);
export const routAt = (L: number) => at([9, 9, 2, 2, 3, 4], L);
export const regroupFor = (L: number) => at([5, 5, 5, 4.5, 3.5, 3], L);

export const HEAD = 14;
export const heat = (fought: number) => Math.max(0, Math.min(1, (fought - HEAD) / 12));

export function gives(L: number, kos: number, fought: number) {
  if (L < 2) return false;
  const need = routAt(L) - (fought > HEAD + 6 ? 1 : 0) - (fought > HEAD + 12 && L < 5 ? 1 : 0);
  return kos >= Math.max(1, need);
}

export function counted(L: number, fought: number, taken: number, need: number) {
  const more = fought > at([99, 99, 18, 16, 10, 6], L) ? 2 : 1;
  return taken >= need - 1 ? need : Math.min(need - 1, taken + more);
}

export const closesIn = (L: number, fought: number) => L >= 5 && fought > 10;

export const meter = (taken: number, need: number) => (taken <= 0 ? 0 : Math.min(0.85, 0.1 + (0.75 * taken) / Math.max(1, need - 1)));

export const OPENING = 'They are reeling. Go now!';
export const REGROUP = 'They are regrouping. Go now!';
export const STEADY = 'Dodge their grabs, or sprint away';
export const FALLBACK = ['Fall back! Wait for backup!', 'Back off, back off! Regroup!', 'This one fights dirty. Regroup!'];

export function tell(s: ChaseStatus | undefined, line: string | undefined) {
  if (!s || !line || s.state === 'searching') return;
  s.help = line;
  const g = s.gauge as ChaseGauge | undefined;
  if (g) { g.idle = false; g.opening = 0; }
}
