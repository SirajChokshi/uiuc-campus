import type { XZ } from '../../../core/data.ts';
import type { Appearance, CharactersService, Gender } from '../../characters/api.ts';
import type { Person } from '../packs/explore/outing.ts';
import type { Grounds } from '../play-world/explore/grounds.ts';
import { bodyGender, type CastLook, castNameFor, keepLook, keptFits, recurringLook, wore } from './persona.ts';

const worn = new WeakMap<object, CastLook>();

export const outingLook = (name: string, look: Appearance, role: string, C?: CharactersService) => keepLook(look, { role, name, seed: look.seed ?? name }, C);

export function outingRegular(name: string, plain: Appearance, role: string, C?: CharactersService) {
  const look = outingLook(name, plain, role, C);
  return recurringLook(C, { name, id: `outing:${name}`, gender: look.gender, backpack: look.backpack, outfit: look.outfit === 'player' ? undefined : look.outfit }, look, look.role);
}

const fits = (p: Person, look: CastLook, C?: CharactersService) => {
  const k = worn.get(p);
  if (k) return keptFits(k, look, C);
  return bodyGender((p.body ?? p.actor) as { gender?: Gender } | null, C) === look.gender;
};

type Kept = { p: Person; keeper?: boolean };
export const HOSTS_KEPT = new Set<string>();
const kept = (w: Grounds | null | undefined, id: string) => [w?.also, w].find((g) => g?.set?.get?.<Kept>(`who:${id}`));

export function clearOuting(w: Grounds | null | undefined, id: string, look: CastLook, C?: CharactersService) {
  const g = kept(w, id), k = g?.set.get<Kept>(`who:${id}`);
  if (!g || !k?.p || fits(k.p, look, C)) return null;
  if (k.keeper && !worn.has(k.p) && !bodyGender((k.p.body ?? k.p.actor) as { gender?: Gender } | null, C) && HOSTS_KEPT.has(id)) return null;
  g.set.release(`who:${id}`, 'now');
  return k.keeper ? g : null;
}

export function outingPerson(make: (name: string, look: CastLook) => Person, name: string, look: CastLook, w?: Grounds | null, id = name, C?: CharactersService, at?: XZ) {
  const keeper = clearOuting(w, id, look, C), fixed = castNameFor(look.gender, look.seed ?? 0, name);
  if (keeper) {
    const k = keeper.person(fixed, at ?? keeper.here, look, keeper.here, { id, keeper: true });
    wore(k.body ?? k.actor, look); worn.set(k, look);
  }
  const p = make(fixed, look);
  if (p && !worn.has(p)) { wore(p.body ?? p.actor, look); worn.set(p, look); }
  return p;
}
