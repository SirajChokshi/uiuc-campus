import { decideGender, pickModel, type Appearance, type CharactersService } from '../../../characters/api.ts';
import { GUESTS, type Guest } from '../../packs/roadtrips/voices.ts';
import { EXAMINER } from '../../play-remix/exam/cast.ts';
import { tripLook as lastingTrip } from '../../play-remix/trip-cast.ts';
import { castLook, namedGender, settledLook } from '../persona.ts';

const PLAIN: Appearance = { seed: 8123, outfit: 'casual', shirt: '#5a6b7d', backpack: false };

function lasting(C: CharactersService | undefined, plain: Appearance, name: string, role: string, given: Appearance['gender'], part?: RegExp) {
  const gender = decideGender({ gender: namedGender(name) ?? given, role, name, seed: `trip:${name}` });
  const cast = (C?.models?.() ?? []).filter((m) => !m.onCall && m.outfit !== 'player' && m.outfit !== 'police' && !/winter/i.test(m.season));
  const look = lastingTrip({ services: { characters: C } }, plain, { role, name, gender }, part);
  const m = look.model || look.identity ? null : pickModel(cast, gender, plain.seed ?? 0, (q) => q.outfit === plain.outfit);
  return castLook(m ? { ...look, model: m.id } : look, { name, gender, role }, C);
}

export const guestLook = (C: CharactersService | undefined, g: Guest) => lasting(C, g.look, g.name, 'tour guest', g.look.gender ?? g.sex, g.part);
export const examinerLook = (C: CharactersService | undefined) => lasting(C, PLAIN, EXAMINER, 'examiner', undefined, /professor/);

export function tripLook(C: CharactersService | undefined, who: string, look: Appearance, rider?: boolean) {
  const name = who === 'examiner' ? EXAMINER : who.startsWith('guest:') ? who.slice(6) : undefined;
  const kept = settledLook(look, name);
  if (kept) return castLook(look, { name, role: look.role }, C);
  if (who === 'examiner') return examinerLook(C);
  const g = name ? GUESTS.find((q) => q.name === name) : undefined;
  return g ? guestLook(C, g) : castLook(look, { name, role: rider ? 'passenger' : 'passer-by' }, C);
}
