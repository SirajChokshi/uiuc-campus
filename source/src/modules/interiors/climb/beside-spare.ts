
import { rd, rw } from '../geom.ts';
import type { Sheet } from './beside-sheet.ts';
import { WIDE } from './beside-ways.ts';

export const FRONTS = [WIDE, 1.8];
export const SPARE_FRONTS = [WIDE, 1.8, 1.5];
const AREA = 9.5, THICK = 2.4;
const TRIES = 4;

export function survives(S: Sheet, l: number, cells: readonly number[], was: number, wanted: boolean) {
  const left = cells.filter((k) => S.lab[k] === l);
  if (!left.length) return false;
  const g = S.groups((k) => (S.lab[k] === l ? 0 : -1), undefined, left).list.sort((a, b) => b.area - a.area)[0];
  const r = S.inner(g.cells);
  return g.area >= (wanted ? 7.5 : AREA) && Math.min(rw(r), rd(r)) >= Math.min(wanted ? 1.9 : THICK, was * 0.85);
}

export interface Trial<T> { state: T; kept: Set<number>; nets: number }
export interface Tries<T> {
  rooms: number[];
  cut(l: number): boolean;
  save(): T;
  load(s: T): void;
  lay(spare: boolean, around: ReadonlySet<number>): void;
  kept(): Set<number>;
  nets(): number;
}

export function spareRooms<T>(t: Tries<T>) {
  const start = t.save();
  t.lay(false, new Set());
  const lost = t.rooms.filter((l) => t.cut(l));
  if (!lost.length) return;
  let best: Trial<T> = { state: t.save(), kept: t.kept(), nets: t.nets() };
  const tries: Set<number>[] = [new Set(), new Set(lost), ...(lost.length > 1 ? lost.slice(0, TRIES).map((l) => new Set([l])) : [])];
  for (const around of tries) {
    t.load(start);
    t.lay(true, around);
    const kept = t.kept(), nets = t.nets();
    if (nets > best.nets || kept.size <= best.kept.size || [...best.kept].some((l) => !kept.has(l))) continue;
    best = { state: t.save(), kept, nets };
    if (lost.every((l) => kept.has(l))) break;
  }
  t.load(best.state);
}
