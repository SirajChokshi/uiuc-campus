import type { Ctx } from '../../../core/types.ts';
import type { Plan } from '../carin/api.ts';
import { keepPlan, keptPlan } from '../carin/state.ts';
import { planFor } from '../carin/temper.ts';
import type { Car } from '../vehicle.ts';

const MEMORY = 60;

interface Early { plan: Plan; across: boolean; at: number }
const early = new WeakMap<object, Early>();

function resited(ctx: Ctx, v: Car, was: Plan, across: boolean): Plan {
  return { ...planFor(ctx, v, was.angry, across, was.temper), angry: was.angry };
}

export function planEarly(ctx: Ctx, v: Car, angry: boolean, across: boolean): Plan {
  const was = early.get(v), known = was && ctx.time - was.at < MEMORY && ctx.time >= was.at ? was : null;
  const plan = !known ? planFor(ctx, v, angry, across) : known.across === across ? { ...known.plan } : resited(ctx, v, known.plan, across);
  early.set(v, { plan: { ...plan }, across, at: ctx.time });
  keepPlan(v, plan);
  return plan;
}

export function planNow(ctx: Ctx, v: Car, angry: boolean, across: boolean): Plan {
  const kept = keptPlan(v), was = early.get(v);
  early.delete(v);
  if (kept) return !was || was.across === across ? kept : resited(ctx, v, kept, across);
  if (was && ctx.time - was.at < MEMORY && ctx.time >= was.at) return was.across === across ? { ...was.plan } : resited(ctx, v, was.plan, across);
  return planFor(ctx, v, angry, across);
}
