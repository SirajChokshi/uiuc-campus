
import type { XZ } from '../../../core/data.ts';
import { addWells, sinking } from '../climb/sidegrade.ts';
import { RISER, siteOf, wellFrom } from '../climb/sidegrade-fit.ts';
import { guarded, keepWells, type Well } from '../climb/sidegrade-well.ts';
import type { Stair } from '../furnish.ts';
import type { Rect } from '../geom.ts';
import type { Exit, Plan } from '../plan.ts';
import type { Staging } from './walkin-rest.ts';

const LAND = 1.2, BEYOND = 1.0;
const SHALLOW = 3.2, PAST = 0.3, GOING = 0.3;

export function deepen(plan: Plan, w: Well, stairs: Stair[], avoid: XZ[], others: readonly Well[]): Well {
  if (!w.run || !guarded(w) || w.lands) return w;
  const S = siteOf(plan, w.exit, w.drop, stairs, avoid, others, w.width);
  if (!S) return w;
  const { d } = S, ax = d & 1, sg = d < 2 ? 1 : -1, at = w.exit.door.at[ax], len = LAND + (w.n - 1) * w.tread;
  const c0 = ax ? w.box.x0 : w.box.z0, c1 = ax ? w.box.x1 : w.box.z1;
  if (S.free(d, at, c0, c1, len + 0.1) < len - 1e-6 || S.run(d, at, c0, c1, len + BEYOND + 0.1) < len + BEYOND) return w;
  const rect = (a: number, b: number): Rect => {
    const p = at + sg * (sg > 0 ? a : b), q = at + sg * (sg > 0 ? b : a);
    return ax ? { x0: c0, x1: c1, z0: p, z1: q } : { x0: p, x1: q, z0: c0, z1: c1 };
  };
  const top: XZ = [w.top[0], w.top[1]];
  top[ax] = at + sg * (len + 0.6);
  return wellFrom(plan, w.exit, w.drop, [{ r: rect(0, LAND), d, n: 0 }, { r: rect(LAND, len), d, n: w.n }], top, w.tread, w.head) ?? w;
}

export function turnAlong(plan: Plan, w: Well, stairs: Stair[], avoid: XZ[], others: readonly Well[]): Well {
  const S = siteOf(plan, w.exit, w.drop, stairs, avoid, others, w.width);
  if (!S) return w;
  const { d } = S, ax = d & 1, sg = d < 2 ? 1 : -1, at = w.exit.door.at[ax], mid = w.exit.door.at[1 - ax], half = w.exit.door.w / 2;
  const deep = S.run(d, at, mid - half, mid + half, SHALLOW + 0.1);
  if (deep < LAND || deep > SHALLOW) return w;
  const a0 = Math.min(at, at + sg * deep), a1 = Math.max(at, at + sg * deep);
  const rect = (c0: number, c1: number): Rect => (ax ? { x0: Math.min(c0, c1), x1: Math.max(c0, c1), z0: a0, z1: a1 } : { x0: a0, x1: a1, z0: Math.min(c0, c1), z1: Math.max(c0, c1) });
  const less = ax ? 2 : 3, more = ax ? 0 : 1, L = S.run(less, mid, a0, a1, 8), R = S.run(more, mid, a0, a1, 8);
  const e = R > L ? more : less, k = e === more ? 1 : -1, back = Math.min(L, R), on = Math.max(L, R);
  const n = Math.max(2, Math.ceil(Math.abs(w.drop) / RISER - 1e-6)), run = (n - 1) * GOING, edge = half + PAST;
  if (back > half + 1.5 || on < edge + run + BEYOND) return w;
  const pad = rect(mid - k * back, mid + k * edge), flight = rect(mid + k * edge, mid + k * (edge + run));
  if (!S.holds(pad) || !S.holds(flight)) return w;
  const c = mid + k * (edge + run + 0.7), m = (a0 + a1) / 2;
  return wellFrom(plan, w.exit, w.drop, [{ r: pad, d, n: 0 }, { r: flight, d: e, n }], ax ? [c, m] : [m, c], GOING, w.head) ?? w;
}

export function* layFlights({ plan, st }: Pick<Staging, 'plan' | 'st'>, drops: Map<Exit, number>, widths: Map<Exit, number>, keeps: () => boolean, left: Map<Exit, string>, turn: ReadonlySet<Exit> = new Set()): Generator<void, Well[]> {
  const o = { stairs: st.stairs, ways: st.ways, keep: st.keep, npcs: st.laid?.npcs };
  const wells = yield* sinking(plan, drops, { ...o, widths, keeps }, left);
  const avoid = [...st.ways.filter((w) => !w.exit).map((w) => w.spot), ...st.keep];
  const deeper = wells.map((w) => (turn.has(w.exit) ? turnAlong : deepen)(plan, w, st.stairs, avoid, wells.filter((q) => q !== w)));
  if (deeper.every((w, i) => w === wells[i])) return wells;
  keepWells(plan, []);
  addWells(plan, deeper, o);
  return deeper;
}
