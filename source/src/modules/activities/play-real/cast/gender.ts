import { genderOf, nameFits, roleGender, savedGender, type Appearance, type Character, type CharactersService, type Gender, type Gendered } from '../../../characters/api.ts';
import { personaFor } from '../../persona.ts';
import { actorOf, isActor, knownOf, recastActor, roleOn, stamp, type Cast } from '../../play-story/people.ts';

interface Shown { recast?(role: string, o?: { name?: string; gender?: Gender }): void; appearance?: Appearance | null; gender?: Gender; ped?: object | null; character?: (() => Character | null) | Character | null }

const bodyOf = (who: Shown): Character | null => {
  try { return typeof who.character === 'function' ? who.character() : who.character ?? (who as Character); } catch { return null; }
};

export function seenGender(who: object | null | undefined, look?: Appearance | null): Gender | null {
  const w = who as Shown | null | undefined, b = w ? bodyOf(w) : null;
  return genderOf(w) ?? genderOf(b) ?? genderOf(w?.ped as Gendered | null) ?? savedGender(b?.appearance?.identity) ?? genderOf(look) ?? savedGender(look?.identity);
}

const guessed = new WeakSet<Appearance>();
export const ahead = (look: Appearance | undefined, name: string | undefined, role: string, chars?: CharactersService, stranger = false, gender?: Gender) => {
  if (!look || look.outfit === 'player') return look;
  const open = !name && !gender && !genderOf(look), c = stamp(look, { name, role: roleOn(look, role), gender, stranger }, chars);
  if (open) guessed.add(c);
  return c;
};

export const actorOpts = <T extends { gender?: Gender; role?: string; appearance?: Appearance }>(o: T | undefined, look: Appearance) =>
  ({ ...o, ...actorOf(look, o?.role) }) as T;

export function settle(who: object, look: Appearance | undefined, name: string, role: string, id: number, chars?: CharactersService, stranger = false): { look: Cast; name: string } {
  const b = bodyOf(who as Shown), a = look ?? (who as Shown).appearance ?? b?.appearance ?? { seed: id * 7919 }, was = seenGender(who, look);
  const part = roleOn(a, (who as { role?: string }).role) || role, k = knownOf(name, a, stranger);
  const c = stamp(a, { name, role: part, gender: genderOf(a) ?? was ?? undefined, seed: a.seed ?? id * 7919, stranger }, chars);
  if (guessed.has(a)) { if (name) guessed.delete(a); else guessed.add(c); }
  const actor = isActor(who) ? who as Shown : null;
  if (actor) recastActor(actor, c, name || undefined);
  else if (was && was !== c.gender && b && typeof b.setAppearance === 'function') {
    try { b.setAppearance({ ...c, seed: (c.seed ?? id * 7919) + 1 }); } catch {   }
  }
  const fixed = !k && name && !nameFits(name, c.gender) && roleGender(c.role) ? personaFor({ gender: c.gender, role: c.role, name, seed: a.seed ?? id }).name : name;
  return { look: c, name: fixed };
}
