import { authoredGender, fillPronouns, genderHash, genderOf, isGender, modelGender, placeGender, roleGender, savedGender, type Appearance, type Character, type CharactersService, type Gender, type ModelInfo, type Recurring } from '../../characters/api.ts';
import type { PedestriansService } from '../../pedestrians/api.ts';
import { lasting } from '../missions/regulars.ts';
import { personLook, personaFor, recurring, restorePerson, roleAmong, titleGender, type Stamped } from '../persona.ts';

export type Casters = Partial<Pick<CharactersService, 'castFor' | 'models' | 'resolve' | 'genderOf' | 'setDriver' | 'driver'>>;
export type GenderedRegular = Recurring & { gender: Gender; role: string };

export interface Part {
  role: string;
  name?: string;
  gender?: Gender;
  id?: string;
  had?: Gender | null;
}

const LIKES: Readonly<Record<string, Gender>> = { dress: 'female', skirt: 'female', leggings: 'female', ponytail: 'female', beard: 'male', football: 'male', mustache: 'male' };

const full = (C?: Casters) => C as CharactersService | undefined;
const modelsOf = (C: Casters | undefined): ModelInfo[] => { try { return C?.models?.() ?? []; } catch { return []; } };
const askedGender = (C: Casters | undefined, look: Appearance): Gender | null => { try { return C?.genderOf?.(look) ?? null; } catch { return null; } };

export const namedGender = (name?: string | null): Gender | null => titleGender(name);

export function partGender(part: Part, seed?: string | number): Gender {
  return personaFor({ role: part.role, gender: namedGender(part.name) ?? part.gender ?? part.had, name: part.name, seed: part.id ?? seed ?? part.name }).gender;
}

export const partName = (name: string, gender: Gender, seed: string | number = name) => personaFor({ gender, name, seed }).name;

export function standRole(name: string, sign?: string): string {
  for (const club of [name, sign]) {
    if (!club) continue;
    if (roleGender(`${club} stand`)) return `${club} stand`;
    if (roleGender(club)) return club;
  }
  return `${name} stand`;
}

export function houseRole(place: string | undefined): string | null {
  const g = placeGender(place);
  if (!g) return null;
  return place && roleGender(place) === g ? place : fillPronouns('{sorority|fraternity}', g);
}

export function lookGender(look: Appearance | null | undefined, C?: Casters): Gender | null {
  if (!look) return null;
  const model = look.model ? modelGender(modelsOf(C).find((q) => q.id === look.model) ?? { id: look.model }) : null;
  return genderOf(look) ?? savedGender(look.identity) ?? model ?? (look.identity ? askedGender(C, look) : null);
}

export function bodyGender(c: Pick<Character, 'gender' | 'appearance'> | null | undefined, C?: Casters, noted?: Appearance): Gender | null {
  if (c && isGender(c.gender)) return c.gender;
  return lookGender(c?.appearance, C) ?? lookGender(noted, C) ?? (c?.appearance ? askedGender(C, c.appearance) : null);
}

export function genderLook(look: Appearance, part: Part, C?: Casters): Stamped {
  const role = roleAmong(part.role, look.role) ?? 'extra';
  const gender = partGender({ ...part, role, gender: part.gender ?? genderOf(look) ?? undefined, had: part.had ?? lookGender(look, C) }, look.seed);
  const out = personLook(look, { role, gender, name: part.name, seed: part.id ?? look.seed }, full(C));
  const was = savedGender(look.identity) ?? genderOf(look) ?? (look.identity ? askedGender(C, look) : null);
  const lost = !!out.identity && !!was && was !== gender, seedless = out.seed === undefined && !out.identity;
  if (!lost && !seedless) return out;
  const fixed = { ...out };
  if (lost) delete fixed.identity;
  if (fixed.seed === undefined && !fixed.identity) fixed.seed = genderHash(part.id ?? part.name ?? role) % 100000;
  return fixed;
}

export function keepLook(look: Appearance, role: string, C?: Casters, name?: string): Stamped {
  const r = roleAmong(role, look.role) ?? role;
  const saved = restorePerson({ gender: namedGender(name) ?? genderOf(look) ?? undefined, role: r, name, seed: look.seed, identity: look.identity }, look, full(C));
  return genderLook(look, { role: r, name, gender: saved.gender }, C);
}

