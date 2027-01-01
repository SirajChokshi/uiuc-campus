import type { Business } from '../../../core/data.ts';
import { hasLater, needLater, type LaterName } from '../../../core/hillclimb/load/ldmods-later.ts';
import type { Ctx } from '../../../core/types.ts';
import type { InteriorLayout } from '../api.ts';
import { finishesOf, finishing, roofOf } from '../build.ts';
import { watchRemaking } from '../ewperf/inbuild-remake.ts';
import type { Trim } from '../arch.ts';
import type { Mat } from '../mesher.ts';
import type { Plan } from '../plan.ts';
import type { Surfaces } from '../surfaces.ts';
import { keepFinishTools, wornMats } from '../v2/surfaces-sets.ts';

const known = new WeakMap<Surfaces, Map<Mat, LaterName[]>>();

function namesOf(surf: Surfaces, k: Mat): LaterName[] {
  let m = known.get(surf);
  if (!m) known.set(surf, (m = new Map()));
  let out = m.get(k);
  if (!out) m.set(k, (out = surf.requests(k).map(({ name, variant }) => (variant === undefined ? name : { name, variant }))));
  return out;
}

export function surfacesAhead(ctx: Ctx, surf: Surfaces, layout: InteriorLayout, plan: Plan, tenant: (id: string) => Business | undefined): Promise<void> | undefined {
  if (!hasLater(ctx.assets, 'indoors')) return undefined;
  try {
    const { fin, accents } = finishesOf({ ctx, plan, layout, surf, tenant }), mats = new Set<Mat>();
    for (const f of [...fin, ...accents.flatMap((a) => (a ? [...a.values()] : []))]) mats.add(f.floor).add(f.wall).add(roofOf(f));
    return needLater(ctx.assets, 'indoors', [...mats].flatMap((k) => namesOf(surf, k)));
  } catch (e) { console.warn('[interiors] surfaces ahead', e); return undefined; }
}

export function buildSurfaced<B extends { dispose(): void }>(ctx: Ctx, surf: Surfaces, make: () => B, wait: (p: Promise<void>) => Promise<void> = (p) => p): B | Promise<B> {
  if (!hasLater(ctx.assets, 'indoors')) return make();
  const { made, missing, remake } = watchRemaking(ctx.assets, surf, make, (k, old) => surf.remake(k, old));
  if (!missing) return made;
  if (remake) return wait(missing).then(() => { remake(); return made; });
  made.dispose();
  surf.forget();
  return wait(missing).then(() => buildSurfaced(ctx, surf, make, wait));
}

export function* foreseeingSurfaces(ctx: Ctx, surf: Surfaces, layout: InteriorLayout, plan: Plan, tenant: (id: string) => Business | undefined, trim?: Trim): Generator<void, { wait?: Promise<void> }> {
  if (!hasLater(ctx.assets, 'indoors')) return {};
  try {
    const o = { ctx, plan, layout, surf, tenant, trim }, mats = new Set<Mat>();
    const add = ({ fin, accents }: ReturnType<typeof finishesOf>) => { for (const f of [...fin, ...accents.flatMap((a) => (a ? [...a.values()] : []))]) mats.add(f.floor).add(f.wall).add(roofOf(f)); };
    add(yield* finishing(o));
    try {
      const steps = finishing(o, true), keep = keepFinishTools();
      for (;;) { const s = keep(() => steps.next()); if (s.done) { add(s.value); break; } yield; }
      for (const r of plan.rooms) for (const m of wornMats(r)) mats.add(m);
    } catch (e) { console.warn('[interiors] finishes ahead', e); }
    const names: LaterName[] = [];
    for (const k of mats) { names.push(...namesOf(surf, k)); yield; }
    return { wait: needLater(ctx.assets, 'indoors', names) };
  } catch (e) { console.warn('[interiors] surfaces ahead', e); return {}; }
}
