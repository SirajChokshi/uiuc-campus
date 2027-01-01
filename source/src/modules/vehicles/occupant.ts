import type { V3 } from '../../core/physics.ts';
import { decideGender, genderOf, isGender, modelGender, nameGender, personaOf, pickModel, roleGender, savedGender, voiceOf, type Appearance, type Character, type CharactersService, type Gender, type GenderVoice, type ModelInfo, type Persona } from '../characters/api.ts';
import { labelRole } from '../pedestrians/actors/persona.ts';
import { bodyOf } from '../pedestrians/drive-firecrew/kept.ts';
import type { VehicleKind } from './api.ts';

export type Person = Appearance & { gender: Gender; role: string };
type Cast = Partial<Pick<CharactersService, 'create' | 'resolve' | 'driver' | 'setDriver' | 'models' | 'genderOf' | 'crowd'>> | undefined;
type Ride = { id: number; kind: VehicleKind; spec?: { two?: boolean; mass?: number }; rider?: Character | null; riderMine?: boolean };
type Body = Pick<Character, 'appearance' | 'gender' | 'drawnGenders'>;
type Walker = { name?: string; role?: string; ped?: object; gender?: Gender; sex?: Gender; persona?: Persona; appearance?: Appearance; look?: Appearance; body?: { look?: Appearance }; recast?(role: string): void };

const bodies = new WeakMap<object, Person>();
const drivers = new WeakMap<object, Person>();
const given = new WeakSet<object>();
const riders = new WeakMap<object, Person[]>();
const walkers = new WeakMap<object, Person>();
const partners = new WeakMap<object, { of: Appearance; who: Person }>();

