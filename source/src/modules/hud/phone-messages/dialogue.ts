import { bodyGender, contactNamed, worldPerson } from '../../activities/phone-offers/people.ts';
import { decideGender, fillPronouns, isGender, nameFor, type Gender } from '../../characters/api.ts';
import type { Ctx } from '../../../core/types.ts';

const SUFFIX = /\s*\([^)]*\)$/;
const NEUTRAL = /^(you|narrator|announcer)$/i;

export function speakerGender(ctx: Ctx, name: string): Gender | null {
  const who = name.replace(SUFFIX, '').trim();
  if (!who) return null;
  const S = ctx.services, C = S.characters;
  if (/^you$/i.test(who)) return bodyGender(S.player?.character, C);
  if (NEUTRAL.test(who)) return null;
  for (const p of S.real?.people ?? []) {
    if (!p.alive || (p.name !== who && p.actor?.name !== who)) continue;
    const g = bodyGender(p.actor, C) ?? bodyGender(p.ped, C) ?? bodyGender(p.body, C) ?? bodyGender(p.look ? { appearance: p.look } : null, C);
    if (g) return g;
  }
  const id = contactNamed(who, S.activities?.active?.id), c = id ? S.phone?.messages.get(id) : S.phone?.messages.contacts.find((k) => k.name.replace(SUFFIX, '') === who);
  if (isGender(c?.gender)) return c!.gender!;
  const w = id ? worldPerson(id, ctx) : null;
  if (w) return w.gender;
  const at = S.player?.position;
  if (at) for (const p of S.pedestrians?.near(at.x, at.z, 30) ?? []) if (p.name === who) {
    const g = bodyGender(p, C);
    if (g) return g;
  }
  return null;
}

export function spoken(ctx: Ctx, text: string, gender: Gender | null, name = ''): string {
  if (!text.includes('{')) return text;
  const M = ctx.services.phone?.messages;
  if (M?.words && text.includes('@')) {
    const id = contactNamed(name.replace(SUFFIX, ''), ctx.services.activities?.active?.id) ?? '';
    text = M.words(text, id);
  }
  const g = gender ?? (name ? decideGender({ name, seed: name }) : null);
  return g ? text.replace(/\{[^{}]+\}/g, (s) => (s === '{title}' ? s : fillPronouns(s, g))) : text;
}

export const barkName = (name: string | undefined, gender: Gender | null) => (name && gender ? nameFor(gender, name, name) : name);
