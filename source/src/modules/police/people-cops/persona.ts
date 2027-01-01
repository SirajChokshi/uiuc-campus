import {
  authoredGender, decideGender, genderOf, isGender, nameFor, personaOf, pickModel, savedGender, voiceOf,
  type Appearance, type Character, type CharactersService, type Gender, type ModelInfo, type Persona,
} from '../../characters/api.ts';

export const OFFICER = 'police';
const SHARE = 0.3;
const MOST = 400;

type Cast = Partial<Pick<CharactersService, 'genderOf' | 'models' | 'resolve' | 'driver' | 'setDriver'>> | null | undefined;
type Body = Pick<Character, 'appearance' | 'gender'> | null | undefined;

export interface PolicePersona extends Persona { seed: string | number; role: string }

const modelOf = (C: Cast, a: Appearance | null | undefined) => {
  if (!a?.model) return null;
  const m = C?.models?.()?.find((k) => k.id === a.model);
  return authoredGender(m ?? { id: a.model });
};
const POLICE = /^(police|police_?officer|officer|cop|patrol|patrol_?officer|sheriff|deputy|trooper|sergeant|police_sergeant|campus_police)$/;
const uniform = (m: ModelInfo) => m.outfit === 'police' || POLICE.test(m.occupation ?? '') || !!m.uniforms?.some((u) => POLICE.test(u));

export function inUniform(C: Cast, a: Appearance) {
  if (a.outfit !== 'police') return false;
  const m = a.model ? C?.models?.()?.find((k) => k.id === a.model) : undefined;
  return !m || uniform(m);
}

export function uniformed(C: Cast, a: Appearance, body?: Body): Appearance {
  const out = dressed(C, a, OFFICER, body);
  if (inUniform(C, out)) return out;
  const u: Appearance = { outfit: 'police', seed: out.seed, backpack: false, gender: out.gender, role: OFFICER };
  carry(out, u);
  return u;
}

export function readFrom(C: Cast, a: Appearance | null | undefined, body?: Body): Gender | null {
  const own = genderOf(a) ?? genderOf(body?.appearance) ?? genderOf(body);
  if (own) return own;
  const look = a ?? body?.appearance;
  if (!look) return null;
  if (look.outfit === 'police' && !look.identity) return modelOf(C, look);
  const asked = C?.genderOf?.(look);
  return isGender(asked) ? asked : modelOf(C, look) ?? savedGender(look.identity);
}

export function dressed(C: Cast, a: Appearance, role = OFFICER, body?: Body): Appearance {
  const r = a.role || role, read = readFrom(C, a, body);
  const gender = decideGender({ gender: read, role: r, seed: a.seed ?? a.identity ?? 0, share: SHARE });
  const model = modelOf(C, a);
  if (a.gender === gender && a.role === r && (!model || model === gender)) return a;
  const out: Appearance = { ...a, gender, role: r };
  if (model && model !== gender) {
    const list = (C?.models?.() ?? []).filter((m) => (a.outfit === 'police' ? uniform(m) : m.outfit === a.outfit && !m.onCall));
    const fit = pickModel(list, gender, a.seed ?? a.identity ?? 0);
    if (fit) out.model = fit.id; else delete out.model;
  }
  return out;
}

export function newOfficer(C: Cast, seed: number, ask: { gender?: Gender | null; name?: string | null; role?: string } = {}): Appearance {
  const role = ask.role || OFFICER, look: Appearance = { outfit: 'police', seed, backpack: false, role };
  look.gender = decideGender({ gender: ask.gender, role, name: ask.name, seed, share: SHARE });
  if (ask.name) nameOfficer(look, ask.name);
  if (!ask.gender && !ask.name) anybody.add(look);
  return look;
}

const anybody = new WeakSet<Appearance>();
export const givenGender = (a: Appearance) => (anybody.has(a) ? null : genderOf(a));