export function regular(who: Recurring, role: string): GenderedRegular {
  const r = roleAmong(role, who.role) ?? role, id = who.id ?? who.name;
  const out = recurring({ ...who, role: r, gender: partGender({ role: r, name: who.name, gender: genderOf(who) ?? undefined, id }) }, id);
  if (who.likes) out.likes = who.likes.filter((l) => (LIKES[l] ?? out.gender) === out.gender);
  return out;
}

export function lastingLook(C: Casters | undefined, who: GenderedRegular, plain: Appearance, troupe?: readonly Recurring[]): Stamped {
  let look: Appearance;
  try { look = lasting(full(C), who, plain, troupe); } catch { look = lasting(undefined, who, plain, troupe); }
  return genderLook(look, { role: who.role, name: who.name, gender: who.gender, id: who.id ?? who.name }, C);
}

export function settledLook(C: Casters | undefined, look: Appearance, part: Part): Stamped {
  const asked = genderLook(look, part, C);
  let got: Appearance | undefined;
  try { got = C?.resolve?.(asked); } catch { got = undefined; }
  return got ? genderLook(got, { ...part, role: asked.role, gender: asked.gender }, C) : asked;
}

export const modelSuits = (m: ModelInfo, gender: Gender) => (authoredGender(m) ?? gender) === gender;

export const actorOf = (look: Stamped) => ({ appearance: look, gender: look.gender, role: look.role });

const issued = new Map<string, Stamped>(), handed = new WeakSet<object>();
const issueKey = (look: Appearance) => `${look.seed}|${look.role}`;
export function issue(look: Stamped): Stamped {
  if (look.seed === undefined) return look;
  if (issued.size > 200) issued.delete(issued.keys().next().value!);
  issued.set(issueKey(look), look);
  return look;
}

export function handRoles(P: Pick<PedestriansService, 'spawnActor'> | undefined) {
  const spawn = P?.spawnActor;
  if (!P || !spawn || handed.has(P)) return;
  handed.add(P);
  try {
    P.spawnActor = (at, yaw, o) => {
      const look = o?.appearance, mine = look && issued.get(issueKey(look));
      if (!look || !mine) return spawn.call(P, at, yaw, o);
      const role = roleAmong(mine.role, o.role)!, gender = roleGender(role) ?? look.gender ?? mine.gender;
      return spawn.call(P, at, yaw, { ...o, appearance: { ...look, gender, role }, gender, role });
    };
  } catch {   }
}

export function seatLook(C: Casters | undefined, v: object, look: Stamped) {
  try {
    if (C?.setDriver) C.setDriver(v, look);
    else C?.driver?.(v, look);
  } catch {   }
}

interface Walker { readonly gender?: Gender; readonly role?: string; readonly name?: string; readonly appearance?: Appearance; readonly ped?: object }

export const walkerLook = (a: Walker): Appearance | undefined => a.appearance ?? (a.ped as { look?: Appearance } | undefined)?.look;

export const walkerGender = (a: Walker, C?: Casters): Gender | null => a.gender ?? genderOf(a.ped) ?? lookGender(walkerLook(a), C);

export function keepWalker(a: Walker, role: string, name?: string, C?: Casters): Stamped | undefined {
  const look = walkerLook(a);
  if (!look) return undefined;
  const kept = a.gender ? genderLook(look, { role: a.role || look.role || role, gender: a.gender }, C) : keepLook(look, role, C, name ?? a.name ?? (a.ped as { name?: string } | undefined)?.name);
  if (a.ped && (look.gender !== kept.gender || look.role !== kept.role)) (a.ped as { look?: Appearance }).look = kept;
  return kept;
}

export function keepBody(c: Pick<Character, 'gender' | 'appearance' | 'setAppearance'>, role: string, C?: Casters): Stamped | undefined {
  const was = c.appearance;
  if (!was) return undefined;
  const look = genderLook(was, { role: was.role || role, gender: bodyGender(c, C) ?? undefined }, C);
  if (was.gender !== look.gender || was.role !== look.role || was.identity !== look.identity || was.model !== look.model) c.setAppearance?.(look);
  return look;
}
