import {
  decideGender, fillPronouns, genderOf, isGender, nameGender, pronounsOf, readGender, roleGender, savedGender, VOICE_HZ, voiceGender, voiceOf,
  type Appearance, type Character, type CharactersService, type Gender, type Gendered, type GenderVoice, type Persona, type Pronouns,
} from '../../characters/api.ts';
import { driverOf, passengerOf, saidBy } from '../../vehicles/occupant.ts';

interface P3 { x: number; y: number; z: number }
type Cast = Partial<Pick<CharactersService, 'genderOf' | 'resolve' | 'driver' | 'setDriver' | 'models' | 'drawn'>>;
type Body = Pick<Character, 'appearance' | 'gender' | 'drawnGenders'> & { object?: Character['object'] };

export interface Person {
  id?: number | string; seed?: number; identity?: string; model?: string; outfit?: Appearance['outfit']; name?: string; role?: string; gender?: Gender | null; sex?: Gender | null; female?: boolean | null;
  appearance?: Appearance | null; look?: unknown; position?: P3; state?: string;
  character?: Body | (() => Body | null) | null; ch?: unknown;
  view?: unknown; body?: unknown; ped?: unknown; actor?: unknown; fighter?: unknown; shadow?: unknown; voice?: unknown; persona?: Persona;
}
export interface World { characters?: Cast; player?: unknown; pedestrians?: unknown; police?: unknown; homes?: unknown; vehicles?: unknown }

const obj = <T = Person>(v: unknown): T | null => (v && typeof v === 'object' ? v as T : null);
const given = (v: unknown) => (isGender(v) ? v : null);
const flat = (a: P3, b: P3) => Math.hypot(a.x - b.x, a.z - b.z);
const cast = (s: World | undefined) => obj<Cast>(s?.characters);

export function lookGender(a: Appearance | null | undefined, c?: Cast | null): Gender | null {
  if (!a) return null;
  const asked = c?.genderOf?.(a);
  if (isGender(asked)) return asked;
  return roleGender(a.role) ?? given(a.gender) ?? given(a.identity ? null : c?.resolve?.(a)?.gender) ?? savedGender(a.identity) ?? genderOf(a as Appearance & Gendered);
}

export function bodyGender(b: Body | null | undefined, c?: Cast | null): Gender | null {
  if (!b) return null;
  return isGender(b.appearance?.gender) ? lookGender(b.appearance, c) : given(b.gender) ?? given(b.drawnGenders?.()?.now) ?? lookGender(b.appearance, c);
}

const read = (o: object, k: string): unknown => {
  const v = (o as Record<string, unknown>)[k];
  if (typeof v !== 'function') return v;
  try { return v.call(o); } catch { return null; }
};
const bodyOf = (v: unknown): Body | null => {
  const b = obj<Body>(v);
  return b && (b.appearance || b.gender || b.drawnGenders) ? b : null;
};

const isLook = (p: Person) => p.identity !== undefined || p.model !== undefined || p.outfit !== undefined || (p.seed !== undefined && p.id === undefined);

function sentLook(p: Person, c: Cast | null | undefined): Gender | null {
  const look = lookOf(p);
  if (look && isGender(look.gender)) return lookGender(look, c);
  return isGender(p.gender) && isLook(p) ? lookGender(p as Appearance, c) : null;
}

function lookOf(p: Person): Appearance | null {
  const look = obj<Appearance & Partial<P3>>(p.look);
  return look && (isGender(look.gender) || !Number.isFinite(look.x)) ? look : null;
}

function drawnGender(p: Person, c: Cast | null | undefined, depth: number): Gender | null {
  if (depth > 3) return null;
  const lent = read(p, 'body'), body = bodyOf(read(p, 'character')) ?? bodyOf(p.ch) ?? bodyOf(obj<{ full?: unknown }>(p.view)?.full) ?? bodyOf(lent);
  const drawn = bodyGender(body, c) ?? (isGender(p.appearance?.gender) ? lookGender(p.appearance, c) : null) ?? sentLook(p, c);
  if (drawn) return drawn;
  for (const k of [lent, p.actor, p.fighter, p.ped, p.shadow]) {
    const o = obj(k), g = o && drawnGender(o, c, depth + 1);
    if (g) return g;
  }
  return null;
}

export function sentGender(v: unknown): Gender | null {
  if (typeof v === 'string' || typeof v === 'number') return voiceGender(v);
  const o = obj<GenderVoice>(v);
  return o ? readGender(o.gender) ?? readGender(o.register) ?? (Number.isFinite(o.hz) ? voiceGender(o.hz) : null) : null;
}

