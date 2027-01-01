
import seen from './walkin-dh-cut2-seen.json' with { type: 'json' };
import type { Stoop, Witness } from './walkin-dh-stoop.ts';

type Row = (number | null)[];
let table = seen as unknown as Record<string, Row>;
export const useSeen = (t: Record<string, Row>) => { table = t; };

export function markOf(w: Witness) {
  let h = 7;
  for (const v of [w.from, ...w.floors]) h = (Math.imul(h, 31) + (Number.isFinite(v) ? Math.round(v * 100) : 99991)) | 0;
  return h;
}

export function here(s: Pick<Stoop, 'id'>, w: Witness): Witness | null {
  const r = Object.hasOwn(table, s.id) ? table[s.id] : undefined;
  if (!r || r[0] !== markOf(w)) return null;
  return { ...w, floors: r.slice(1).map((v) => (v === null ? NaN : v / 100)) };
}
