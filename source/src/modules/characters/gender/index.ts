import { genderDraw, genderOf, genderHash, isGender, pickOfGender, readGender, type Gender, type Gendered } from './core.ts';
import { authoredGender } from './body.ts';
import { nameFits, nameFor, nameGender, surname } from './names.ts';
import { placeGender, roleGender } from './roles.ts';
import { pronounsOf, voiceGender, voiceOf, type Pronouns, type GenderVoice } from './words.ts';

export * from './body.ts';
export * from './core.ts';
export * from './names.ts';
export * from './past.ts';
export * from './register.ts';
export * from './roles.ts';
export * from './words.ts';

export interface GenderAsk {
  gender?: Gender | null;
  sex?: Gender | null;
  role?: string | null;
  name?: string | null;
  model?: Gender | null;
  seed?: string | number;
  share?: number;
}

export function decideGender(a: GenderAsk): Gender {
  const role = roleGender(a.role);
  if (role) return role;
  const given = readGender(a.gender) ?? readGender(a.sex);
  if (given) return given;
  const named = nameGender(a.name);
  if (isGender(named)) return named;
  return readGender(a.model) ?? (genderDraw(a.seed ?? a.name ?? 0, 'gender') < (a.share ?? 0.5) ? 'female' : 'male');
}

export interface Persona { gender: Gender; name: string; voice: GenderVoice; pronouns: Pronouns }

export function personaOf(a: GenderAsk & { names?: readonly string[]; full?: boolean }): Persona {
  const gender = decideGender(a), seed = a.seed ?? a.name ?? 0, name = nameFor(gender, seed, a.name ?? undefined, a.names);
  return { gender, name: a.full && !a.name ? `${name} ${surname(seed)}` : name, voice: voiceOf(gender, seed), pronouns: pronounsOf(gender) };
}

export function modelGender(m: Gendered & { id?: string; name?: string; tags?: readonly string[]; kit?: { family?: string } | null; family?: string }): Gender | null {
  return authoredGender({ ...m, gender: genderOf(m), kit: m.kit ?? (m.family ? { family: m.family } : null) });
}

export const pickModel = <T extends Parameters<typeof modelGender>[0]>(list: readonly T[], gender: Gender, seed: string | number, suits?: (t: T) => boolean) =>
  pickOfGender(list, gender, genderDraw(seed, 'model'), suits, modelGender);

export interface SavedPersona { gender?: unknown; sex?: unknown; female?: unknown; name?: string | null; role?: string | null; seed?: string | number; identity?: string | null }

export function savedGender(identity: string | null | undefined): Gender | null {
  return readGender((identity ?? '').split('|')[3]);
}

export function restorePersona(s: SavedPersona, model?: Gender | null): Persona {
  const given = readGender(s.gender) ?? readGender(s.sex) ?? (typeof s.female === 'boolean' ? (s.female ? 'female' : 'male') : null);
  return personaOf({ gender: given, role: s.role, name: s.name, model: model ?? savedGender(s.identity), seed: s.seed ?? genderHash(s.name ?? '') });
}

export interface GenderSeen {
  gender?: Gender | null;
  role?: string | null;
  place?: readonly (string | null | undefined)[];
  name?: string | null;
  model?: Gender | null | readonly (Gender | null)[];
  voice?: Parameters<typeof voiceGender>[0] | null;
  pronouns?: Partial<Pronouns> | string | null;
}

export function genderMismatches(c: GenderSeen): string[] {
  const out: string[] = [], role = roleGender(c.role), g = c.gender;
  if (!isGender(g)) return ['no gender'];
  if (role && role !== g) out.push(`role ${c.role} needs ${role}, is ${g}`);
  const place = c.place && placeGender(...c.place);
  if (place && place !== g) out.push(`place ${c.place!.find(Boolean)} needs ${place}, is ${g}`);
  if (c.name && !nameFits(c.name, g)) out.push(`name ${c.name} is not ${g}`);
  if (c.model !== undefined) for (const m of Array.isArray(c.model) ? c.model : [c.model]) if (m !== g) out.push(`model is ${m ?? 'unknown'}, not ${g}`);
  if (c.voice !== undefined && c.voice !== null && voiceGender(c.voice) !== g) out.push(`voice is ${voiceGender(c.voice) ?? 'unknown'}, not ${g}`);
  if (c.pronouns) {
    const want = pronounsOf(g);
    if (typeof c.pronouns === 'string') { if (!Object.values(want).includes(c.pronouns.toLowerCase()) && c.pronouns !== want.title) out.push(`pronoun ${c.pronouns} is not ${g}`); }
    else for (const [k, v] of Object.entries(c.pronouns)) if (v !== want[k as keyof Pronouns]) out.push(`pronoun ${v} is not ${g}`);
  }
  return out;
}
