import { decideGender, fillPronouns, isGender, type CharactersService, type Gender } from '../../characters/api.ts';
import { CAST, dress, who as cast, type Who } from '../packs/story/cast.ts';
import { authoredPerson, personLook, personaFor, roleAmong, type Stamped } from '../persona.ts';

const AUTHORED = new Set<string>(Object.values(CAST).map((c) => c.name));

export function storyGender(w: Who | string): Gender {
  const c = cast(w as Who), authored = authoredPerson(c.name, { role: c.role, seed: c.look?.seed });
  const gender = authored?.gender ?? (isGender(c.gender) ? c.gender : isGender(c.look?.gender) ? c.look.gender : AUTHORED.has(c.name) || c.kept ? c.sex : null);
  return decideGender({ gender, role: roleAmong(c.role, c.look?.role), name: c.name, model: c.sex, seed: c.look?.seed });
}

export const shownGender = (p: { who: Who; look?: Who['look'] }): Gender => (isGender(p.look?.gender) ? p.look.gender : storyGender(p.who));

export function storyWho(w: Who | string, C?: CharactersService): Who & { gender: Gender } {
  const c = cast(w as Who), role = roleAmong(c.role, c.look.role) ?? 'student';
  const { gender } = personaFor({ gender: storyGender(c), role, name: c.name, seed: c.look.seed });
  const look = personLook(dress({ ...c, gender, sex: gender, role, look: personLook(c.look, { gender, role, name: c.name }, C) }, C), { gender, role, name: c.name }, C);
  return { ...c, gender: look.gender, sex: look.gender, role: look.role, look, kept: true };
}

export const storyLook = (p: { who: Who; look: Who['look'] }, C?: CharactersService): Stamped =>
  personLook(p.look, { gender: shownGender(p), role: roleAmong(p.who.role, p.look.role) ?? 'student', name: p.who.name }, C);

export const about = (w: Who | string, text: string) => fillPronouns(text, storyGender(w));
