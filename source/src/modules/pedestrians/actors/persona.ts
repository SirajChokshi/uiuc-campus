import {
  decideGender, fillPronouns, genderOf, idGender, isFirstName, isGender, nameFor, nameGender, personaOf, readGender, roleGender, savedGender,
  type Appearance, type Character, type CharactersService, type Gender, type Gendered, type Persona,
} from '../../characters/api.ts';
import type { Agent } from '../agent.ts';
import { forgetDrawn } from '../people-pdata9/persona.ts';
import type { NpcOptions } from '../api.ts';

export type Looks = Pick<CharactersService, 'resolve' | 'genderOf'>;
export interface ActorPersona extends Persona { role?: string; seed: string | number }
export interface Recast { name?: string; gender?: Gender }

let looks: () => Looks | null | undefined = () => null;
export function useLooks(of: () => Looks | null | undefined) { looks = of; }
let redraw: (a: Agent) => void = () => {};
export function useRedraw(f: (a: Agent) => void) { redraw = f; }

export function lookGender(a: Appearance | undefined, body?: Character | null, c = looks()): Gender | null {
  const shown = body ? genderOf(body) : null;
  if (shown) return shown;
  if (!a) return null;
  return readGender(c?.genderOf?.(a)) ?? genderOf(a as Gendered) ?? savedGender(a.identity) ?? idGender(a.model);
}

const givenGender = (o: NpcOptions, a: Appearance | undefined) => readGender(o.gender) ?? readGender(o.sex) ?? genderOf(a as Gendered | undefined);

export function labelRole(name: string | undefined): string | undefined {
  const n = name?.trim();
  if (!n || !roleGender(n)) return undefined;
  if (nameGender(n) === null) return n;
  const aside = /\(([^)]+)\)|[,:;|/](.+)$/.exec(n), part = (aside?.[1] ?? aside?.[2])?.trim();
  if (part && roleGender(part)) return part;
  const rest = n.split(/\s+/).filter((w) => !isFirstName(w) && nameGender(w) === null).join(' ');
  return rest && roleGender(rest) ? rest : undefined;
}

function roleOf(o: NpcOptions, a: Appearance | undefined) {
  const role = o.role?.trim() ? o.role : undefined, worn = a?.role?.trim() ? a.role : undefined;
  if (roleGender(role)) return role;
  if (roleGender(worn)) return worn;
  return (role ? undefined : labelRole(o.name)) ?? role ?? worn;
}

export function askedGender(o: NpcOptions): Gender | null {
  const named = nameGender(o.name);
  return roleGender(roleOf(o, o.appearance)) ?? givenGender(o, o.appearance) ?? (isGender(named) ? named : null);
}

function fitting(gender: Gender, role: string | undefined, name: string | undefined, seed: string | number) {
  const l = labelRole(name), g = roleGender(l);
  if (!l || !g || g === gender) return nameFor(gender, seed, name);
  return nameFor(gender, seed, unlabelled(name!, l) || undefined);
}

const unlabelled = (name: string, l: string) => (l === name.trim() ? '' : name.replace(`(${l})`, '').replace(l, '').replace(/[\s,:;|/]+$/, '').trim());

const persona = (gender: Gender, role: string | undefined, name: string | undefined, seed: string | number): ActorPersona => {
  const g = decideGender({ role, gender, seed });
  return { ...personaOf({ gender: g, role, name, seed }), name: fitting(g, role, name, seed), role, seed };
};

export function personaFor(o: NpcOptions, a: Appearance | undefined, seed: string | number, body?: Character | null, c = looks()): ActorPersona {
  const role = roleOf(o, a);
  return persona(decideGender({ role, gender: givenGender(o, a), name: o.name, model: lookGender(a, body, c), seed }), role, o.name, seed);
}

const carries = (a: Appearance, p: ActorPersona) => a.gender === p.gender && (a.role || undefined) === p.role;

export function lookFor(a: Appearance, p: ActorPersona): Appearance {
  if (carries(a, p)) return a;
  const out: Appearance = Object.isFrozen(a) ? { ...a } : a;
  out.gender = p.gender;
  if (p.role) out.role = p.role; else delete out.role;
  return out;
}

const labelledAsks = new WeakSet<object>(), labelledIds = new Set<string>();

