import {
  decideGender, fillPronouns, genderOf, isGender, modelGender, nameFor, nameGender, personaOf, readGender, roleGender, savedGender,
  type Appearance, type Character, type CharactersService, type Crowd, type Gender, type Gendered, type Persona,
} from '../../characters/api.ts';
import type { Agent } from '../agent.ts';
import type { NpcOptions, PedestriansService } from '../api.ts';

type Looks = Pick<CharactersService, 'resolve' | 'genderOf' | 'models'>;
interface Drawn { full?: Character | null; crowd?: number | null; resolved?: Appearance | null }

let looks: () => Looks | null | undefined = () => null;
export function useCrowdLooks(of: () => Looks | null | undefined) { looks = of; }

export function shownGender(look: Appearance | null | undefined, body?: Character | null): Gender | null {
  const drawn = body ? genderOf(body.appearance) ?? genderOf(body) : null;
  if (drawn) return drawn;
  if (!look) return null;
  const own = genderOf(look as Gendered) ?? savedGender(look.identity);
  if (own) return own;
  const c = looks();
  if (look.model) {
    const m = c?.models?.().find((k) => k.id === look.model), g = modelGender(m ?? { id: look.model });
    if (g) return g;
  }
  return readGender(c?.genderOf?.(look));
}

export const roleFor = (look: Appearance, jog = false) => (jog ? 'jogger' : look.occupation || (look.outfit === 'casual' || !look.outfit ? 'passerby' : look.outfit));

export function wearing(look: Appearance, gender: Gender, role: string): Appearance {
  if (look.gender === gender && look.role === role) return look;
  const out: Appearance = Object.isFrozen(look) ? { ...look } : look;
  out.gender = gender; out.role = role;
  return out;
}

export function newcomer(look: Appearance, role?: string | null, jog = false): Appearance {
  const r = role || look.role || roleFor(look, jog);
  return { ...look, role: r, gender: decideGender({ role: r, gender: genderOf(look as Gendered), model: look.model || look.identity ? shownGender(look) : null, seed: look.seed }) };
}

export function stamped(look: Appearance) {
  const role = look.role || roleFor(look);
  return wearing(look, decideGender({ role, gender: genderOf(look as Gendered), model: shownGender(look), seed: look.seed }), role);
}

export function askedOf(o: NpcOptions): Gender | null {
  const named = nameGender(o.name);
  return roleGender(o.role || o.appearance?.role) ?? readGender(o.gender) ?? readGender(o.sex) ?? genderOf(o.appearance as Gendered | undefined) ?? (isGender(named) ? named : null);
}

const unasked = new WeakSet<object>();
let drawing = false;
export const asksNone = (o: NpcOptions) => !askedOf(o) && !((o.appearance?.model || o.appearance?.identity) && shownGender(o.appearance));
export const noteDrawn = (a: object) => { unasked.add(a); };
export const onlyDrawn = (a: object) => unasked.has(a);
export const forgetDrawn = (a: object) => { unasked.delete(a); };

export function settledNpc(o: NpcOptions, seed: number | undefined): NpcOptions {
  const drawn = unasked.has(o) || drawing || asksNone(o);
  const asked: Appearance = { ...o.appearance, outfit: o.appearance?.outfit ?? 'casual' };
  if (seed !== undefined) asked.seed = seed;
  const role = o.role || asked.role || roleFor(asked);
  const gender = decideGender({ role, gender: readGender(o.gender) ?? readGender(o.sex) ?? genderOf(asked as Gendered), name: o.name, model: shownGender(asked), seed: asked.seed ?? o.name ?? 0 });
  const out: NpcOptions = { ...o, gender, role, appearance: { ...asked, gender, role } };
  if (o.name) out.name = nameFor(gender, asked.seed ?? 0, o.name);
  if (o.sex) out.sex = gender;
  if (drawn) unasked.add(out);
  return out;
}

export function settleNpcs(svc: Pick<PedestriansService, 'spawnNpc'>) {
  const spawn = svc.spawnNpc;
  svc.spawnNpc = (at, yaw, opts) => {
    if (!opts?.appearance || held.has(opts)) return spawn(at, yaw, opts);
    const o = settledNpc(opts, opts.appearance.seed), was = drawing;
    drawing = unasked.has(o);
    try { return spawn(at, yaw, o); } finally { drawing = was; }
  };
}

