
import type { InteriorFloor, InteriorLayout } from '../api.ts';
import { seatedOf, type Seated } from '../ewperf/cause-seat.ts';
import type { HeroSpec } from '../hero-spec.ts';
import { groundFloor } from '../plan.ts';
import { groundSamples } from '../prepare.ts';
import { floorOf } from '../sc-fill/spec.ts';
import { heldByLid } from './genstair-lid.ts';
import { wellsOn } from './walkstair-plan.ts';
import { isPinned } from './walkstair-seat.ts';

const STEP = 0.3, MOST = 2.5;
const RISE = 5;
const SLAB = 0.2, WELLS = 3.2;

type Marked = InteriorFloor & { seated?: Seated };
const held = (f: InteriorFloor) => isPinned(f) || heldByLid(f) || wellsOn(f).length > 0 || !!f.under?.length;
const lowered = new WeakSet<InteriorLayout>();

export function lowerToShops(L: InteriorLayout, shops: readonly HeroSpec[], base: number, street: readonly number[], ground: (x: number, z: number) => number) {
  const F = L.floors as Marked[], g = groundFloor(L) as Marked, i = F.indexOf(g);
  if (!g || g.basement || lowered.has(L) || held(g) || seatedOf(g)) return 0;
  const levels = shops.flatMap((s) => s.levels.filter((l) => floorOf(s, l.level) === g.level));
  if (!levels.length || shops.some((s) => s.levels.some((l) => floorOf(s, l.level) !== g.level))) return 0;
  const ys = levels.map((l) => l.y).sort((a, b) => a - b), want = ys[ys.length >> 1];
  let to = Math.max(want, ...street.map((y) => Math.min(y, base + g.y)));
  const up = F[i + 1];
  if (up) to = Math.max(to, base + up.y - RISE);
  const by = to - base - g.y;
  if (by > -STEP || by < -MOST) return 0;
  const below = F.slice(0, i);
  if (below.some(held)) return 0;
  let top = base + g.y;
  for (const [x, z] of groundSamples(g.rooms.filter((r) => r.kind !== 'void' && r.polygon?.[0]?.length).map((r) => r.polygon))) top = Math.max(top, ground(x, z));
  for (const f of [...below, g]) {
    f.y += by;
    f.seated = { by: (seatedOf(f)?.by ?? 0) + by, top, low: base + f.y < top + WELLS };
    if (f !== g && f.stack) f.stack = { ...f.stack, lid: f.stack.lid + by };
  }
  if (up) g.height = Math.max(g.height, Math.min(g.height - by, up.y - g.y - SLAB));
  if (g.stack && g.stack.lid < g.y + g.height) g.stack = { ...g.stack, lid: g.y + g.height };
  lowered.add(L);
  return by;
}
