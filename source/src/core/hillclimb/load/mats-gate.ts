
import { PLAN, type InitPlan } from '../../boot.ts';
import { offline } from '../../offline.ts';
import { startupFor } from '../../startup.ts';
import type { Ctx } from '../../types.ts';

interface Gate { open: () => void; done: Promise<void>; early: boolean }
const gates = new WeakMap<object, Gate>();
let taker: { name: string; beside: readonly string[] } | undefined;

export function takesEarly(name: string, beside: readonly string[] = []) {
  taker = { name, beside };
  return awaitEarly;
}

export function mayOverlap(from: string, skip: readonly string[], plan: InitPlan = PLAN) {
  if (!taker || offline.on || skip.includes(taker.name)) return false;
  const { name, beside } = taker;
  if (plan[name]) return false;
  return Object.entries(plan).every(([m, deps]) => !deps || m === from || beside.includes(m) || !deps.includes(from) || deps.includes(name));
}

export function startEarly(ctx: Ctx, from: string, init: () => void | Promise<void>): Promise<void> | undefined {
  if (gates.has(ctx) || !startupFor(ctx).pending || !mayOverlap(from, (ctx.config.params.get('skip') ?? '').split(','))) return undefined;
  let open!: () => void;
  const freed = new Promise<void>((r) => (open = r));
  const g: Gate = { open: () => { g.early = true; open(); }, done: freed, early: false };
  gates.set(ctx, g);
  g.done = (async () => init())();
  g.done.then(() => { if (gates.get(ctx) === g) gates.delete(ctx); }, () => {});
  return Promise.race([g.done, freed]);
}

export const canLetGo = (ctx: object) => gates.has(ctx);
export function letGo(ctx: object) { gates.get(ctx)?.open(); }

export function awaitEarly(ctx: object): Promise<void> | undefined {
  const g = gates.get(ctx);
  return g?.early ? g.done : undefined;
}
