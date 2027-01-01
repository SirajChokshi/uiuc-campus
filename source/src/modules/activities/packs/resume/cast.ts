import type { CharactersService } from '../../../characters/api.ts';
import { hostOf, regular } from '../../missions/regulars.ts';
import { castAs, CAST_KEY, roleOn, restoreCast, writeCast } from '../../play-story/people.ts';
import type { Step } from '../../plan.ts';

export const keptCast = (flags: Record<string, unknown> | undefined, old?: unknown) => restoreCast(flags?.[`activities.${CAST_KEY}`] ?? old);

export function castSteps(steps: readonly Step[], flags: Record<string, unknown> | undefined, store?: { set(k: string, v: string): void }, chars?: CharactersService, old?: unknown) {
  const out = keptCast(flags, old);
  steps.forEach((s, i) => {
    if (!s.npc?.appearance) return;
    const key = `intro:${i}`, was = s.npc.appearance, host = hostOf(was);
    const a = castAs(host ? regular(chars, was) : was, { role: roleOn(was, host?.role) || 'host', gender: out[key] }, chars);
    s.npc.appearance = a;
    out[key] = a.gender;
  });
  writeCast(store, out);
  return out;
}
