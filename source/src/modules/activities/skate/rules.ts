import type { Ctx } from '../../../core/types.ts';
import type {} from '../../skate/api.ts';
import type { Plan } from '../plan.ts';

const OPEN = new Set(['delivery', 'taxi', 'street_race', 'bike_race', 'collectibles', 'tour', 'photo']);

export function skateBan(kind: string, plan: Plan) {
  const rule = plan.script?.skate;
  if (rule !== undefined) return rule === true ? '' : rule || 'No skateboards in this activity';
  if (kind === 'dash') return 'This dash is on foot';
  if (OPEN.has(kind) || plan.vehicle) return '';
  return 'This activity is played on foot';
}

export function banSkate(ctx: Ctx, kind: string, plan: Plan, toast: (text: string) => void): (() => void) | undefined {
  const skate = ctx.services.skate, why = skate?.forbid ? skateBan(kind, plan) : '';
  if (!why) return undefined;
  const rode = skate!.riding, lift = skate!.forbid!(why);
  if (rode) toast(`${why}. Skateboard put away`);
  return lift;
}

export function stepOffSkate(ctx: Ctx) { if (ctx.services.skate?.riding) ctx.services.skate.dismount?.(); }