export function pedGender(a: Agent): Gender {
  const h = a.view as Drawn | null, look = a.look;
  const role = roleGender(look.role);
  if (role) return role;
  if (Object.hasOwn(a, 'gender') && isGender(a.gender)) return a.gender;
  return genderOf(h?.full?.appearance) ?? genderOf(h?.resolved) ?? genderOf(look as Gendered) ?? genderOf(h?.full) ?? decideGender({ name: a.name, model: shownGender(look), seed: look.seed ?? a.id });
}

export function keptLook(a: Agent): Appearance {
  const look = a.look;
  if (Object.hasOwn(a, 'look')) return look;
  const gender = pedGender(a);
  if (look.gender === gender && look.role) return look;
  const role = look.role || roleFor(look, a.jogger);
  if (Object.hasOwn(a, 'look')) return look.role ? look : { ...look, role };
  const out = wearing(look, gender, role);
  if (out !== look) a.look = out;
  return out;
}

export function keptOn(a: Agent, was: Appearance | undefined, next: Appearance): Appearance {
  if (!was || was === next || !next) return next;
  const h = a.view as Drawn | null;
  if (a.npc && isGender(next.gender) && next.role) { if (h && next.gender !== was.gender) h.resolved = null; return next; }
  const gender = roleGender(was.role) ?? genderOf(h?.full?.appearance) ?? genderOf(h?.resolved) ?? genderOf(was as Gendered) ?? genderOf(next as Gendered) ?? decideGender({ role: next.role, name: a.name, model: shownGender(next), seed: next.seed ?? a.id });
  let role = next.role || was.role || roleFor(next, a.jogger);
  if ((roleGender(role) ?? gender) !== gender) role = roleGender(was.role) === gender ? was.role! : roleFor(next, a.jogger);
  if (roleGender(role) && roleGender(role) !== gender) role = 'passerby';
  return wearing(next, gender, role);
}

export function redress(a: Agent, clothes: Omit<Appearance, 'seed' | 'gender' | 'role'>) {
  const was = keptLook(a), role = roleGender(was.role) ? was.role! : roleFor(clothes, a.jogger);
  a.look = { ...clothes, seed: was.seed, gender: was.gender, role };
}

export function become(a: Agent, look: Appearance, o: { name?: string; gender?: Gender | null; role?: string; body?: Character | null } = {}) {
  const role = o.role || look.role || roleFor(look);
  const gender = decideGender({ role, gender: o.gender ?? genderOf(look as Gendered), name: o.name, model: shownGender(look, o.body), seed: look.seed ?? a.id });
  const next = wearing(look, gender, role), h = a.view as Drawn | null;
  if (h) h.resolved = null;
  forgetDrawn(a);
  a.become(next);
  if (o.name) a.name = nameFor(gender, look.seed ?? a.id, o.name);
  return a.look;
}

export function resolved(a: Agent, body: Character | Crowd | null | undefined, id = -1) {
  const h = a.view as Drawn | null;
  if (!body || !h || Object.hasOwn(a, 'look')) return;
  const got = id >= 0 ? (body as Crowd).appearance?.(id) : (body as Character).appearance;
  const gender = genderOf(got) ?? (id >= 0 ? null : genderOf(body as Character));
  if (!gender || (roleGender(a.look.role) ?? gender) !== gender) return;
  h.resolved = got ?? null;
  if (a.look.gender !== gender) a.become(wearing(a.look, gender, a.look.role || roleFor(a.look, a.jogger)));
}

const personas = new WeakMap<Agent, { p: Persona; name?: string; seed?: number; role?: string }>();
export function pedPersona(a: Agent): Persona {
  const gender = pedGender(a), seed = a.look.seed ?? a.id, role = a.look.role, had = personas.get(a);
  if (Object.hasOwn(a, 'persona') && a.persona) return a.persona;
  if (had && had.p.gender === gender && had.name === a.name && had.seed === seed && had.role === role) return had.p;
  const p = personaOf({ gender, role, name: a.name, seed });
  personas.set(a, { p, name: a.name, seed, role });
  return p;
}

export const spokenBy = (a: Agent, text: string) => (text.includes('{') ? fillPronouns(text, pedGender(a)) : text);

const held = new WeakSet<object>();
export function actorHeld<T extends object>(o: T): T { held.add(o); return o; }
export const isActorHeld = (o: object) => held.has(o);
