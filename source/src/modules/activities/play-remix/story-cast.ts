import { type CharactersService, type Gender, isGender, type ModelInfo, pickModel, readGender, type Recurring } from '../../characters/api.ts';
import { CAST, who as storyWho, type Who } from '../packs/story/cast.ts';
import type { Person } from '../packs/story/person.ts';
import type { Char, Ride, Stage } from '../packs/story/stage.ts';
import { bodyGender, castLook, castModelGender, castNameFits, castNameFor, castNameGender, drawNamed, knownModels, type Namer, recurringLook, stampLook } from './persona.ts';

const roleOf = (w: Who, role: string) => w.look?.role || w.role || role;

export function extra(name: string, seed: number, role = 'guest', gender?: Gender): Who & { gender: Gender; sex: Gender } {
  const look = castLook({ seed, outfit: 'student', backpack: seed % 3 > 0 }, { role, name, gender });
  return { name: castNameFor(look.gender, seed, name), gender: look.gender, sex: look.gender, pick: seed, role: '', look };
}

export function crowdExtra(namer: Namer, seed: number, role: string, used: Set<string> = new Set(), group?: string): Who {
  const q = drawNamed(namer, 0, { role, group, seed }, used);
  used.add(q.name);
  return extra(q.name, seed, q.role, q.gender);
}

const CREW = new Set(Object.values(CAST).map((w) => w.name));
const CREW_TROUPE: Recurring[] = Object.values(CAST).map((w) => ({ name: w.name, id: `story:${w.name}`, gender: w.gender ?? w.sex, role: w.role, shirt: w.look.shirt, backpack: w.look.backpack, outfit: w.look.outfit as Recurring['outfit'] }));
export const STORY_FLAGS = 'remix.story.gender';
type Flags = Record<string, number | string | boolean>;

function readFlags(flags?: Flags): Record<string, Gender> {
  try { const o = JSON.parse(String(flags?.[STORY_FLAGS] ?? '{}')); return o && typeof o === 'object' ? o : {}; } catch { return {}; }
}

export function savedStory(flags: Flags | undefined, w: Who): Who {
  const was = readGender(readFlags(flags)[w.name]);
  if (!was || !castNameFits(w.name, was) || w.look?.gender || w.kept) return w;
  return { ...w, gender: was, sex: was, look: { ...w.look, gender: was } };
}

function saveStory(flags: Flags | undefined, w: Who) {
  if (!flags) return;
  const o = readFlags(flags);
  const g = w.gender ?? w.sex;
  if (!g || o[w.name] === g) return;
  o[w.name] = g;
  flags[STORY_FLAGS] = JSON.stringify(o);
}

export function recast(w: Who, role = 'guest', C?: CharactersService): Who & { gender: Gender; sex: Gender } {
  const r = roleOf(w, role), look = castLook({ ...w.look, sex: w.gender ?? w.sex }, { role: r, name: w.name }, C);
  return { ...w, name: castNameFor(look.gender, look.seed ?? 0, w.name), gender: look.gender, sex: look.gender, look };
}

export function storyLook(w: Who, C?: CharactersService, role = 'guest'): Who {
  const q = recast(w, role, C);
  if (q.kept) return q;
  const models = knownModels(C?.models?.() ?? []).filter((m) => (m.outfit === 'student' || m.outfit === 'casual') && /^(student|grad_student|casual|visitor|fan)?$/.test(m.occupation ?? '')).sort((a, b) => (a.id < b.id ? -1 : 1));
  const suits = (m: ModelInfo) => m.backpack === !!q.look.backpack && !/winter/i.test(m.season);
  const m = pickModel(models, q.sex, q.pick, suits), { shirt, ...plain } = q.look;
  const fit = castLook(m ? { ...plain, outfit: m.outfit, backpack: m.backpack, model: m.id, ...(m.tintable && shirt ? { shirt } : {}) } : q.look, { role: roleOf(q, role), gender: q.sex }, C);
  if (!C?.castFor) return { ...q, look: fit, kept: models.length > 0 };
  const { backpack, outfit } = q.look;
  return { ...q, look: recurringLook(C, { name: q.name, id: `story:${q.name}`, gender: q.sex, shirt, backpack, outfit: outfit === 'player' ? undefined : outfit }, fit, fit.role, CREW.has(q.name) ? CREW_TROUPE : undefined), kept: true };
}