export function fittingVoice(v: unknown, g: Gender): GenderVoice | null {
  const o = obj<GenderVoice>(v);
  if (!o || sentGender(o) !== g || (o.register !== undefined && voiceGender(o.register) !== g)) return null;
  const [lo, hi] = VOICE_HZ[g], register = voiceOf(g, 0).register;
  const variant = Number.isFinite(o.variant) ? Math.min(1, Math.max(0, o.variant)) : Number.isFinite(o.hz) && voiceGender(o.hz) === g ? (o.hz - lo) / (hi - lo) : null;
  if (variant === null) return null;
  return { gender: g, register, hz: Number.isFinite(o.hz) && voiceGender(o.hz) === g ? o.hz : lo + (hi - lo) * variant, variant };
}

export function lineGender(e: unknown): Gender | null {
  const o = obj(e);
  return o ? readGender(o.gender) ?? sentGender(o.voice) : null;
}

function toldGender(p: Person, depth: number): Gender | null {
  if (depth > 3) return null;
  const said = roleGender(p.role) ?? genderOf({ gender: p.gender, sex: p.sex, female: p.female }) ?? given(p.persona?.gender);
  if (said) return said;
  const sent = sentGender(p.voice) ?? sentGender(p.persona?.voice);
  if (sent) return sent;
  for (const k of [read(p, 'body'), p.actor, p.fighter, p.ped, p.shadow]) {
    const o = obj(k), g = o && toldGender(o, depth + 1);
    if (g) return g;
  }
  return null;
}

function unsettled(p: Person, c: Cast | null | undefined, depth: number): Gender | null {
  if (depth > 3) return null;
  const a = p.appearance ?? lookOf(p) ?? (isLook(p) ? p as Appearance : null);
  const g = (a && (roleGender(a.role) ?? namedGender(p.name) ?? lookGender(a, c))) ?? namedGender(p.name);
  if (g) return g;
  for (const k of [read(p, 'body'), p.actor, p.fighter, p.ped, p.shadow]) {
    const o = obj(k), h = o && unsettled(o, c, depth + 1);
    if (h) return h;
  }
  return null;
}

const namedGender = (name: string | undefined) => {
  const g = nameGender(name);
  return isGender(g) ? g : g === null ? roleGender(name) : null;
};

export function statedGender(who: unknown, c?: Cast | null): Gender | null {
  const p = obj(who);
  return p ? drawnGender(p, c, 0) ?? toldGender(p, 0) : null;
}

export function knownGender(who: unknown, c?: Cast | null): Gender | null {
  const p = obj(who);
  return p ? statedGender(p, c) ?? unsettled(p, c, 0) : null;
}

export function knownVoice(who: unknown, g: Gender, depth = 0): GenderVoice | null {
  const p = obj(who);
  if (!p || depth > 3) return null;
  for (const v of [p.voice, p.persona?.voice]) { const w = fittingVoice(v, g); if (w) return w; }
  for (const k of [p.ped, p.actor, p.fighter, p.shadow, read(p, 'body')]) {
    const w = knownVoice(k, g, depth + 1);
    if (w) return w;
  }
  return null;
}

export function personGender(who: unknown, c?: Cast | null, seed?: string | number): Gender {
  const g = knownGender(who, c);
  if (g) return g;
  const p = obj(who), a = p?.appearance ?? (p && lookOf(p));
  return decideGender({ role: p?.role ?? a?.role, name: p?.name, seed: a?.seed ?? p?.id ?? seed ?? 0 });
}

export function playerGender(s: World | undefined): Gender {
  const c = cast(s), b = obj<Body>(obj(s?.player)?.character);
  const worn = b?.appearance ?? obj<{ appearance?: Appearance | null }>(s?.homes)?.appearance ?? { outfit: 'player' as const };
  return bodyGender(b, c) ?? lookGender(worn, c) ?? decideGender({ role: worn.role, seed: worn.seed ?? 0 });
}

export const playerPronouns = (s: World | undefined): Pronouns => pronounsOf(playerGender(s));
export const playerVoice = (s: World | undefined): GenderVoice => voiceOf(playerGender(s), 'player');
export const aboutPlayer = (s: World | undefined, text: string) => fillPronouns(text, playerGender(s));

const at = (b: Body): P3 | null => {
  const e = b.object?.matrixWorld?.elements;
  return e ? { x: e[12], y: e[13], z: e[14] } : b.object?.position ?? null;
};

