import { decideGender, fillPronouns, firstName, genderOf, isGender, isTeamVenue, modelGender, nameFits, nameGender, placeGender, readGender, restorePersona, roleGender, savedGender,
  type Appearance, type CharactersService, type Gender, type Persona, type SavedPersona } from '../../characters/api.ts';
import { personLook } from '../persona.ts';
import type { CabbyWho, RideOffer } from './api.ts';
import type { RiderCast, RiderLines } from './parts.ts';

export const RIDER = 'rider', DRIVER = 'driver';

export const suitsName = (name: string, gender: Gender) => { const g = nameGender(name); return g === gender || g === 'unisex'; };

export const whoGender = (who: CabbyWho & { name?: string; seed?: number }): Gender =>
  restorePersona({ gender: who.gender, role: who.role, name: who.name || 'Rider', seed: who.seed }).gender;


const TEAM_ROLES = new Set(['softball', 'baseball', 'football', 'field_hockey', 'womens_team', 'mens_team', 'illini_volleyball', 'illini_soccer', 'illini_wrestling', 'illini_hockey']);
const SPORT = /softball|football|baseball|basketball|volleyball|soccer|tennis|hockey|golf|track|swim|gymnast|wrestl|lacrosse|rugby|team/i;
const GREEK = /\b(soror|frat|acacia|farm ?house|triangle)|^(alpha|beta|gamma|delta|epsilon|zeta|eta|theta|iota|kappa|lambda|mu|nu|xi|omicron|pi|rho|sigma|tau|upsilon|phi|chi|psi|omega)\b/i;

export const isTeam = (role: string | undefined) => !!role && (TEAM_ROLES.has(role) || (!!roleGender(role) && (SPORT.test(role) || isTeamVenue(role))));

export function roleAt(name: string | undefined, kind?: string): string {
  const n = (name ?? '').replace(/^University of Illinois /i, '').trim();
  if (!n) return '';
  const g = placeGender(n, kind);
  if (!g) return '';
  if (isTeam(n)) return roleGender(n) === g ? n : g === 'female' ? 'womens_team' : 'mens_team';
  if (GREEK.test(n) || /sorority|fraternity/.test(kind ?? '')) return g === 'female' ? 'sorority_member' : 'fraternity_member';
  return roleGender(n) === g ? n : '';
}

export const sharedRole = (role: string | undefined) => !!role && !!roleGender(role) && !/^(bride|groom|mother|father|sister|brother|daughter|son)$/.test(role);


const MANY: Record<string, string> = { She: 'They', she: 'they', him: 'them', his: 'their', hers: 'theirs', himself: 'themselves' };

export function aboutRider(text: string, who: CabbyWho & { name?: string; seed?: number; party?: number }): string {
  if (!text.includes('{')) return text;
  const t = (who.party ?? 1) > 1 ? text.replace(/\{(She|she|him|his|hers|himself)\}/g, (_m, k: string) => MANY[k]) : text;
  return fillPronouns(t, whoGender(who));
}

const each = <T>(v: T, f: (s: string) => string): T => (typeof v === 'string' ? f(v) : Array.isArray(v) ? v.map((x) => each(x, f))
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, each(x, f)])) : v) as T;


const keptGender = (a: Appearance | undefined) => genderOf(a) ?? savedGender(a?.identity);

export function partyLook(cast: Pick<RiderCast, 'rider' | 'looks'>, k: number): Appearance {
  const r = cast.rider, looks = cast.looks ?? [], seed = r?.seed ?? 1;
  const l: Appearance = looks[k] ?? { outfit: looks[0]?.outfit ?? 'casual', seed: seed + 101 * (k + 1) };
  const role = r?.role || RIDER;
  if (k === 0 || sharedRole(role)) return { ...l, gender: whoGender(r ?? {}), role };
  const own = l.role && l.role !== role ? l.role : roleGender(role) ? RIDER : role;
  return { ...l, gender: decideGender({ gender: genderOf(l), role: own, model: keptGender(l), seed: l.seed ?? seed + k }), role: own };
}

export function keepCast(cast: RiderCast, booked?: CabbyWho & { name?: string }): RiderCast {
  if (!cast?.rider) return cast;
  const r = cast.rider, role = booked?.role || r.role || RIDER, name = booked?.name || r.name || null, named = nameGender(name);
  const given = readGender(booked?.gender) ?? (booked && isGender(named) ? named : readGender(r.gender));
  const who = restorePersona({ gender: given ?? undefined, role, name, seed: r.seed }, keptGender(cast.looks?.[0]));
  const rider = { ...r, name: name ? who.name : r.name, gender: who.gender, role, voice: who.voice, pronouns: who.pronouns };
  if (r.tag) rider.tag = fillPronouns(r.tag, who.gender);
  if (r.hint !== undefined) rider.hint = aboutRider(r.hint, rider);
  if (r.note) rider.note = fillPronouns(r.note, who.gender);
  const out = { ...cast, rider };
  const n = Math.max(cast.looks?.length ?? 0, Number.isFinite(r.party) ? Math.max(1, Math.min(8, Math.round(r.party))) : 1);
  const looks = Array.from({ length: n }, (_, k) => partyLook(out, k));
  const lines: RiderLines = cast.lines && each(cast.lines, (s) => (s.includes('{') ? fillPronouns(s, who.gender) : s));
  return { ...out, lines, looks, voice: who.voice, pronouns: who.pronouns };
}

export function keepOffer(o: RideOffer, cast: RiderCast): RiderCast {
  const kept = keepCast(cast, o.rider);
  if (kept?.rider) o.rider = { ...o.rider, name: kept.rider.name, gender: kept.rider.gender, role: kept.rider.role, voice: kept.rider.voice, pronouns: kept.rider.pronouns };
  return kept;
}


export const nameKind = (name: string): Gender | 'unisex' | null => nameGender(name);
export const fitsName = (name: string, gender: Gender) => nameFits(name, gender);
export const pickName = (gender: Gender, seed: string | number, from: readonly string[]): string => firstName(gender, seed, from);
export const restoreWho = (s: SavedPersona, model?: Gender | null): Persona => restorePersona(s, model);

export function lookGender(a: Appearance | null | undefined, C?: CharactersService | null): Gender | null {
  if (!a) return null;
  const own = keptGender(a);
  if (own) return own;
  return (a.model ? modelGender(C?.models?.().find((m) => m.id === a.model) ?? { id: a.model }) : null) ?? C?.genderOf?.(a) ?? null;
}

export function lookFor(a: Appearance, gender: Gender, role: string, C?: CharactersService | null): Appearance {
  const out: Appearance = personLook(a, { gender, role }, C ?? undefined), was = lookGender(a, C);
  if (out === a || !was || was === out.gender || !out.identity) return out;
  const { identity: _i, ...rest } = out;
  return rest;
}

export function settled(a: Appearance, gender: Gender, role: string, C?: CharactersService | null): Appearance {
  const ask = lookFor(a, gender, role, C);
  let got: Appearance | undefined;
  try { got = C?.resolve?.(ask, { unpacked: true }); } catch { got = undefined; }
  return got ? { ...got, gender: ask.gender, role: ask.role } : ask;
}

export const sayAs = (text: string, gender: Gender) => text.replace(/\{(?!(?:to|from)[|}])[^{}]*\}/g, (k) => fillPronouns(k, gender));
export const spokenLines = (l: RiderLines, gender: Gender): RiderLines => each(l, (s) => (s.includes('{') ? sayAs(s, gender) : s));