export function settled(o: NpcOptions): NpcOptions {
  const c = looks(), asked: Appearance = { outfit: 'casual', ...o.appearance };
  const first = asked.seed === undefined && !asked.identity && c?.resolve ? c.resolve(asked) : asked;
  const seed = first.seed ?? o.name ?? 0;
  const p = personaFor(o, { ...asked, seed: first.seed, identity: first.identity }, seed);
  const fit = lookFor(asked.seed === undefined && !asked.identity ? { ...asked, seed: first.seed, identity: first.identity } : { ...asked }, p);
  const out: NpcOptions = { ...o, gender: p.gender, appearance: c?.resolve ? c.resolve(fit) : fit };
  if (p.role && !o.role?.trim() && !roleGender(asked.role) && p.role === labelRole(o.name)) { labelledAsks.add(out.appearance!); if (out.appearance!.identity) labelledIds.add(`${out.appearance!.identity}|${p.role}`); }
  if (p.role) out.role = p.role;
  if (o.name) out.name = p.name;
  if (o.sex) out.sex = p.gender;
  return out;
}

const kept = new WeakMap<object, ActorPersona>();
const labelled = new WeakSet<ActorPersona>();
const bodyOf = (a: Agent) => (a.view as { full?: Character | null } | null)?.full ?? null;
const heard = new WeakMap<object, () => void>();

export const keptPersona = (a: object): ActorPersona | undefined => kept.get(a);
export function onRecast(a: Agent, f: () => void) { heard.set(a, f); }

export function personaOn(a: Agent, o: NpcOptions = a.npc?.opts ?? {}): ActorPersona {
  const had = kept.get(a);
  if (had) {
    keepPersona(a);
    const now = kept.get(a)!, want = o === a.npc?.opts ? undefined : roleOf(o, o.appearance);
    return want && other(want, now) ? recastPersona(a, want, { name: o.name }) : now;
  }
  const ask = { ...o, name: o.name ?? a.name };
  const p = personaFor(ask, a.look, a.look.seed ?? a.id, bodyOf(a));
  if ((o.appearance && (labelledAsks.has(o.appearance) || labelledIds.has(`${o.appearance.identity}|${p.role}`))) || (p.role && !ask.role?.trim() && !roleGender(a.look.role) && p.role === labelRole(ask.name))) labelled.add(p);
  carryPersona(a, p, ask.name ? p.name : undefined);
  return p;
}

export function personaAs(p: ActorPersona, gender: Gender, role: string): ActorPersona {
  return p.gender === gender ? { ...p, role } : persona(gender, role, fitting(gender, role, p.name, p.seed), p.seed);
}

export function recastPersona(a: Agent, role: string | undefined, o: { name?: string; gender?: Gender; look?: Appearance } = {}, drop = false): ActorPersona {
  const had = kept.get(a) ?? personaOn(a);
  const r = drop ? undefined : role?.trim() ? role : labelRole(o.name) ?? had.role;
  const named = nameGender(o.name), old = a.name ?? had.name;
  const stale = !!had.role && had.role !== r && labelRole(old) === had.role;
  const name = o.name || (stale ? unlabelled(old, had.role!) || undefined : old);
  const g = decideGender({ role: r, gender: readGender(o.gender) ?? (isGender(named) ? named : had.gender), seed: had.seed });
  const p = persona(g, r, name, had.seed);
  if (r && ((!role?.trim() && r === labelRole(o.name)) || (r === had.role && labelled.has(had)))) labelled.add(p);
  const look = lookFor({ ...(o.look ?? a.look) }, p), c = looks();
  carryPersona(a, p, o.name || a.name ? p.name : undefined, c?.resolve ? c.resolve(look) : look);
  heard.get(a)?.();
  return p;
}

export function ownedPersona(a: Agent, gender?: Gender, role?: string): ActorPersona {
  const had = kept.get(a), o = a.npc?.opts ?? {};
  if (!had) return personaOn(a, { ...o, gender: gender ?? o.gender, role: role ?? o.role });
  if (gender || role) forgetDrawn(a);
  if ((!role || role === had.role) && (!gender || gender === had.gender)) return personaOn(a);
  const r = roleGender(role) || !roleGender(had.role) ? role || had.role : had.role;
  const p = persona(decideGender({ role: r, gender: gender ?? had.gender, seed: had.seed }), r, a.name || had.name, had.seed);
  if (r === had.role && labelled.has(had)) labelled.add(p);
  carryPersona(a, p, a.name ? p.name : undefined);
  heard.get(a)?.();
  return p;
}