export function genderNear(s: World | undefined, p: P3, r = 1.5, id?: number): Gender | null {
  const c = cast(s);
  let best: Gender | null = null, near = r;
  const tryOne = (who: unknown, q: P3 | null | undefined) => {
    if (!q || Math.abs(q.y - p.y) > 3) return;
    const d = flat(p, q);
    if (d > near) return;
    const g = knownGender(who, c);
    if (g) { best = g; near = d; }
  };
  const peds = obj<{ near?(x: number, z: number, r: number): Person[] }>(s?.pedestrians)?.near?.(p.x, p.z, Math.max(r, 2)) ?? [];
  const fighters = obj<{ melee?: { hostile?: readonly Person[] } }>(s?.player)?.melee?.hostile ?? [];
  if (id !== undefined) {
    const f = fighters.find((k) => obj(k.ped)?.id === id), q = peds.find((k) => k.id === id);
    const g = knownGender(f, c) ?? knownGender(q, c);
    if (g) return g;
  }
  if (r <= 0) return null;
  for (const q of peds) tryOne(q, q.position);
  for (const f of fighters) tryOne(f, f.position);
  const police = obj<{ officers?: readonly Person[]; indoorOfficers?: readonly Person[] }>(s?.police);
  for (const o of police?.officers ?? []) tryOne(o, o.position);
  for (const o of police?.indoorOfficers ?? []) tryOne(o, o.position);
  if (best) return best;
  const me = obj<{ character?: unknown }>(s?.player)?.character;
  for (const b of c?.drawn?.()?.bodies ?? []) if (b !== me) tryOne(b, at(b));
  return best;
}

export function seedOf(who: unknown): number | undefined {
  const p = obj(who);
  if (!p) return undefined;
  for (const k of [p, p.ped, p.actor, p.shadow, obj(p.fighter)?.ped, obj(p.fighter)?.actor, obj(p.fighter)?.body]) {
    const o = obj(k);
    if (!o) continue;
    const body = bodyOf(read(o, 'character')) ?? bodyOf(o.ch) ?? bodyOf(obj<{ full?: unknown }>(o.view)?.full);
    const s = body?.appearance?.seed ?? o.appearance?.seed ?? lookOf(o)?.seed ?? o.seed;
    if (s !== undefined) return s;
  }
  return undefined;
}

export function genderAt(s: World | undefined, who: unknown, p?: P3 | null, seed?: string | number): Gender {
  const c = cast(s), o = obj(who), known = knownGender(who, c);
  if (known) return known;
  const own = obj(obj(o?.fighter)?.ped)?.id ?? obj(o?.ped)?.id ?? o?.id, id = typeof own === 'number' ? own : undefined;
  const car = driverStandIn(s, who);
  if (car) return car.gender;
  const same = p && id !== undefined ? genderNear(s, p, 0, id) : null;
  if (same) return same;
  const name = o?.name ?? obj(o?.ped)?.name;
  const me = obj(s?.player);
  if (p && id === undefined && me?.position && flat(me.position, p) < 0.3 && !genderNear(s, p, 0.3)) return playerGender(s);
  return (p ? genderNear(s, p, 1.5) : null) ?? decideGender({ name, seed: seedOf(o) ?? id ?? name ?? seed ?? 0 });
}

type Ride = Parameters<typeof driverOf>[1];

export function driverLook(s: World | undefined, v: object | null | undefined): Appearance | null {
  const car = obj<Ride>(v);
  return car ? driverOf(cast(s) ?? undefined, car) : null;
}

export function driverSaid(s: World | undefined, v: object | null | undefined): { gender: Gender; voice: GenderVoice; appearance: Appearance } | null {
  const car = obj<Ride>(v);
  if (!car) return null;
  const a = driverOf(cast(s) ?? undefined, car);
  return { ...saidBy(a), appearance: a };
}

export function driverGender(s: World | undefined, v: object | null | undefined, seed: number | string = 0): Gender {
  const a = driverLook(s, v);
  return a ? lookGender(a, cast(s)) ?? decideGender({ role: a.role, seed: a.seed ?? seed }) : decideGender({ seed });
}

export function driverStandIn(s: World | undefined, who: unknown) {
  const o = obj(who), p = obj(o?.ped) ?? o;
  if (p?.state !== 'drive' || !p.position || statedGender(who, cast(s))) return null;
  const v = obj<{ near?(x: number, z: number, r: number): Ride[] }>(s?.vehicles)?.near?.(p.position.x, p.position.z, 6)?.find((k) => k.id === p.id);
  return v ? driverSaid(s, v) : null;
}

export const riderLook = (s: World | undefined, v: object, k: number): Appearance => passengerOf(cast(s) ?? undefined, v as Ride, k);

export function ridersOf(s: World | undefined, v: { object?: { id?: number } } | null | undefined): Character[] {
  const me = obj<{ character?: unknown }>(s?.player)?.character, root = v?.object;
  if (!root) return [];
  return (cast(s)?.drawn?.()?.bodies ?? []).filter((b) => {
    if (b === me) return false;
    for (let o: { parent?: unknown } | null | undefined = b.object; o; o = o.parent as { parent?: unknown } | null) if (o === root) return true;
    return false;
  });
}

export function sharedGender(list: readonly Gender[]): Gender | null {
  const g = list[0];
  return g && list.every((k) => k === g) ? g : null;
}

