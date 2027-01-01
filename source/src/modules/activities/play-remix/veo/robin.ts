import type { Appearance, CharactersService, Gender } from '../../../characters/api.ts';
import { ROBIN } from '../../packs/veo/jobs.ts';
import type { Plan } from '../../plan.ts';
import { castLook, keepLook, recurringLook, type CastLook } from '../persona.ts';
import { LEAD } from './api.ts';

export const ROBIN_GENDER: Gender = 'female';
export const leadLook = (plain: Appearance): CastLook => castLook(plain, { role: ROBIN.role, name: LEAD, gender: ROBIN_GENDER });
export const robinLook = (plain: Appearance, C?: CharactersService): CastLook => {
  const look = leadLook(plain);
  return recurringLook(C, { ...ROBIN, gender: ROBIN_GENDER, shirt: look.shirt }, look, look.role);
};

export function withRobin(plan: Plan | null, C?: CharactersService): Plan | null {
  if (!plan) return plan;
  const host = plan.steps[0]?.npc;
  if (!host) return plan;
  const plain = leadLook(host.appearance);
  host.appearance = robinLook(plain, C);
  for (const s of plan.steps.slice(1)) if (s.npc) s.npc.appearance = keepLook(s.npc.appearance, { role: 'rider' }, C);
  const script = plan.script;
  if (script) {
    const stage = script.stage, begin = script.begin;
    if (stage) script.stage = (w, h, ahead, p) => { host.appearance = robinLook(plain, h.ctx.services.characters); return stage(w, h, ahead, p); };
    script.begin = (s) => { host.appearance = robinLook(plain, s.ctx.services.characters); begin?.(s); host.appearance = robinLook(plain, s.ctx.services.characters); };
  }
  return plan;
}
