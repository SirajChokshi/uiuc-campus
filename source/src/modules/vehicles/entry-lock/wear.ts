import type { Ctx } from '../../../core/types.ts';
import { brokenPanes } from '../broken-glass.ts';
import type { WayIn } from '../carin/api.ts';
import { breach } from '../entry-cover/breach.ts';
import { frontTorn } from '../entry-cover/torn.ts';
import { GONE } from '../panes.ts';
import type { Car } from '../vehicle.ts';
import { coverTheftOff } from '../peaceful-cover/off.ts';

export type Wear = 'whole' | 'loose' | 'bare';

interface Damage { glass?: ArrayLike<number>; parts?: Readonly<Record<string, string>> }
interface Book { peek?(v: object): { wreck?: Damage | null } | undefined }
interface Fleet { view?: { dents?: Book } }

export function wearOf(ctx: Ctx, v: Car, side: number): Wear {
  const book = (ctx.services.vehicles as unknown as Fleet | undefined)?.view?.dents;
  const w = typeof book?.peek === 'function' ? book.peek(v)?.wreck : null;
  if ((w?.glass?.[side < 0 ? 2 : 3] ?? 0) >= 1 || brokenPanes(v) & (side < 0 ? GONE.left : GONE.right)) return 'bare';
  return w?.parts?.[side < 0 ? 'doorFL' : 'doorFR'] === 'loose' ? 'loose' : 'whole';
}

export function wayThrough(ctx: Ctx, j: { v: Car; side: number; handle?: unknown; forcing?: { f: { across: boolean } } | null }): WayIn | null {
  if (coverTheftOff()) return null;
  const { v, side } = j;
  if (v.owner !== 'vehicles' || v.driver !== 'none' || v.disabled || (!frontTorn(v, -1) && !frontTorn(v, 1))) return null;
  const way = breach(ctx, v);
  if (way) return way;
  if (!j.handle || !frontTorn(v, side)) return null;
  const own = (v.cabin?.seats[0]?.at.x ?? v.seat.x) > 0.2 ? 1 : -1;
  return { side, across: j.forcing?.f.across ?? side !== own };
}
