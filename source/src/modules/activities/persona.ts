import { decideGender, fillPronouns, genderOf, modelGender, nameGender, personaOf, pickModel, nameFits, placeGender, readGender, restorePersona, roleGender, savedGender, UNISEX_NAMES,
  type Appearance, type CharactersService, type Gender, type Persona, type Recurring, type SavedPersona } from '../characters/api.ts';

export interface Who { gender?: Gender | null; sex?: Gender | null; role?: string | null; name?: string | null; seed?: string | number; id?: string }
export type Stamped = Appearance & { gender: Gender; role: string };

export interface AuthoredPerson { name: string; gender: Gender; role: string;   id?: string; seed?: number }

const EVERYWHERE: readonly AuthoredPerson[] = [
  { name: 'Casey', gender: 'female', role: 'orientation leader' },
  { name: 'Robin', gender: 'female', role: 'rider' },
  { name: 'Jules', gender: 'female', role: 'student' },
  { name: 'Dana', gender: 'female', role: 'runner' },
  { name: 'Pip', gender: 'female', role: 'host', id: 'errand-pip' },
  { name: 'Pip', gender: 'male', seed: 2207, role: 'teaching assistant', id: 'ta-pip' },
];

export const AUTHORED: readonly AuthoredPerson[] = [
  ...EVERYWHERE,
  { name: 'Junie', gender: 'female', role: 'president' }, { name: 'Arlo', gender: 'male', role: 'treasurer' }, { name: 'Bea', gender: 'female', role: 'head of publicity' },
  { name: 'Sal', gender: 'male', role: 'founding member' }, { name: 'Chip', gender: 'male', role: 'rival' }, { name: 'Kofi', gender: 'male', role: 'student' },
  { name: 'Ines', gender: 'female', role: 'student' }, { name: 'Mo', gender: 'male', role: 'driver' }, { name: 'Odalys', gender: 'female', role: 'mail clerk' },
  { name: 'Wren', gender: 'female', role: 'staff' }, { name: 'Tomasz', gender: 'male', role: 'student' }, { name: 'Imani', gender: 'female', role: 'staff' },
  { name: 'Felix', gender: 'male', role: 'professor' }, { name: 'Sunita', gender: 'female', role: 'student' }, { name: 'Callum', gender: 'male', role: 'student' },
  { name: 'Bao', gender: 'male', role: 'student' }, { name: 'Rosa', gender: 'female', role: 'student' }, { name: 'Hollis', gender: 'male', role: 'clerk' },
  { name: 'Zip', gender: 'male', role: 'rival' }, { name: 'Priya', gender: 'female', role: 'student' }, { name: 'Luis', gender: 'male', role: 'student' },
  { name: 'Dot', gender: 'female', role: 'student' }, { name: 'Coach Ray', gender: 'male', role: 'coach' }, { name: 'Wen', gender: 'male', role: 'student' },
  { name: 'Bree', gender: 'female', role: 'student' }, { name: 'Jo', gender: 'female', role: 'student' }, { name: 'Theo', gender: 'male', role: 'host' },
  { name: 'Madison', gender: 'female', role: 'student' }, { name: 'Brett', gender: 'male', role: 'student' }, { name: 'Ophelia', gender: 'female', role: 'student' },
  { name: 'Romeo', gender: 'male', role: 'student' }, { name: 'Viola', gender: 'female', role: 'student' }, { name: 'Hamlet', gender: 'male', role: 'student' },
  { name: 'Juliet', gender: 'female', role: 'student' }, { name: 'Captain Deja', gender: 'female', role: 'drumline captain' }, { name: 'Coach Brandt', gender: 'female', role: 'coach' },
  { name: 'Megaphone Marv', gender: 'male', role: 'tour guide' }, { name: 'Clipboard Dot', gender: 'female', role: 'tour guide' }, { name: 'Copycat Kip', gender: 'male', role: 'tour guide' },
  { name: 'Ifeoma', gender: 'female', role: 'student' }, { name: 'Trent', gender: 'male', role: 'driver' }, { name: 'Ozzie', gender: 'male', role: 'driver' },
  { name: 'Dr. Sol', gender: 'male', role: 'professor' }, { name: 'Brick', gender: 'male', role: 'driver' }, { name: 'Mika', gender: 'female', role: 'driver' },
  { name: 'Kota', gender: 'male', role: 'driver' }, { name: 'Big Bo', gender: 'male', role: 'driver' }, { name: 'Chad', gender: 'male', role: 'student' },
  { name: 'Trixie', gender: 'female', role: 'student' }, { name: 'Rocco', gender: 'male', role: 'student' }, { name: 'Kip', gender: 'male', role: 'tour guide' },
  { name: 'Marv', gender: 'male', role: 'tour guide' }, { name: 'Sven', gender: 'male', role: 'rival' }, { name: 'Gerald', gender: 'male', role: 'car' },
  { name: 'Sir Acorn', gender: 'male', role: 'mascot' }, { name: 'Biscuit', gender: 'male', role: 'rover' },
  { name: 'Mikko', gender: 'male', role: 'host' }, { name: 'Odette', gender: 'female', role: 'host' },
];

