import {
  decideGender, firstName, genderHash, genderOf, idGender, isFirstName, isGender, isTeamVenue, modelGender, nameFits, personaOf, pickModel, placeGender, roleGender, savedGender,
  type Appearance, type CharactersService, type Gender, type Recurring,
} from '../../../characters/api.ts';
import { lasting } from '../../missions/regulars.ts';
import { personLook, recurring, restorePerson, roleAmong, roleAt as roleAmongPlaces, titleGender, type Stamped } from '../../persona.ts';

export type Look = Stamped;
export type Part = Recurring & { gender: Gender; role: string };
type Cast = Pick<CharactersService, 'castFor' | 'models' | 'genderOf'>;
type Old = Appearance & { sex?: unknown; female?: unknown };
type Flags = Record<string, unknown>;

export interface Ask { name?: string | null; gender?: Gender | null; role: string; seed?: string | number; place?: readonly (string | null | undefined)[] }

const service = (C?: Cast) => C as CharactersService | undefined;
const seedOf = (a: Appearance, name?: string | null) => a.seed ?? a.identity ?? name ?? 0;

export function roleAt(role: string, ...place: (string | null | undefined)[]) {
  const plays = /athlete|player|team|pitcher|kicker/i.test(role);
  if (!plays) place = place.filter((p) => !p || !isTeamVenue(p));
  const g = placeGender(...place);
  if (!g || roleGender(role) || !roleGender(`${role} woman`)) return role;
  const at = roleAmongPlaces(role, ...place);
  return roleGender(at) === g ? at : ['womens_team', 'mens_team'].find((r) => roleGender(r) === g)!;
}

function shown(a: Appearance, C?: Cast): Gender | null {
  const m = a.model ? C?.models?.().find((k) => k.id === a.model) : undefined;
  return savedGender(a.identity) ?? (a.model ? modelGender(m ?? { id: a.model }) ?? idGender(a.model) : null)
    ?? (a.identity ? idGender(a.identity) ?? C?.genderOf?.({ seed: a.seed, identity: a.identity, outfit: a.outfit }) ?? null : null);
}

function fit(a: Old, gender: Gender, role: string, C?: Cast): Look {
  const out: Look & Old = { ...personLook({ ...a, gender, role }, { gender, role }, service(C)) };
  delete out.sex; delete out.female;
  const had = shown(out, C);
  if (had && had !== out.gender) {
    const m = out.model ? pickModel((C?.models?.() ?? []).filter((k) => !k.onCall && k.outfit === out.outfit), out.gender, out.seed ?? 0) : null;
    delete out.identity; delete out.model;
    if (m) out.model = m.id;
  }
  return out;
}

const titled = (role: string, name?: string | null) => (!roleGender(role) && name && !isFirstName(name.split(/\s+/)[0]) && roleGender(name) && titleGender(name) === roleGender(name) && roleGender(`${role} woman`) ? name : role);

export function wear(a: Appearance, ask: Ask, C?: Cast): Look {
  const role = titled(roleAmong(ask.place ? roleAt(ask.role, ...ask.place) : ask.role, a.role) ?? ask.role, ask.name);
  const gender = decideGender({ gender: ask.gender ?? namedGender(ask.name ?? '') ?? genderOf(a as Look), role, name: ask.name, model: shown(a, C), seed: ask.seed ?? seedOf(a, ask.name) });
  return fit(a, gender, role, C);
}

export function person(a: Appearance, ask: Ask, taken?: Set<string>, names?: readonly string[], C?: Cast): { name: string; look: Look } {
  const look = wear(a, ask, C), seed = ask.seed ?? seedOf(a, ask.name);
  const free = names?.filter((n) => !taken?.has(n));
  let name = personaOf({ gender: look.gender, role: look.role, name: ask.name, seed, names: free }).name;
  for (let i = 1; taken?.has(name) && i < 20; i++) name = firstName(look.gender, `${seed}:${i}`, free?.filter((n) => !taken.has(n)));
  taken?.add(name);
  return { name, look };
}

export function part(who: Recurring, role: string, place?: readonly (string | null | undefined)[]): Part {
  const { sex, ...rest } = who;
  return recurring({ ...rest, gender: namedGender(who.name) ?? genderOf(who) ?? sex, role: titled(roleAmong(place ? roleAt(role, ...place) : role, who.role) ?? role, who.name) });
}

const books = new WeakMap<object, () => Flags | undefined>();
export function readSaves(C: Cast | undefined, flags: () => Flags | undefined) { if (C) books.set(C, flags); }

export function keptGender(C: Cast | undefined, id: string): Gender | null {
  const flags = C && books.get(C);
  if (!C || !flags) return null;
  try {
    const book = JSON.parse(String(flags()?.['characters.regulars'] ?? '{}')) as Record<string, string>, id0 = book[id];
    if (typeof id0 !== 'string') return null;
    const model = id0.split(':').slice(2).join(':').split('|')[0], m = C.models?.().find((k) => k.id === model);
    return savedGender(id0) ?? (m ? modelGender(m) : null) ?? idGender(model);
  } catch { return null; }
}

export function castLook(C: Cast | undefined, who: Part, plain: Appearance, troupe?: readonly Recurring[]): Look {
  let a: Appearance;
  try { a = lasting(service(C), who, plain, troupe); } catch { a = lasting(undefined, who, plain); }
  return fit(a, who.gender, who.role, C);
}

export function restore(a: Old, ask: Ask, C?: Cast): { name: string; look: Look } {
  const role = titled(roleAmong(ask.place ? roleAt(ask.role, ...ask.place) : ask.role, a.role) ?? ask.role, ask.name);
  const seed = ask.seed ?? seedOf(a, ask.name), had = shown(a, C);
  const p = restorePerson({ gender: ask.gender ?? namedGender(ask.name ?? '') ?? a.gender, sex: a.sex, female: a.female, role, name: ask.name, seed, identity: a.identity },
    had && !savedGender(a.identity) ? { ...a, identity: `kept:0:-|1||${had[0]}` } : a, service(C));
  const name = personaOf({ gender: p.gender, role: p.role, name: ask.name, seed }).name;
  return { name, look: fit(a, p.gender, p.role, C) };
}

export function sure(a: Appearance, role: string, name?: string | null, C?: Cast): Look {
  const r = titled(roleAmong(a.role, role) ?? role, name);
  if (isGender(a.gender) && a.role === r && (roleGender(r) ?? namedGender(name ?? '') ?? a.gender) === a.gender && (shown(a, C) ?? a.gender) === a.gender && !('sex' in a || 'female' in a)) return a as Look;
  return restore(a, { role: r, name }, C).look;
}

export function keep(a: Appearance, role: string, name?: string | null, C?: Cast): Look {
  return kept(a, sure(a, role, name, C));
}

export function kept(a: Appearance, look: Look): Look {
  if (look === a || Object.isFrozen(a)) return look;
  for (const k of Object.keys(a)) if (!(k in look)) delete (a as Record<string, unknown>)[k];
  return Object.assign(a, look);
}

export const seedFor = (key: string | number) => genderHash(key) % 1000000;
export const fits = (name: string, gender: Gender) => nameFits(name, gender);
export const namedGender = (name: string): Gender | null => titleGender(name);