const other = (role: string | undefined, p: ActorPersona) => !!role && role !== p.role && !!roleGender(role);

function note(a: Agent, p: ActorPersona, name: string | undefined) {
  const o = a.npc?.opts;
  if (!o) return;
  o.gender = p.gender;
  if (p.role) o.role = p.role; else delete o.role;
  if (o.sex) o.sex = p.gender;
  if (name) o.name = name;
}

export function carryPersona(a: Agent, p: ActorPersona, name: string | undefined, look: Appearance = a.look) {
  const was = kept.get(a);
  forgetDrawn(a);
  if (roleGender(p.role) && roleGender(p.role) !== p.gender) {
    const q = persona(p.gender, p.role, p.name, p.seed);
    if (labelled.has(p)) labelled.add(q);
    p = q;
  }
  if (was && was.role === p.role && labelled.has(was)) labelled.add(p);
  const body = bodyOf(a);
  let now = lookFor(look, p), called = name ? fitting(p.gender, p.role, name, p.seed) : name;
  kept.set(a, p);
  Object.defineProperties(a, {
    look: { configurable: true, enumerable: true, get: () => now, set: (l: Appearance) => {
      if (other(l.role, p)) recastPersona(a, l.role, { look: l });
      else if (l.role && l.role !== p.role && !p.role) recastPersona(a, l.role, { look: l });
      else now = lookFor(l, p);
    } },
    name: { configurable: true, enumerable: true, get: () => called, set: (n: string | undefined) => {
      const l = !p.role || labelled.has(p) ? labelRole(n) : undefined;
      if (l && l !== p.role) recastPersona(a, undefined, { name: n });
      else if (!l && labelled.has(p) && n) recastPersona(a, undefined, { name: n }, true);
      else called = n ? fitting(p.gender, p.role, n, p.seed) : n;
    } },
    gender: { configurable: true, enumerable: true, get: () => p.gender, set: () => {} },
    role: { configurable: true, enumerable: true, get: () => p.role, set: (r: string | undefined) => { if (r && r !== p.role) recastPersona(a, r); } },
    pronouns: { configurable: true, enumerable: true, get: () => p.pronouns, set: () => {} },
    voice: { configurable: true, enumerable: true, get: () => p.voice, set: () => {} },
    persona: { configurable: true, enumerable: true, get: () => p, set: () => {} },
  });
  note(a, p, called);
  if (a.npc?.opts.appearance) a.npc.opts.appearance = now;
  if (body) {
    if (genderOf(body) !== p.gender || (body.appearance?.role || undefined) !== p.role) body.setAppearance(now);
  } else if (a.view) redraw(a);
}

export function keepPersona(a: Agent) {
  const p = kept.get(a);
  if (!p) return a.look;
  const want = other(a.look.role, p) ? a.look.role : other(a.npc?.opts.role, p) ? a.npc!.opts.role : undefined;
  if (want) return (recastPersona(a, want), a.look);
  if (!carries(a.look, p)) {
    a.look = lookFor(a.look, p);
    const body = bodyOf(a);
    if (body) body.setAppearance(a.look); else if (a.view) redraw(a);
  }
  note(a, p, a.name);
  return a.look;
}

export function suits(a: Agent, o: NpcOptions) {
  const want = askedGender(o);
  return !want || want === (kept.get(a)?.gender ?? decideGender({ role: a.look.role, gender: genderOf(a.look as Gendered), name: a.name, model: lookGender(a.look, bodyOf(a)), seed: a.look.seed ?? a.id }));
}

export const spoken = (text: string, p: ActorPersona) => (text.includes('{') ? fillPronouns(text, p.gender) : text);

export function lendPersona<T extends object>(b: T, a: Agent): T {
  personaOn(a);
  for (const k of ['gender', 'role', 'pronouns', 'voice', 'persona'] as const) {
    if (Object.getOwnPropertyDescriptor(b, k)?.configurable === false) continue;
    Object.defineProperty(b, k, { configurable: true, enumerable: true, get: () => (k === 'persona' ? kept.get(a)! : kept.get(a)![k]), set: () => {} });
  }
  return b;
}
