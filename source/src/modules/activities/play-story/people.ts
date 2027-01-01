import { fillPronouns, genderOf, isGender, nameFits, nameGender, roleGender, voiceOf,
  type Appearance, type CharactersService, type Gender, type Gendered, type GenderVoice, type SavedPersona } from '../../characters/api.ts';
import { labelRole } from '../../pedestrians/actors/persona.ts';
import { hostOf } from '../missions/regulars.ts';
import { personaFor, personLook, restorePerson, roleAmong, roleAt, type Stamped } from '../persona.ts';

export interface Known { gender: Gender; role: string }

const known = (gender: Gender, role: string): Known => ({ gender, role });
const f = (role: string) => known('female', role), m = (role: string) => known('male', role);

export const KNOWN: Readonly<Record<string, Known>> = {
  Junie: f('president'), Arlo: m('treasurer'), Bea: f('head of publicity'), Sal: m('founding member'), Chip: m('rival'),
  Kofi: m('student'), Ines: f('student'), Mo: m('driver'),
  Odalys: f('mail clerk'), Wren: f('staff'), Tomasz: m('student'), Imani: f('staff'), Felix: m('professor'), Sunita: f('student'),
  Callum: m('student'), Bao: m('student'), Rosa: f('student'), Hollis: m('clerk'), Pip: f('host'),
  Casey: f('orientation leader'), Zip: m('rival'), Robin: f('rider'),
  Priya: f('student'), Luis: m('student'), Dot: f('student'), 'Coach Ray': m('coach'), Wen: m('student'), Bree: f('student'),
  Jo: f('student'), Jules: f('student'), Theo: m('host'),
  Madison: f('student'), Brett: m('student'), Ophelia: f('student'), Romeo: m('student'), Viola: f('student'), Hamlet: m('student'), Juliet: f('student'),
  'Captain Deja': f('drumline captain'), 'Coach Brandt': f('coach'), 'Megaphone Marv': m('tour guide'), 'Clipboard Dot': f('tour guide'), 'Copycat Kip': m('tour guide'),
  Ifeoma: f('student'), Trent: m('driver'), Ozzie: m('driver'), 'Dr. Sol': m('professor'), Brick: m('driver'), Mika: f('driver'), Kota: m('driver'), 'Big Bo': m('driver'),
  Chad: m('student'), Trixie: f('student'), Rocco: m('student'),
  Kip: m('tour guide'), Marv: m('tour guide'), Sven: m('rival'),
  Gerald: m('car'), 'Sir Acorn': m('mascot'), Biscuit: m('rover'),
};

const NAMESAKES: Readonly<Record<string, Known>> = { 'Pip#2207': m('teaching assistant') };

export const SEEDED: Readonly<Record<number, Known & { name: string }>> = Object.fromEntries(
  [[4127, '#ff5f05'], [900, '#13294b'], [901, '#13294b'], [902, '#13294b'], [5150, '#7b4fd6'], [9077, '#d8264f'], [7311, '#d8264f']].map(([seed, shirt]) => {
    const h = hostOf({ seed: seed as number, shirt: shirt as string })!;
    return [seed, { name: h.name, gender: h.gender!, role: h.role! }];
  }));

export const ERRAND_SEEDS: Readonly<Record<number, string>> = {
  51: 'Odalys', 700: 'Wren', 731: 'Tomasz', 762: 'Imani', 793: 'Felix', 824: 'Sunita', 855: 'Callum', 886: 'Bao', 917: 'Rosa',
  17: 'Ines', 26: 'Hollis', 61: 'Pip',
};

const seeded = (a?: Appearance | null) => (a ? hostOf(a) : undefined);
const authored = (name?: string | null) => { const n = name?.trim() ?? ''; return Object.hasOwn(KNOWN, n) ? KNOWN[n] : undefined; };


export interface Ask {
  name?: string | null; role?: string | null; gender?: Gender | null; seed?: string | number;
  place?: readonly (string | null | undefined)[];
  stranger?: boolean;
}
export type Cast = Stamped;

const saved = new Map<string, Gender>();

export function storyId(name: string, a?: Appearance | null) {
  const o = `${name}#${a?.seed}`;
  return `story:${Object.hasOwn(NAMESAKES, o) ? o : name}`;
}
const namesakes = new Map<string, Known>();
export function keepNamesake(name: string, was: Appearance, look: Appearance) {
  const o = NAMESAKES[`${name}#${was.seed}`];
  if (o && look.seed !== undefined) namesakes.set(`${name}#${look.seed}`, o);
}

export function knownOf(name?: string | null, a?: Appearance | null, stranger = false): Known | undefined {
  const s = seeded(a);
  if (s) return { gender: s.gender!, role: s.role! };
  const o = NAMESAKES[`${name}#${a?.seed}`] ?? namesakes.get(`${name}#${a?.seed}`);
  if (o) return o;
  const k = authored(name);
  return k && stranger && nameGender(name) === 'unisex' ? undefined : k;
}

export const roleOn = (a: Appearance | null | undefined, asked?: string | null) => roleAmong(roleGender(asked) ? asked : null, a?.role, asked);