export function settle(C: Cast, a: Appearance): Appearance {
  const ask = uniformed(C, a), out = uniformed(C, C?.resolve?.(ask) ?? ask);
  carry(ask, out);
  return out;
}

export function driverOf(C: Cast, v: { id: number }, given?: Gender | null): Appearance {
  const ask = newOfficer(C, v.id * 7919, { gender: given }), who = C?.driver?.(v, ask);
  if (!who) return settle(C, ask);
  const out = uniformed(C, given && who.gender !== given ? ask : who);
  if (out === who) return out;
  if (!C?.setDriver || (who.gender === out.gender && inUniform(C, who))) { carry(who, out); return out; }
  C.setDriver(v, out);
  const now = uniformed(C, C.driver?.(v, out) ?? out);
  carry(who, now);
  return now;
}

export function motorist(C: Cast, v: { id: number }): Appearance {
  const seed = v.id * 7919, look: Appearance = { outfit: 'casual', seed, backpack: false, role: 'driver' };
  look.gender = decideGender({ gender: C?.genderOf?.(look), role: 'driver', seed });
  return dressed(C, C?.driver?.(v, look) ?? look, 'driver');
}

export function shownBy(C: Cast, body: Body, was?: Appearance | null): Appearance | null {
  const a = body?.appearance ?? was;
  if (!a) return null;
  const out = uniformed(C, a, body);
  if (was) carry(was, out);
  return out;
}

const names = new Map<string | number, string>();
const people = new Map<string, PolicePersona>();
const keyOf = (a: Appearance) => a.seed ?? a.identity ?? 0;
const keep = <K, T>(m: Map<K, T>, k: K, t: T) => {
  m.set(k, t);
  if (m.size > MOST) m.delete(m.keys().next().value!);
};

export function nameOfficer(a: Appearance, name: string) {
  keep(names, keyOf(a), name);
  if (a.identity) keep(names, a.identity, name);
}

function carry(a: Appearance, b: Appearance) {
  if (a === b) return;
  const name = (a.identity && names.get(a.identity)) || names.get(keyOf(a));
  if (name) nameOfficer(b, name);
}

export function personaFor(C: Cast, a: Appearance | null | undefined, body?: Body, seed: string | number = 0): PolicePersona {
  const look = a ?? body?.appearance, role = look?.role || OFFICER, k = look?.seed ?? look?.identity ?? seed;
  const gender = decideGender({ gender: readFrom(C, look, body), role, seed: k, share: SHARE });
  const name = (look?.identity && names.get(look.identity)) || names.get(k) || null, id = `${k}|${gender}|${role}|${name ?? ''}`;
  let p = people.get(id);
  if (!p) keep(people, id, (p = { ...personaOf({ gender, role, name, seed: k, full: true }), seed: k, role }));
  return p;
}

const DESKS: Record<string, { gender?: Gender; role: string }> = { Dispatch: { gender: 'female', role: 'dispatch' }, 'Air One': { role: 'air support' } };

export function deskOf(who: string, name?: string): PolicePersona {
  const d = DESKS[who] ?? { role: OFFICER };
  return { ...personaOf({ gender: d.gender, role: d.role, name, seed: who, share: SHARE, full: true }), seed: who, role: d.role };
}
export const isDesk = (who: string) => Object.hasOwn(DESKS, who);

export const suspectGender = (S: { characters?: Cast; player?: { character?: Body } | null }): Gender | null => readFrom(S.characters, S.player?.character?.appearance, S.player?.character);

export const voiceFor = (a: Appearance | null | undefined, seed: string | number) => (a?.gender ? { gender: a.gender, voice: voiceOf(a.gender, seed) } : {});

export const callerName = (C: Cast, body: Body, name: string | null | undefined, seed: string | number) => {
  const g = readFrom(C, body?.appearance, body);
  return name ? (g ? nameFor(g, seed, name) : name) : 'Bystander';
};
