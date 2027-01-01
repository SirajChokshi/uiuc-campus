
import type { Ctx } from '../../../core/types.ts';
import { ZONE } from '../dents.ts';
import { upness } from '../roadlife/state.ts';
import type { Car } from '../vehicle.ts';

interface Marked { zones: ArrayLike<number>; wreck?: { parts?: Readonly<Record<string, string>> } | null }
interface Host { view?: { dents?: { get?(v: object): Marked | null | undefined; peek?(v: object): Marked | undefined } } }

export const JAMMED = 0.6;
const OPENS = ['hood', 'trunk', 'doorFL', 'doorFR', 'doorRL', 'doorRR'];

let game: Ctx | null = null;
export const watchHarm = (ctx: Ctx | null) => { game = ctx; };

export function jammed(v: Car) {
  if (v.health <= 0 || v.flooded || upness(v) < 0.8) return true;
  const book = (game?.services?.vehicles as unknown as Host | undefined)?.view?.dents;
  if (typeof book?.get !== 'function') return false;
  const d = book.get(v) ?? book.peek?.(v);
  if (!d) return false;
  const parts = d.wreck?.parts;
  if (parts && (parts.bumperR === 'gone' || parts.trunk === 'loose' || OPENS.some((p) => parts[p] === 'gone'))) return true;
  return Math.max(d.zones[ZONE.rl] ?? 0, d.zones[ZONE.rr] ?? 0) >= JAMMED;
}
