import { authoredGender, decideGender, fillPronouns, firstName, GENDERS, genderOf, isGender, nameFits, nameFor, nameGender, personaOf, pickModel, placeGender, readGender, roleGender, savedGender,
  type Appearance, type CharactersService, type Gender, type ModelInfo, type Persona, type Recurring } from '../../characters/api.ts';
import type { NpcOptions } from '../../pedestrians/api.ts';
import { lasting } from '../missions/regulars.ts';
import { personaFor, personLook, recurring as sharedRecurring, restorePerson, roleAmong, roleAt, type Stamped } from '../persona.ts';
import { asking, type Spawners } from '../play-real/cast/asking.ts';

export type CastLook = Stamped;
export type SavedLook = Appearance & { sex?: unknown; female?: unknown };
type Caster = Pick<CharactersService, 'models' | 'resolve' | 'castFor' | 'genderOf'>;
const full = (C?: Caster | null) => (C ?? undefined) as CharactersService | undefined;

export const castNameGender = (name: string | null | undefined) => nameGender(name);
export const castNameFits = (name: string, gender: Gender) => nameFits(name, gender);
export const castNameFor = (gender: Gender, seed: string | number, name?: string) => nameFor(gender, seed, name);
export const castModelGender = (m: Pick<ModelInfo, 'id'> & Partial<ModelInfo>): Gender | null => authoredGender(m);
export const knownModels = (list: readonly ModelInfo[]) => list.map((m) => ({ ...m, sex: authoredGender(m) ?? undefined }));

const modelsOf = (C?: Caster | null): readonly ModelInfo[] => { try { return C?.models?.() ?? []; } catch { return []; } };

function lookGender(look: SavedLook, C?: Caster | null): Gender | null {
  const saved = savedGender(look.identity);
  if (saved) return saved;
  const g = look.model ? castModelGender(modelsOf(C).find((q) => q.id === look.model) ?? { id: look.model }) : null;
  if (g) return g;
  if (look.identity && C?.genderOf) { try { return readGender(C.genderOf(look)); } catch { return null; } }
  return null;
}

const TEAM = /\b(softball|football|baseball|basketball|volleyball|soccer|wrestling|hockey|field hockey|team)\b/i;
const VENUE = /\b(field|fields|stadium|arena|park|court|courts|rink|complex|diamond|track|float)\b/i;
const STREET = /\b(street|st|avenue|ave|road|rd|drive|dr|lane|boulevard|blvd|lot|parking|garage)\b/i;
const TEAM_ROLE: Record<Gender, string> = { female: 'womens_team', male: 'mens_team' };

export const venueGender = (venue: string | null | undefined) => (venue && (TEAM.test(venue) || (VENUE.test(venue) && !STREET.test(venue))) ? roleGender(venue) : null);
const sharedGender = (g: string) => venueGender(g) ?? placeGender(g);

export const groupOf = (place: string | null | undefined, team: boolean) => {
  if (!place) return null;
  if (venueGender(place)) return team ? place : null;
  return placeGender(place) ? place : null;
};

export function groupRole(role: string, ...groups: readonly (string | null | undefined)[]) {
  if (roleGender(role) || /\b(nurse|paramedic|judge|thief|prankster|rival|marshal|photographer|cook)\b/i.test(role)) return role;
  for (const g of groups) {
    const shared = g ? sharedGender(g) : null;
    if (!g || !shared) continue;
    if (roleGender(`${role} woman`) === null) return role;
    if (roleGender(g) === shared) return g;
    const at = roleAt(role, g);
    if (roleGender(at) === shared) return at;
    return TEAM_ROLE[shared];
  }
  return role;
}

export interface CastAsk {
  role: string;
  name?: string | null;
  gender?: unknown;
  group?: string | null;
  seed?: string | number;
}

const namedGender = (name?: string | null) => { const g = nameGender(name); return isGender(g) ? g : null; };

export function castGender(ask: CastAsk, look: SavedLook = {}, C?: Caster | null): Gender {
  const role = groupRole(ask.role, ask.group);
  const gender = readGender(ask.gender) ?? namedGender(ask.name) ?? readGender(look.gender) ?? readGender(look.sex) ?? genderOf({ female: typeof look.female === 'boolean' ? look.female : null });
  return restorePerson({ gender, role, name: ask.name, seed: ask.seed ?? look.seed ?? ask.name ?? role }, { ...look, gender: gender ?? undefined, role }, full(C)).gender;
}

