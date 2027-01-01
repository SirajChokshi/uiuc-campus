import type { Ctx } from '../../../core/types.ts';
import '../../police/api.ts';
import type { Plan } from '../plan.ts';

const LONGEST = 90;
const held = new WeakMap<object, number>();

export function watchCustody(ctx: Ctx) {
  if (held.has(ctx) || !ctx.events?.on) return;
  held.set(ctx, -Infinity);
  ctx.events.on('police:busted', () => { held.set(ctx, ctx.time); });
  ctx.events.on('police:released', () => { held.set(ctx, -Infinity); });
}

export function wanted(ctx: Ctx) {
  const P = ctx.services.police as (Ctx['services']['police'] & { bust?: unknown }) | undefined;
  if (!P) return false;
  if (P.level > 0) return true;
  if ('bust' in P) return !!P.bust;
  const t = ctx.time - (held.get(ctx) ?? -Infinity);
  return t >= 0 && t < LONGEST;
}

export const takesOver = (plan: Plan) => !!plan.vehicle || !!plan.course || (plan.script?.police === false);