const BY_NAME = new Map<string, AuthoredPerson>();
for (const a of AUTHORED) {
  if (!BY_NAME.has(a.name.toLowerCase())) BY_NAME.set(a.name.toLowerCase(), a);
  if (a.id) BY_NAME.set(a.id, a);
}
const TA_PIP = BY_NAME.get('ta-pip')!;
BY_NAME.set('ta pip', TA_PIP);
const TA = /\b(ta|teaching assistant)\b/i;
const isTaPip = (role?: string | null, seed?: string | number, id?: string) => seed === TA_PIP.seed || id === 'ta-pip' || TA.test(role ?? '') || TA.test((id ?? '').replace(/[-_:#]/g, ' '));

export function authoredPerson(name?: string | null, by: { role?: string | null; seed?: string | number; id?: string } = {}): AuthoredPerson | undefined {
  const key = name?.trim().toLowerCase();
  if (!key) return undefined;
  if (key === 'pip' && isTaPip(by.role, by.seed, by.id)) return TA_PIP;
  return BY_NAME.get(key);
}

const always = (a?: AuthoredPerson) => (a && EVERYWHERE.includes(a) ? a : undefined);
export const namesFor = (gender: Gender, list: readonly string[]) => list.filter((n) => nameFits(n, gender) && (always(authoredPerson(n))?.gender ?? gender) === gender);

export function spawned(look: Stamped, name?: string) {
  const a = always(authoredPerson(name, look)), role = roleAmong(look.role, roleGender(look.occupation) ? look.occupation : null, name && !nameGender(name) ? name : null) ?? roleOf(look);
  const gender = decideGender({ gender: look.gender ?? a?.gender, role, name, seed: look.seed });
  return { appearance: gender === look.gender && role === look.role ? look : personLook(look, { gender, role, name }), gender, role, ...(name ? { name } : {}) };
}

const bodyOf = (m: Parameters<typeof modelGender>[0]) => modelGender(m);

const OUTFIT_ROLE: Record<NonNullable<Appearance['outfit']>, string> = { casual: 'passer-by', student: 'student', police: 'police', staff: 'staff', athlete: 'athlete', player: 'player' };

const roleOf = (look: Appearance) => look.occupation || OUTFIT_ROLE[look.outfit ?? 'casual'];

export function titleGender(name: string | null | undefined): Gender | null {
  if (!name) return null;
  const g = nameGender(name);
  return g === 'female' || g === 'male' ? g : g === 'unisex' ? null : roleGender(name);
}

export function roleAmong(...roles: (string | null | undefined)[]): string | undefined {
  return roles.find((r) => roleGender(r)) ?? roles.find((r) => !!r) ?? undefined;
}

export function roleAt(role: string, ...places: (string | null | undefined)[]): string {
  if (roleGender(role) || roleGender(`${role} woman`) === null) return role;
  for (const p of places) {
    const g = p ? placeGender(p) : null;
    if (!p || !g) continue;
    if (roleGender(p) === g) return p;
    const who = fillPronouns('{women|men}', g), at = `${who} ${role}`;
    return roleGender(at) === g ? at : who;
  }
  return role;
}

const modelOf = (C: CharactersService | undefined, id: string) => C?.models?.().find((m) => m.id === id);

function shown(look: Appearance, C?: CharactersService): Gender | null {
  return savedGender(look.identity) ?? (look.model ? bodyOf(modelOf(C, look.model) ?? { id: look.model }) : null);
}

function fitted(look: Appearance, gender: Gender, C?: CharactersService): Appearance {
  const saved = savedGender(look.identity), old = look.model ? modelOf(C, look.model) : undefined, body = look.model ? bodyOf(old ?? { id: look.model }) : null;
  const other = (g: Gender | null) => !!g && g !== gender;
  if (!other(saved) && !other(body)) return look;
  const { identity: _i, model, ...rest } = look;
  delete (rest as { sex?: unknown }).sex;
  if (!model) return rest;
  if (!other(body)) return { ...rest, model };
  const all = (C?.models?.() ?? []).filter((m) => !m.onCall && (m.outfit === 'player') === (look.outfit === 'player'));
  const suits = (m: (typeof all)[number]) => m.outfit === (old?.outfit ?? look.outfit) && m.occupation === (old?.occupation ?? look.occupation);
  const next = pickModel(all, gender, look.seed ?? model, suits);
  return next ? { ...rest, model: next.id } : rest;
}

const DRAWN = Symbol('drawn');
type Drawn = Appearance & { [DRAWN]?: string };
const drawOf = (l: Appearance) => `${l.seed}:${l.gender}`;
const isDrawn = (l: Drawn) => l[DRAWN] === drawOf(l) && !l.identity && !l.model;

export function personLook(given: Appearance | undefined, who: Who = {}, C?: CharactersService): Stamped {
  const look = given ?? {};
  const ta = [who.role, look.role].find((r) => r && TA.test(r));
  const authored = look.outfit === 'player' ? undefined : authoredPerson(who.name, { role: ta, seed: who.seed === TA_PIP.seed ? who.seed : look.seed ?? who.seed, id: who.id });
  const fixed = always(authored), asked = roleAmong(who.role, look.role, roleGender(look.occupation) ? look.occupation : null, who.name && !nameGender(who.name) ? who.name : null);
  const role = fixed === TA_PIP && !roleGender(asked) ? fixed.role : asked ?? authored?.role ?? roleOf(look);
  const own = genderOf(who) ?? (fixed && !isDrawn(look) ? genderOf(look) : null) ?? fixed?.gender, named = nameGender(who.name), loose = !own && isDrawn(look) && (named === 'female' || named === 'male' || !!authored);
  const gender = decideGender({ gender: own ?? (loose ? authored?.gender : genderOf(look) ?? authored?.gender), role, name: who.name, model: shown(look, C), seed: who.seed ?? look.seed ?? who.name ?? 0 });
  const out: Drawn = fitted(look, gender, C), was = isDrawn(look);
  const still = !own && !named && !authored && !roleGender(role) && !shown(look, C) && (!genderOf(look) || was);
  if (out === look && look.gender === gender && look.role === role && still === was) return look as Stamped;
  const { [DRAWN]: _d, ...rest } = out;
  const next: Stamped & Drawn = { ...rest, gender, role };
  if (still) next[DRAWN] = drawOf(next);
  return next;
}

export function dressedAs(look: Appearance | undefined, clothes: Partial<Appearance>, who: Who = {}, C?: CharactersService): Stamped {
  const kept = roleGender(look?.role) ? look?.role : undefined, own = personLook(look, kept ? { ...who, role: kept } : who, C), { gender: _g, role: _r, ...rest } = clothes;
  const role = kept ?? roleAmong(who.role, clothes.role, own.role) ?? own.role;
  const next: Stamped & Drawn = personLook({ ...own, ...rest, gender: own.gender, role }, { ...who, role, gender: own.gender }, C);
  if (isDrawn(own) && !roleGender(next.role) && !who.gender && !who.name) next[DRAWN] = drawOf(next);
  return next;
}

export function personaFor(who: Who, names?: readonly string[]): Persona {
  const authored = authoredPerson(who.name, who), fixed = always(authored), role = who.role;
  const gender = decideGender({ gender: genderOf(who) ?? authored?.gender, role, name: who.name, seed: who.seed });
  const p = personaOf({ gender, role, name: who.name, seed: who.seed, names: names && namesFor(gender, names) });
  if (who.name || (always(authoredPerson(p.name))?.gender ?? gender) === gender) return p;
  return personaOf({ gender, role, seed: who.seed, names: namesFor(gender, UNISEX_NAMES) });
}

export function recurring(who: Recurring, seed: string | number = who.id ?? who.name): Recurring & { gender: Gender; role: string } {
  const authored = authoredPerson(who.name, { role: who.role, seed, id: who.id }), fixed = always(authored);
  const role = fixed === TA_PIP && !roleGender(who.role) ? fixed.role : roleAmong(who.role) ?? who.jobs?.[0] ?? authored?.role ?? OUTFIT_ROLE[who.outfit ?? 'casual'];
  const gender = decideGender({ gender: genderOf(who) ?? authored?.gender, role, name: who.name, seed });
  return { ...who, name: personaOf({ gender, role, name: who.name, seed }).name, gender, role };
}

export function restorePerson<T extends SavedPersona>(saved: T, look?: Appearance, C?: CharactersService): T & { gender: Gender; role: string; name: string } {
  const authored = look?.outfit === 'player' || saved.role === 'player' ? undefined : authoredPerson(saved.name, { role: [saved.role, look?.role].find((r) => r && TA.test(r)), seed: saved.seed === TA_PIP.seed ? saved.seed : look?.seed ?? saved.seed });
  const fixed = always(authored), role = roleAmong(saved.role, look?.role) ?? authored?.role ?? (look ? roleOf(look) : 'passer-by');
  const old = readGender(saved.sex) ?? genderOf({ female: typeof saved.female === 'boolean' ? saved.female : null }) ?? (look ? shown(look, C) : null);
  const p = restorePersona({ gender: readGender(saved.gender) ?? look?.gender ?? authored?.gender, role, name: saved.name, seed: saved.seed ?? look?.seed, identity: saved.identity ?? look?.identity }, old);
  return { ...saved, gender: p.gender, role, name: p.name };
}

export const modelBody = (id: string, C?: CharactersService): Gender | null => bodyOf(modelOf(C, id) ?? { id });