export function castLook(look: SavedLook, ask: CastAsk, C?: Caster | null): CastLook {
  const role = groupRole(ask.role, ask.group), gender = castGender(ask, look, C);
  const { sex: _sex, female: _female, ...rest } = look;
  const had = lookGender(look, C) ?? readGender(look.gender) ?? readGender(look.sex);
  const out: Appearance = { ...rest, gender, role };
  if (had && had !== gender) delete out.identity;
  if (out.model) {
    const m = castModelGender(modelsOf(C).find((q) => q.id === out.model) ?? { id: out.model });
    if (!m && !C?.models && had && had !== gender) delete out.model;
    if (m && m !== gender) {
      delete out.identity;
      const old = modelsOf(C).find((q) => q.id === out.model), fit = modelsOf(C).filter((q) => !q.onCall && q.outfit !== 'player');
      const next = pickModel(knownModels(fit), gender, out.seed ?? 0, (q) => q.outfit === (old?.outfit ?? out.outfit));
      if (next) out.model = next.id; else delete out.model;
    }
  }
  return personLook(out, { gender, role, name: ask.name }, full(C));
}

export function keepLook(look: SavedLook, ask: CastAsk, C?: Caster | null): CastLook {
  const role = roleAmong(look.role, ask.role) ?? ask.role, group = roleGender(role) ? null : ask.group;
  if (isGender(look.gender) && look.role && groupRole(role, group) === role && nameFits(ask.name ?? '', look.gender) && (roleGender(role) ?? look.gender) === look.gender) {
    const had = lookGender(look, C);
    if (!had || had === look.gender) return look as CastLook;
  }
  return castLook(look, { ...ask, role, group }, C);
}

export function stampLook(look: SavedLook, ask: CastAsk, C?: Caster | null): CastLook {
  const out = keepLook(look, ask, C);
  if (out === look || Object.isFrozen(look)) return out;
  for (const k of ['identity', 'model', 'sex', 'female'] as const) if (!(k in out)) delete look[k];
  return Object.assign(look, out);
}

export const castPersona = (look: CastLook, name?: string | null): Persona =>
  personaFor({ gender: look.gender, role: look.role, seed: look.seed ?? name ?? look.role, name });

export type Namer = (gender: Gender, seed: string | number, used: ReadonlySet<string>) => string;
const NONE: ReadonlySet<string> = new Set();
function left(namer: Namer, gender: Gender, seed: string | number, used: ReadonlySet<string>) {
  const name = namer(gender, seed, used);
  if (used.has(name)) return null;
  for (const s of [seed, 1, 2, 3, 5]) if (namer(gender, s, used) !== firstName(gender, s)) return name;
  return null;
}

export function drawNamed(namer: Namer, r: number, ask: CastAsk, used: ReadonlySet<string> = NONE): { name: string; gender: Gender; role: string } {
  const role = groupRole(ask.role, ask.group), need = roleGender(role) ?? readGender(ask.gender);
  const seed = ask.seed ?? Math.floor(r * 1e6);
  const gender = decideGender({ gender: need, role, seed });
  const name = left(namer, gender, seed, used) ?? namer(gender, seed, NONE);
  return { name: personaOf({ gender, role, name, seed }).name, gender, role };
}

export const namesLeft = (namer: Namer, used: ReadonlySet<string>) => GENDERS.some((g) => !!left(namer, g, 0, used));

export function nthNamed(namer: Namer, n: number, seed: string | number, ask: CastAsk, used: readonly string[] = []) {
  const taken = new Set(used);
  let out = drawNamed(namer, 0, { ...ask, seed }, taken);
  for (let i = 0; i <= n; i++) {
    if (!left(namer, decideGender({ gender: readGender(ask.gender), role: groupRole(ask.role, ask.group), seed: `${seed}:${i}` }), `${seed}:${i}`, taken)) { taken.clear(); for (const u of used) taken.add(u); }
    out = drawNamed(namer, 0, { ...ask, seed: `${seed}:${i}` }, taken);
    taken.add(out.name);
  }
  return out;
}

