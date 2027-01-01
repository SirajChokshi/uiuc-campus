import { pickModel, placeGender, roleGender, type Appearance, type CharactersService, type Gender, type ModelInfo } from '../../../characters/api.ts';
import { errandRegular, lasting } from '../../missions/regulars.ts';
import { recurring, roleAt } from '../../persona.ts';
import { castAs, ERRAND_SEEDS, knownOf, whoIs } from '../../play-story/people.ts';

export function errandLook(chars: CharactersService | undefined, used: Set<string>, seed: number, given?: Gender, age: 'young' | 'grown' = 'young', name?: string, part?: string,
  dress?: (m: ModelInfo | null, gender: Gender) => Appearance): Appearance {
  const who = name ?? ERRAND_SEEDS[seed], ask = { name: who, gender: given, role: part || knownOf(who)?.role || (age === 'young' ? 'student' : 'staff'), seed };
  const { gender, role } = whoIs(null, ask);
  const plain: Appearance = { seed, outfit: age === 'young' ? 'student' : 'casual', backpack: age === 'young', gender, role };
  const known = ERRAND_SEEDS[seed] === who ? errandRegular(chars, seed) : undefined;
  if (known && chars?.castFor) {
    if (known.model) used.add(known.model);
    return roleGender(part) === gender && known.gender === gender ? castAs(known, { name: who, gender, role }, chars) : known;
  }
  if (who && knownOf(who) && chars?.castFor) {
    const look = lasting(chars, recurring({ name: who, id: `errands:${who}`, gender, role, age: age === 'young' ? 'young' : 'adult', outfit: age === 'young' ? 'student' : 'staff' }), plain);
    if (look.model) used.add(look.model);
    return look;
  }
  const fits = age === 'young' ? /^(student|grad_student|casual|fan)?$/ : /^(professor|researcher|clerk|receptionist|casual)$/;
  const list = (chars?.models?.() ?? []).filter((m) => m.outfit !== 'player' && m.outfit !== 'police' && fits.test(m.occupation ?? '') && !/winter/i.test(m.season) && !used.has(m.id))
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  const m = roleGender(role) ? null : pickModel(list, gender, seed, (q) => age === 'young' || q.occupation !== 'casual');
  if (dress) return { ...dress(m, gender), gender, role };
  if (m) used.add(m.id);
  return m ? { seed, outfit: m.outfit, model: m.id, backpack: m.backpack, gender, role } : plain;
}

export function residentRole(name: string, place: string): string | undefined {
  const role = roleAt('student', place);
  return roleGender(role) === whoIs(null, { name }).gender ? role : undefined;
}

export function residents<T extends { name: string }>(people: readonly T[], places: readonly string[]): T[] {
  const left = [...people], out: T[] = new Array(places.length);
  const take = (i: number, g: Gender | null) => {
    const k = Math.max(0, g ? left.findIndex((p) => whoIs(null, { name: p.name }).gender === g) : 0);
    out[i] = left.splice(k, 1)[0];
  };
  places.forEach((p, i) => { const g = placeGender(p); if (g) take(i, g); });
  places.forEach((p, i) => { if (!out[i]) take(i, null); });
  return out;
}
