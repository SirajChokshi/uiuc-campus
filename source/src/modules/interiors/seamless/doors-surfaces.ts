
import type { Business } from '../../../core/data.ts';
import { hasLater, needLater, type LaterName } from '../../../core/hillclimb/load/ldmods-later.ts';
import type { Ctx } from '../../../core/types.ts';
import type { InteriorLayout } from '../api.ts';
import type { Trim } from '../arch.ts';
import { finishesOf, roofOf } from '../build.ts';
import type { Mat } from '../mesher.ts';
import type { Plan } from '../plan.ts';
import type { Surfaces } from '../surfaces.ts';
import { wornMats } from '../v2/surfaces-sets.ts';

const asked = new WeakMap<Plan, { p: Promise<void> | undefined }>();

export function finishedMats(ctx: Ctx, surf: Surfaces, layout: InteriorLayout, plan: Plan, tenant: (id: string) => Business | undefined, trim?: Trim): Set<Mat> {
  const { fin, accents } = finishesOf({ ctx, plan, layout, surf, tenant, trim }, true), mats = new Set<Mat>();
  for (const f of [...fin, ...accents.flatMap((a) => (a ? [...a.values()] : []))]) mats.add(f.floor).add(f.wall).add(roofOf(f));
  for (const r of plan.rooms) for (const m of wornMats(r)) mats.add(m);
  return mats;
}

export function finishesAhead(ctx: Ctx, surf: Surfaces, layout: InteriorLayout, plan: Plan, tenant: (id: string) => Business | undefined, trim: () => Trim | undefined): Promise<void> | undefined {
  if (!hasLater(ctx.assets, 'indoors')) return undefined;
  const had = asked.get(plan);
  if (had) return had.p;
  const mine: { p: Promise<void> | undefined } = { p: undefined };
  asked.set(plan, mine);
  try {
    const names: LaterName[] = [...finishedMats(ctx, surf, layout, plan, tenant, trim())].flatMap((k) => surf.requests(k).map(({ name, variant }) => (variant === undefined ? name : { name, variant })));
    mine.p = needLater(ctx.assets, 'indoors', names)?.then(() => { mine.p = undefined; });
  } catch (e) { console.warn('[interiors] finishes ahead', e); }
  return mine.p;
}

export const both = (a: Promise<void> | undefined, b: Promise<void> | undefined) => (a && b ? Promise.all([a, b]).then(() => {}) : a ?? b);