export function roleFor(a: Appearance, ask: Ask = {}): string {
  const k = knownOf(ask.name, a, ask.stranger), name = ask.name || seeded(a)?.name;
  const own = roleAmong(ask.role, a.role, k?.role, k ? null : labelRole(name ?? undefined), roleGender(a.occupation) ? a.occupation : null) ?? a.occupation ?? 'student';
  return k || !ask.place ? own : roleAt(own, ...ask.place);
}

export function givenFor(a: Appearance, ask: Ask = {}): Gender | null {
  const k = knownOf(ask.name, a, ask.stranger), name = ask.name || seeded(a)?.name;
  if (k) return k.gender;
  const given = ask.gender ?? genderOf(a) ?? (name && !ask.stranger ? saved.get(name) : undefined);
  return given && (!name || nameFits(name, given)) ? given : null;
}

export function castAs(a: Appearance, ask: Ask = {}, chars?: CharactersService): Cast {
  const name = ask.name || seeded(a)?.name, role = roleFor(a, ask), fits = givenFor(a, ask);
  return personLook({ ...a, gender: fits ?? undefined }, { gender: fits, role, name, seed: ask.seed ?? a.seed ?? name }, chars);
}

export function actorOf(a: Appearance, role?: string | null) {
  const part = roleOn(a, role), gender = (part && roleGender(part)) || genderOf(a);
  return { appearance: a, ...(gender ? { gender } : {}), ...(part ? { role: part } : {}) };
}

export function whoIs(a: Appearance | null | undefined, ask: Ask = {}, chars?: CharactersService): Known {
  const { gender, role } = castAs(a ?? {}, ask, chars);
  return { gender, role };
}

export function stamp(a: Appearance, ask: Ask = {}, chars?: CharactersService): Cast {
  const c = castAs(a, ask, chars);
  if (!Object.isExtensible(a)) return c;
  if (!c.model) delete a.model;
  if (!c.identity) delete a.identity;
  return Object.assign(a, c);
}

export const isActor = (who: object | null | undefined): boolean =>
  typeof (who as { recast?: unknown } | null | undefined)?.recast === 'function' && typeof (who as { setAppearance?: unknown }).setAppearance !== 'function';

export function recastActor(who: { readonly gender?: Gender; readonly role?: string; recast?(role: string, o?: { name?: string; gender?: Gender }): void } | null | undefined, a: Appearance, name?: string) {
  if (!who?.recast || !isActor(who) || !a.role) return;
  if ((roleGender(a.role) && who.role !== a.role) || (a.gender && who.gender && who.gender !== a.gender)) who.recast(a.role, { gender: a.gender, ...(name ? { name } : {}) });
}

export const shownGender = (who: Gendered & { look?: Appearance | null; body?: Gendered | null; name?: string }) =>
  genderOf(who) ?? genderOf(who.look) ?? genderOf(who.body) ?? whoIs(who.look, { name: who.name }).gender;

export const voiceFor = (a: Appearance, name = ''): GenderVoice => voiceOf(genderOf(a) ?? whoIs(a, { name }).gender, a.seed ?? name);

export const about = (name: string, text: string) => fillPronouns(text, personaFor({ ...whoIs(null, { name, seed: name }), name }).gender);

export type SavedCast = Record<string, Gender>;
export const CAST_KEY = 'cast.gender';
interface Store { set(k: string, v: string): void }

export function restoreCast(raw: unknown): SavedCast {
  let o: unknown = raw;
  if (typeof raw === 'string') try { o = JSON.parse(raw); } catch { o = null; }
  const out: SavedCast = {};
  if (o && typeof o === 'object') for (const [key, v] of Object.entries(o as Record<string, unknown>)) {
    const e = v && typeof v === 'object' ? v as Record<string, unknown> : { gender: v };
    const name = typeof e.name === 'string' && e.name ? e.name : key, k = authored(name);
    const role = k?.role ?? roleAmong(typeof e.role === 'string' ? e.role : null, labelRole(name));
    const seed = typeof e.seed === 'number' || typeof e.seed === 'string' ? e.seed : name;
    let p = restorePerson<SavedPersona>({ gender: k?.gender ?? e.gender, sex: e.sex, female: e.female, name, role, seed, identity: typeof e.identity === 'string' ? e.identity : null });
    if (!k && p.name !== name && !roleGender(p.role)) p = restorePerson<SavedPersona>({ name, role, seed });
    out[name] = p.gender;
  }
  for (const [name, k] of Object.entries(KNOWN)) out[name] = k.gender;
  for (const [name, g] of Object.entries(out)) saved.set(name, g);
  return out;
}

export const saveCast = (): SavedCast => {
  const out: SavedCast = Object.fromEntries(saved);
  for (const [name, k] of Object.entries(KNOWN)) out[name] = k.gender;
  return out;
};

export const keptGender = (name: string) => saved.get(name);

export function keepCast(name: string, gender: Gender) {
  if (name && isGender(gender) && !authored(name) && nameGender(name)) saved.set(name, gender);
}

export function writeCast(store: Store | undefined, more?: SavedCast) {
  store?.set?.(CAST_KEY, JSON.stringify({ ...saveCast(), ...more }));
}

export function settleCast(flags: Record<string, unknown> | undefined, store: Store | undefined) {
  const raw = flags?.[`activities.${CAST_KEY}`];
  saved.clear();
  const text = JSON.stringify(restoreCast(raw));
  if (text !== raw) store?.set?.(CAST_KEY, text);
}
