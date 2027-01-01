import { fillPronouns, isGender, nameFits, nameFor, nameGender, type CharactersService, type Gender, type SavedPersona } from '../../characters/api.ts';
import type { Plan, Step } from '../plan.ts';
import { personLook, restorePerson, roleAmong } from '../persona.ts';
import { aboutLinked, dressingOf } from './gigs/dress.ts';
import { jobOf, type Contact } from './jobs.ts';
import { hostOf } from './regulars.ts';

export interface KeptPerson { seed?: number; gender: Gender; role: string; name?: string }

function speaker(p: Plan, i: number, c: Contact) {
  const s = p.steps[i], job = jobOf(p);
  if (job?.cab) return job.deals.get(p.steps[i + 1])?.who ?? c.name;
  if (c.name) return c.name;
  const host = hostOf(c.appearance ?? {});
  if (host) return host.name;
  const deal = job?.deals.get(s);
  if (deal) return deal.who;
  return [s.intro?.[0], s.lore?.length ? undefined : s.done?.[0]].find((n) => n && nameGender(n)) ?? undefined;
}

function each(p: Plan, f: (c: Contact, name: string | undefined, s: Step | undefined) => Contact) {
  const job = jobOf(p);
  (p.steps ?? []).forEach((s, i) => {
    if (s.npc) s.npc = f(s.npc, speaker(p, i, s.npc), s);
    const c = job?.people.get(s);
    if (c) job!.people.set(s, f(c, speaker(p, i, c), s));
  });
  const d = dressingOf(p);
  if (d?.buddy) d.buddy = f(d.buddy, hostOf(d.buddy.appearance)?.name, undefined);
}

export function castPlan(p: Plan, kept?: readonly KeptPerson[], C?: CharactersService): KeptPerson[] {
  const out: KeptPerson[] = [], used = new Set<KeptPerson>();
  each(p, (c, name) => {
    const look = c.appearance ?? {}, host = hostOf(look);
    const was = kept?.find((k) => !used.has(k) && k.seed === look.seed && (k.name === name || !k.name || !name))
      ?? kept?.find((k) => !used.has(k) && k.seed === look.seed);
    if (was) used.add(was);
    const role = roleAmong(host?.role, look.role, was?.role, nameGender(name) ? undefined : name);
    const back = was && restorePerson({ gender: host?.gender ?? (name && !nameFits(name, was.gender) ? null : was.gender), role, name, seed: look.seed }, { ...look, gender: undefined }, C);
    const appearance = personLook(look, { gender: host?.gender ?? back?.gender, role, name }, C);
    const called = name && nameFor(appearance.gender, look.seed ?? 0, name);
    out.push({ seed: look.seed, gender: appearance.gender, role: appearance.role, ...(called ? { name: called } : {}) });
    return Object.assign(c, { appearance, ...(called ? { name: called } : {}) });
  });
  const job = jobOf(p);
  if (job && dressingOf(p)?.linked) aboutLinked(job);
  return out;
}

export function readCast(raw: unknown): KeptPerson[] | null {
  if (!Array.isArray(raw)) return null;
  const out: KeptPerson[] = [];
  for (const k of raw as SavedPersona[]) {
    if (!k || typeof k !== 'object') continue;
    const name = typeof k.name === 'string' ? k.name : undefined, seed = typeof k.seed === 'number' ? k.seed : undefined;
    const p = restorePerson({ ...k, name, seed, role: typeof k.role === 'string' ? k.role : undefined });
    out.push({ seed, gender: p.gender, role: p.role, ...(name ? { name: p.name } : {}) });
  }
  return out;
}

export function speakerGender(p: Plan | undefined, who: string, at = 0): Gender | null {
  if (!p) return null;
  const job = jobOf(p);
  for (let d = 0; d < p.steps.length; d++) for (const i of [at - d, at + d]) {
    const s = p.steps[i];
    if (!s) continue;
    const c = s.npc ?? job?.people.get(s);
    if (c && (c.name ?? speaker(p, i, c)) === who && isGender(c.appearance.gender)) return c.appearance.gender;
  }
  return null;
}

export function spoken(p: Plan | undefined, who: string, text: string, at = 0) {
  if (!text.includes('{')) return text;
  const g = speakerGender(p, who, at);
  return g ? fillPronouns(text, g) : text;
}