export const speakOf = (text: string, who: Gender | { gender?: Gender | null; sex?: Gender | null }) => fillPronouns(text, genderOf(who) ?? personaFor({}).gender);

export function settleLook(C: Caster | null | undefined, look: CastLook, opts?: { lasting?: boolean; unpacked?: boolean }): CastLook {
  let out: Appearance = look;
  try { out = C?.resolve?.(look, opts) ?? look; } catch { out = look; }
  return castLook({ ...out, gender: readGender(out.gender) ?? look.gender }, { role: look.role, gender: look.gender }, C);
}

export function recurring(who: Recurring, role: string): Recurring & { gender: Gender; role: string } {
  const r = who.role || role, gender = castGender({ role: r, name: who.name, gender: who.gender, seed: who.id ?? who.name }, { sex: who.sex });
  return sharedRecurring({ ...who, gender, sex: gender, role: r });
}

export function recurringLook(C: Caster | null | undefined, who: Recurring, plain: Appearance, role: string, troupe?: readonly Recurring[]): CastLook {
  const ask = recurring(who, role), want = castLook(plain, { role: ask.role, gender: ask.gender }, C);
  let out: Appearance = want;
  try { out = lasting(full(C), ask, want, troupe?.map((t) => sharedRecurring(recurring(t, t.role || role)))); } catch { out = want; }
  return castLook({ ...out, gender: readGender(out.gender) ?? ask.gender }, { role: ask.role, gender: ask.gender }, C);
}

export const actorOf = (look: CastLook) => ({ appearance: look, gender: roleGender(look.role) ?? look.gender, role: look.role });

const worn = new WeakMap<object, CastLook>();
type Body = { gender?: Gender; appearance?: Appearance; setAppearance?(a: Appearance): void };

export function wore(body: object | null | undefined, look: CastLook) { if (body) worn.set(body, look); }

export function bodyGender(body: Body | null | undefined, C?: Caster | null): Gender | null {
  if (!body) return null;
  return genderOf(body) ?? worn.get(body)?.gender ?? (body.appearance ? lookGender(body.appearance, C) : null);
}

export const bodyFits = (body: Body | null | undefined, look: CastLook, C?: Caster | null) => bodyGender(body, C) === look.gender;

export function refit(body: Body | null | undefined, look: CastLook, C?: Caster | null) {
  if (!body) return;
  if (!bodyFits(body, look, C)) {
    try { body.setAppearance?.(look); } catch { return; }
  }
  wore(body, look);
}

export const shownGender = (look: SavedLook | null | undefined, C?: Caster | null): Gender | null => (look ? lookGender(look, C) ?? readGender(look.gender) ?? readGender(look.sex) : null);

export const keptFits = (kept: SavedLook | null | undefined, look: CastLook, C?: Caster | null) => shownGender(kept, C) === look.gender;

export function seatDriver(C: Pick<CharactersService, 'setDriver'> | null | undefined, v: object | null | undefined, who: CastLook) {
  if (!v) return;
  try { C?.setDriver?.(v, who); } catch {   }
}

export const driverLook = (seed: number, role = 'driver', plain: Appearance = {}): CastLook => castLook({ seed, outfit: 'casual', backpack: false, ...plain }, { role, seed });

export function drawing<T>(kit: { student(rng: () => number, extra?: Partial<Appearance>): Appearance }, ask: (i: number) => CastAsk, make: () => T, drew?: (l: CastLook) => void): T {
  const was = kit.student;
  let i = 0;
  kit.student = (rng, extra) => { const l = castLook(was(rng, extra), ask(i++)); drew?.(l); return l; };
  try { return make(); } finally { kit.student = was; }
}

const told = <O extends NpcOptions>(o: O | undefined): O | undefined => {
  const look = o?.appearance;
  if (!o || !look || !isGender(look.gender) || !look.role) return o;
  const role = roleAmong(look.role, o.role) ?? look.role;
  return { ...o, gender: roleGender(role) ?? look.gender, role };
};

export function spawning<T>(peds: Spawners | null | undefined, make: () => T): T {
  return asking(peds, told, make);
}
