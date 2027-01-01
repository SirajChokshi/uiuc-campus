import { decideGender, genderHash, genderMismatches, genderOf, isGender, nameGender, roleGender, savedGender,
  type Appearance, type CharactersService, type Gender, type Recurring } from '../../characters/api.ts';
import { lasting } from '../missions/regulars.ts';
import { knownOf } from '../play-story/people.ts';
import { personLook, personaFor, recurring, restorePerson, roleAmong, roleAt, titleGender, type Stamped, type Who } from '../persona.ts';

export interface Cast extends Who {
  places?: readonly (string | null | undefined)[];
  keepsName?: boolean;
}
interface Old { sex?: unknown; female?: unknown; name?: unknown }
export interface Shown { gender?: Gender | null; role?: string; appearance?: Appearance; look?: Appearance; ped?: { gender?: Gender; role?: string; name?: string } | null }

export function namedGender(name: string | null | undefined): Gender | null {
  if (!name) return null;
  const rest = /^.*?[’']s\s+(.+)$/.exec(name)?.[1];
  return titleGender(rest ?? name);
}

export function castRole(who: Cast, look?: Appearance) {
  const own = roleAmong(who.role, look?.role) ?? look?.occupation ?? (look?.outfit || 'passer-by');
  const at = who.places?.length ? roleAt(own, ...who.places) : own;
  if (who.keepsName && at !== own && namedGender(who.name) && namedGender(who.name) !== roleGender(at)) return own;
  if (roleGender(at) || !who.name || nameGender(who.name) !== null) return at;
  const rest = /^.*?[’']s\s+(.+)$/.exec(who.name)?.[1] ?? who.name;
  return roleGender(rest) && roleGender(`${at} woman`) ? rest : at;
}

export function castGender(who: Cast): Gender {
  const role = castRole(who);
  return decideGender({ gender: namedGender(who.name) ?? who.gender ?? who.sex, role, name: who.name, seed: who.seed ?? who.name ?? 0 });
}

export function castLook(look: Appearance | undefined, who: Cast = {}, C?: CharactersService): Stamped {
  const a: Appearance = look ?? {}, old = a as Appearance & Old;
  const name = who.name ?? (typeof old.name === 'string' ? old.name : undefined);
  const role = castRole({ ...who, role: roleGender(who.role) ? who.role : roleAmong(a.role, who.role), name }, a);
  if (a.outfit === 'player') return personLook(a, { gender: genderOf(a) ?? (a.identity ? C?.genderOf?.(a) : null), role: 'player' }, C);
  const given = genderOf(who) ?? genderOf(a);
  const legacy = !isGender(a.gender) && (old.sex !== undefined || old.female !== undefined || a.identity !== undefined);
  const back = legacy ? restorePerson({ gender: given, sex: old.sex, female: old.female, name, role, seed: who.seed ?? a.seed }, a, C).gender : given;
  const known = a.identity && C?.genderOf && !savedGender(a.identity) ? C.genderOf(a) : null;
  const gender = namedGender(name) ?? back ?? known ?? (name ? knownOf(name, a)?.gender : null);
  const seed = who.seed ?? a.seed ?? (name || undefined) ?? 0;
  const out = personLook(role === a.role ? a : { ...a, role }, { gender, role, name, seed }, C);
  if (old.sex === undefined && old.female === undefined) return out;
  const { sex: _s, female: _f, ...clean } = out as Stamped & Old;
  return clean;
}

export function stampLook(look: Appearance, who: Cast = {}, C?: CharactersService): Stamped {
  const out = castLook(look, who, C);
  if (out === look || Object.isFrozen(look)) return out;
  for (const k of ['identity', 'model', 'sex', 'female'] as const) if (!(k in out)) delete (look as Appearance & Old)[k];
  return Object.assign(look, out);
}

export const castName = (name: string, look: Stamped) => personaFor({ gender: look.gender, role: look.role, name, seed: look.seed ?? name }).name;

export function shownLook(b: Shown | null | undefined, look: Appearance | undefined, who: Cast = {}, C?: CharactersService): Stamped {
  const a = b?.appearance ?? b?.look ?? look ?? {};
  const gender = genderOf(b) ?? genderOf(b?.ped) ?? genderOf(a) ?? genderOf(look);
  const role = b?.role ?? b?.ped?.role ?? a.role ?? look?.role ?? who.role;
  const had = role && role !== a.role ? { ...a, role } : a;
  if (gender) return personLook(had, { gender, role: roleAmong(role, who.role), seed: who.seed ?? a.seed }, C);
  return castLook(had, { ...who, role: roleAmong(role, who.role) }, C);
}

export const suitsName = (b: Shown, name: string | undefined) => {
  const g = namedGender(name), had = genderOf(b) ?? genderOf(b.ped);
  return !g || !had || g === had;
};

export const fitsLook = (b: Shown, look: Stamped) => (genderOf(b) ?? genderOf(b.ped) ?? look.gender) === look.gender;

export const fitsRole = (b: Shown, look: Stamped) => fitsLook(b, look) && (!roleGender(look.role) || (b.role ?? b.ped?.role ?? b.appearance?.role ?? look.role) === look.role);

export function lastingLook(C: CharactersService | undefined, who: Recurring, plain: Appearance, troupe?: readonly Recurring[], places?: Cast['places']): Stamped {
  const role = castRole({ role: roleAmong(who.role, plain.role) ?? who.jobs?.[0] ?? plain.occupation ?? plain.outfit, name: who.name, places });
  const gender = decideGender({ gender: namedGender(who.name) ?? who.gender ?? who.sex, role, name: who.name, seed: who.id ?? who.name });
  const r = recurring({ ...who, gender, role });
  const base = castLook(plain, { gender: r.gender, role: r.role, name: r.name, seed: r.id ?? r.name }, C);
  let look: Appearance;
  try { look = lasting(C, r, base, troupe?.map((t) => (t === who ? r : t))); } catch { look = base; }
  return castLook(look, { gender: r.gender, role: r.role, name: r.name, seed: r.id ?? r.name }, C);
}

export const seedOf = (key: string) => genderHash(key) % 1e6;

export function casting(C: CharactersService | undefined, of: (r: Recurring, i: number) => Cast = () => ({}), seated: Cast = { role: 'driver' }): CharactersService {
  const one = (r: Recurring, i: number) => {
    const w = of(r, i), role = castRole({ role: roleAmong(w.role, r.role) ?? r.jobs?.[0] ?? r.outfit, name: r.name, places: w.places });
    const gender = decideGender({ gender: namedGender(r.name) ?? w.gender ?? r.gender ?? r.sex, role, name: r.name, seed: r.id ?? r.name });
    return recurring({ ...r, gender, role });
  };
  const out: CharactersService = Object.create(C ?? {});
  Object.defineProperties(out, {
    castFor: { value: (r: Recurring, troupe: readonly Recurring[] = [r]) => {
      const all = troupe.map(one), i = troupe.indexOf(r), who = all[i] ?? one(r, 0);
      return lastingLook(C, who, { seed: seedOf(r.id ?? r.name), outfit: r.outfit ?? 'student', occupation: r.jobs?.[0], shirt: r.shirt, backpack: r.backpack }, all);
    } },
    setDriver: { value: (v: object, look: Appearance) => C?.setDriver?.(v, stampLook(look, seated, C)) },
  });
  return out;
}

export function seatDriver(C: CharactersService | undefined, v: object, look: Appearance, who: Cast = { role: 'driver' }): Stamped {
  const out = stampLook(look, who, C);
  C?.setDriver?.(v, out);
  return out;
}

export function driverOf(C: CharactersService | undefined, v: object, usual: Appearance, who: Cast = { role: 'driver' }): Stamped {
  const { gender: _g, ...open } = usual, asked = castLook(usual, who, C);
  const had = C?.driver?.(v, roleGender(open.role) ? { ...open, role: undefined } : open) ?? asked;
  if (had.outfit === 'player') return seatDriver(C, v, { ...asked }, who);
  return seatDriver(C, v, had, { ...who, role: had.role ?? who.role });
}

export const settledLook = (look: Appearance | undefined, name?: string) =>
  !!look && isGender(look.gender) && !!look.role && !genderMismatches({ gender: look.gender, role: look.role, name }).length;