export function castCrew() {
  for (const w of Object.values(CAST) as Who[]) {
    const q = recast(w);
    w.sex = w.gender = q.sex;
    stampLook(w.look, { role: q.look.role!, name: w.name, gender: q.sex });
  }
}

const shown = (p: Person, C?: CharactersService): Gender | undefined => {
  const body = bodyGender((p.rig?.actor ?? p.rig?.body) as { gender?: Gender } | null, C);
  if (body) return body;
  const g = p.look?.gender;
  if (p.look?.model) {
    const m = castModelGender(C?.models?.().find((x) => x.id === p.look.model) ?? { id: p.look.model });
    if (m) return m;
  }
  return isGender(g) ? g : p.who?.gender ?? p.who?.sex;
};

export const storyFits = (p: Person, w: Who, C?: CharactersService) => shown(p, C) === (w.gender ?? w.sex);

export function keepStory(p: Person, w: Who, C?: CharactersService) {
  if (!p.look || !p.who) return true;
  if (!storyFits(p, w, C)) return false;
  stampLook(p.look, { role: roleOf(w, 'guest'), name: w.name, gender: w.sex }, C);
  if (p.who !== w) { p.who.sex = w.sex; p.who.gender = w.sex; stampLook(p.who.look, { role: roleOf(w, 'guest'), name: w.name, gender: w.sex }, C); }
  return true;
}

const guarded = new WeakSet<object>();

export function guardStage(st: Stage) {
  const kept = readFlags(st?.ctx?.state?.flags as Flags | undefined);
  for (const w of Object.values(CAST) as Who[]) {
    const was = readGender(kept[w.name]);
    if (was && !w.look.gender && castNameFits(w.name, was)) w.look.gender = w.gender = was;
  }
  castCrew();
  if (!st || guarded.has(st) || typeof st.cast !== 'function') return;
  guarded.add(st);
  const C = () => st.ctx?.services?.characters;
  const flags = st.ctx?.state?.flags as Flags | undefined;
  const of = (c: Char) => {
    const w = storyWho(c), q = storyLook(savedStory(flags, w), C());
    if (CREW.has(q.name) || castNameGender(q.name) === 'unisex') saveStory(flags, q);
    return q;
  };
  const clear = (w: Who) => {
    const people = st.set?.people, leaving = st.set?.leaving;
    const p = people?.get(w.name);
    if (p && !keepStory(p, w, C())) { p.remove(); people!.delete(w.name); }
    for (const q of [...(leaving ?? [])]) if (q.who.name === w.name && !keepStory(q, w, C())) { q.remove(); leaving!.delete(q); }
  };
  for (const p of [...(st.set?.people?.values() ?? [])]) clear(of(p.who));
  const cast = st.cast.bind(st);
  st.cast = (c, at, pose, face) => {
    const w = of(c);
    clear(w);
    let p = cast(w, at, pose, face);
    if (!keepStory(p, w, C())) { p.remove(); st.set.people.delete(w.name); p = cast(w, at, pose, face); keepStory(p, w, C()); }
    return p;
  };
  for (const k of ['seat', 'board', 'need'] as const) {
    const f = st[k] as ((c: Char, ...a: unknown[]) => unknown) | undefined;
    if (typeof f !== 'function') continue;
    (st as unknown as Record<string, unknown>)[k] = (c: Char, ...a: unknown[]) => { const w = of(c); clear(w); return f.call(st, w, ...a); };
  }
  if (typeof st.get === 'function') {
    const get = st.get.bind(st);
    st.get = (c) => get(typeof c === 'string' || c.look?.gender ? c : recast(c, 'guest', C()));
  }
  const ride = (r: Ride): Ride => { if (r.owner && typeof r.owner !== 'string') r.owner = of(r.owner); return r; };
  for (const k of ['driver', 'shadow'] as const) {
    const f = st[k] as ((r: Ride, ...a: unknown[]) => unknown) | undefined;
    if (typeof f !== 'function') continue;
    (st as unknown as Record<string, unknown>)[k] = (r: Ride, ...a: unknown[]) => f.call(st, ride(r), ...a);
  }
}

export function keptStory(make: () => Person, w: Who, C?: CharactersService): Person {
  const p = make();
  if (keepStory(p, w, C)) return p;
  p.remove();
  return make();
}