const mix = (n: number) => { let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const isTwo = (v: Ride) => v.spec?.two ?? (v.kind === 'bike' || v.kind === 'scooter');
const isHero = (a: Appearance | undefined) => a?.outfit === 'player' || a?.identity === 'player';
const job = (s: string | undefined) => (s ?? '').toLowerCase().trim().replace(/[\s-]+/g, '_');

export function driverRole(v: Ride): string {
  const kind = v.kind;
  switch (kind) {
    case 'police': return 'police_officer';
    case 'firetruck': return 'firefighter';
    case 'ambulance': return 'paramedic';
    case 'bus': return 'bus_driver';
    case 'truck': return 'truck_driver';
    case 'bike': return 'cyclist';
    case 'scooter': return 'scooter_rider';
    case 'sedan': case 'hatchback': case 'suv': case 'pickup': case 'van': case 'sports': case 'taxi': return 'driver';
    default: {
      const never: never = kind;
      void never;
      return isTwo(v) ? 'cyclist' : 'driver';
    }
  }
}

export function occupantOf(v: Ride): Person {
  const seed = v.id * 7919, role = driverRole(v), two = isTwo(v);
  const mass = v.spec?.mass ?? (role === 'firefighter' || role === 'paramedic' || role === 'bus_driver' || role === 'truck_driver' ? 5000 : 0);
  return { seed, outfit: v.kind === 'police' ? 'police' : two ? 'student' : mass > 2500 ? 'staff' : 'casual', backpack: two, gender: decideGender({ role, seed }), role };
}

export function resolvedGender(C: Cast, a: Appearance | undefined): Gender | null {
  if (!a) return null;
  const given = genderOf(a);
  if (given) return given;
  if (a.identity && C?.genderOf) return C.genderOf(a);
  const saved = savedGender(a.identity);
  if (saved) return saved;
  if (a.model) {
    const m = C?.models?.().find((o) => o.id === a.model), g = modelGender(m ?? { id: a.model });
    if (g) return g;
  }
  return C?.genderOf?.(a) ?? null;
}

export function bodyGender(c: Body | null | undefined): Gender | null {
  if (!c) return null;
  return genderOf(c.appearance) ?? genderOf(c.gender) ?? genderOf(c.drawnGenders?.()?.now);
}

function stamp(a: Appearance, gender: Gender, role: string): Person {
  if (a.gender === gender && a.role === role) return a as Person;
  if (Object.isExtensible(a)) return Object.assign(a, { gender, role });
  return { ...a, gender, role };
}

export function fittingModel(C: Cast, a: Person): Person {
  if (!a.model || isHero(a) || !C?.models) return a;
  const models = C.models(), now = models.find((m) => m.id === a.model);
  const g = now && modelGender(now);
  if (g === a.gender) return a;
  if (!g && a.identity && C.genderOf) return a;
  const want = job(a.occupation), does = (m: ModelInfo) => job(m.occupation) === want || !!m.uniforms?.some((u) => job(u) === want);
  const pool = models.filter((m) => m.outfit !== 'player' && (want ? does(m) : !m.onCall && m.outfit === (a.outfit ?? 'casual')));
  const next = pickModel(pool, a.gender, a.seed ?? 0, (m) => m.outfit === a.outfit);
  const { model: _, identity: __, ...rest } = a;
  return next ? { ...rest, model: next.id } : rest;
}

export function personOf(C: Cast, a: Appearance, role: string, kept?: Appearance, hold = false, name?: string): Person {
  const as = a.role || kept?.role || role;
  const held = hold ? kept?.gender : undefined;
  const read = resolvedGender(C, a);
  const gender = decideGender({ role: as, gender: held ?? read ?? kept?.gender, name, seed: a.seed ?? kept?.seed ?? 0 });
  const fit = fittingModel(C, { ...a, gender, role: as });
  if (fit.model !== a.model) return fit;
  if (a.identity && isGender(a.gender) && a.gender !== gender) return { ...fit, identity: undefined };
  return stamp(a, gender, as);
}

export function settle(C: Cast, ask: Appearance, role: string, unpacked = false): Person {
  const asked = personOf(C, { ...ask }, role);
  return personOf(C, C?.resolve?.(asked, unpacked && !asked.identity ? { unpacked } : undefined) ?? asked, role, asked);
}

export function heroOf(C: Cast, seed: number, hero?: Body | null, backpack?: boolean): Person {
  const ask: Appearance = { outfit: 'player', seed };
  const now = C?.resolve?.(ask) ?? hero?.appearance ?? ask;
  const worn = hero?.appearance ?? now;
  const fallback = !now.model && !worn.model && !now.skin && (!now.outfit || now.outfit === 'player') ? C?.models?.('player')?.[0] : undefined;
  const role = now.role || worn.role || 'player';
  const gender = decideGender({ role, gender: genderOf(now) ?? bodyGender(hero) ?? resolvedGender(C, now) ?? resolvedGender(C, worn),
    model: fallback ? modelGender(fallback) : null, seed: now.seed ?? seed });
  return { ...now, outfit: now.outfit ?? 'player', ...(backpack === undefined ? {} : { backpack }), gender, role };
}

export function bodyFor(C: Pick<CharactersService, 'create'> & NonNullable<Cast>, who: Person): Character {
  const c = C.create(who);
  if (c) bodies.set(c, seenPerson(C, c, who, who.role, true));
  return c;
}

export function noteBody(c: object, who: Person) { bodies.set(c, who); }

export function seenPerson(C: Cast, c: Body | null | undefined, kept: Appearance, role: string, hold = false): Person {
  const known = c ? bodies.get(c) : undefined, a = c?.appearance;
  const was = known ?? kept;
  if (!a) {
    const g = bodyGender(c);
    return personOf(C, g && !hold && g !== was.gender ? { ...was, gender: g } : was, role, was, hold);
  }
  const read = bodyGender(c);
  if (isHero(a)) return personOf(C, read && !isGender(a.gender) ? { ...a, gender: read } : a, was.role || 'player', was);
  const swapped = !!known?.identity && !!a.identity && known.identity !== a.identity;
  const before = swapped ? { ...a, gender: read ?? undefined } : was;
  return personOf(C, read && !isGender(a.gender) ? { ...a, gender: read } : a, role, before, !swapped && (hold || !!known));
}

export function driverOf(C: Cast, v: Ride): Person {
  const role = driverRole(v), had = drivers.get(v), usual = had ?? occupantOf(v);
  const sat = !v.riderMine && v.rider ? v.rider : null;
  const seen = sat && (sat.appearance || bodies.has(sat)) && !isHero(sat.appearance) ? seenPerson(C, sat, usual, role) : null;
  let who: Person;
  if (C?.driver && !given.has(v)) {
    const got = C.driver(v, seen ?? usual);
    if (seen && seen.identity && got.identity !== seen.identity) who = seen;
    else if (seen) who = personOf(C, got, role, seen, true);
    else {
      const same = had && (!had.identity || !got.identity || had.identity === got.identity);
      const ours = got.seed === usual.seed && got.outfit === usual.outfit;
      who = personOf(C, got, role, same || (!had && ours) ? usual : undefined, !!same);
    }
    if (who !== got && (who.model !== got.model || (got.gender && who.gender !== got.gender)) && C.setDriver && !seen) {
      C.setDriver(v, who);
      who = personOf(C, C.driver(v, who), role, who, true);
    }
  } else who = seen ?? had ?? settle(C, usual, role);
  drivers.set(v, who);
  return who;
}

export function knownDriver(C: Cast, v: Ride): Person {
  return drivers.get(v) ?? (C?.driver || (v.rider && !v.riderMine) ? driverOf(C, v) : occupantOf(v));
}

export function seatDriver(C: Cast, v: Ride, look: Appearance): Person {
  const role = driverRole(v), who = personOf(C, look, role, look, true);
  C?.setDriver?.(v, who);
  if (C?.setDriver) given.delete(v); else given.add(v);
  const now = C?.setDriver && C.driver ? personOf(C, C.driver(v, who), role, who, true) : who;
  drivers.set(v, now);
  const sat = !v.riderMine && v.rider;
  if (sat) {
    if (!C?.setDriver || !C.driver) sat.setAppearance?.(now);
    bodies.set(sat, now);
  }
  return now;
}

export function seatedDriver(C: Pick<CharactersService, 'create'> & NonNullable<Cast>, v: Ride): Character {
  const c = bodyFor(C, driverOf(C, v));
  const who = c && bodies.get(c);
  if (who) drivers.set(v, who);
  return c;
}

export function noteDriver(C: Cast, v: Ride) {
  if (v.rider && !v.riderMine && (v.rider.appearance || bodies.has(v.rider))) driverOf(C, v);
}

export function riderOf(v: Pick<Ride, 'id' | 'kind'>, k: number): Person {
  if (v.kind === 'bus') {
    const seed = v.id * 7919 + 101 + k * 37, role = 'bus_rider';
    return { seed, outfit: mix(v.id * 13 + k) < 0.65 ? 'student' : 'casual', backpack: false, gender: decideGender({ role, seed }), role };
  }
  const seed = v.id * 7919 + 211 + k * 53, role = v.kind === 'police' ? 'police_officer' : 'passenger';
  return { seed, outfit: mix(v.id * 7 + k) < 0.5 ? 'student' : 'casual', backpack: false, gender: decideGender({ role, seed }), role };
}

export function passengerOf(C: Cast, v: Pick<Ride, 'id' | 'kind'>, k: number, partner?: Appearance | null): Person {
  if (v.kind === 'police' && partner) {
    const had = partners.get(v);
    if (had?.of === partner && (had.who.identity || !C?.resolve)) return had.who;
    const who = had?.of === partner ? personOf(C, C!.resolve!(had.who), 'police_officer', had.who, true) : settle(C, partner, 'police_officer', true);
    partners.set(v, { of: partner, who });
    return who;
  }
  let list = riders.get(v);
  if (!list) riders.set(v, (list = []));
  const ask = riderOf(v, k);
  const had = list[k];
  if (had && (had.identity || !C?.resolve)) return had;
  return (list[k] = had ? personOf(C, C!.resolve!(had), ask.role, had, true) : settle(C, ask, ask.role, true));
}

export function seatedPassenger(C: Pick<CharactersService, 'create'> & NonNullable<Cast>, v: Pick<Ride, 'id' | 'kind'>, k: number, partner?: Appearance | null): Character {
  const c = bodyFor(C, passengerOf(C, v, k, partner)), who = c && bodies.get(c);
  if (who && !(v.kind === 'police' && partner)) riders.get(v)![k] = who;
  return c;
}

export function leavingPassenger(C: Cast, v: Pick<Ride, 'id' | 'kind'>, k: number, c: Body, partner?: Appearance | null): Person {
  const kept = bodies.get(c) ?? passengerOf(C, v, k, partner);
  return seenPerson(C, c, kept, kept.role, true);
}

export function noteWalker(C: Cast, actor: object | null | undefined, who: Person): Person {
  if (!actor) return who;
  const read = walkerOf(C, actor as Walker, who.role, who, true)!;
  const now = !read.identity && who.identity && read.gender === who.gender && (read.seed ?? who.seed) === who.seed ? who : read;
  walkers.set(actor, now);
  return now;
}

export function walkerOf(C: Cast, actor: Walker, role: string, kept?: Appearance, hold = false): Person | null {
  const ped = actor.ped as Walker | undefined, body = bodyOf(actor), shown = actor.appearance ?? body?.appearance ?? actor.look ?? actor.body?.look ?? ped?.look;
  const had = walkers.get(actor), recast = !!actor.recast && !!had && !!shown && (had.gender !== (genderOf(shown) ?? had.gender) || (!!shown.role && had.role !== shown.role));
  if (recast) walkers.delete(actor);
  const known = recast ? undefined : had, was = recast ? undefined : known ?? kept;
  const a = shown && !shown.identity && known?.identity && (genderOf(shown) ?? known.gender) === known.gender && (shown.seed ?? known.seed) === known.seed ? known : shown;
  if (recast) hold = false;
  const g = genderOf(a) ?? genderOf(actor) ?? genderOf(actor.persona) ?? bodyGender(body) ?? genderOf(ped) ?? genderOf(ped?.persona);
  const name = actor.name || ped?.name, as = actor.role || ped?.role || role;
  if (a) return personOf(C, g && !isGender(a.gender) ? { ...a, gender: g } : a, as, was, hold || !!known, name);
  if (was) return personOf(C, g && !hold && !known && g !== was.gender ? { ...was, gender: g } : was, as, was, hold || !!known, name);
  return g ? personOf(C, { gender: g, role: as }, as, undefined, false, name) : null;
}

export function ownerOf(C: Cast, v: Ride, actor: Walker): Person {
  const role = driverRole(v), known = walkers.get(actor), now = genderOf(actor.appearance) ?? genderOf(actor);
  if (known && now && now !== known.gender) walkers.delete(actor);
  const own = walkerOf(C, actor, role);
  if (own) return noteWalker(C, actor, own.identity || !C?.resolve ? own : personOf(C, C.resolve(own), own.role, own, true));
  const ped = actor.ped as Walker | undefined, name = actor.name || ped?.name, as = actor.role || ped?.role || labelRole(name) || role;
  const named = nameGender(name), said = roleGender(as) ?? (isGender(named) ? named : null);
  const usual = driverOf(C, v);
  const who = said && said !== usual.gender ? settle(C, { ...occupantOf(v), gender: said, role: as }, as) : personOf(C, usual, as, usual, true);
  return noteWalker(C, actor, who);
}

export const onFoot = (who: Person) => ({ appearance: who, gender: who.gender, role: who.role });

export function voiceFor(who: Person): { voice: GenderVoice['register']; gender: Gender; appearance: Person } {
  const gender = decideGender({ role: who.role, gender: who.gender, seed: who.seed ?? 0 });
  return { voice: voiceOf(gender, who.seed ?? 0).register, gender, appearance: who };
}

export const isVocal = (name: string) => /^(grunt|hurt|gasp)(_|$)/.test(name);

export function speakerFor(id: number, position: V3, who: Person) {
  const persona = personaOf({ gender: who.gender, role: who.role, seed: who.seed ?? 0 }), { gender, voice, pronouns } = persona;
  return { id, position, state: 'drive', gender, role: who.role, voice, pronouns, persona, appearance: who, look: who };
}

export function saidBy(who: Person): { gender: Gender; voice: GenderVoice } {
  const { gender, voice } = personaOf({ gender: who.gender, role: who.role, seed: who.seed ?? 0 });
  return { gender, voice };
}
