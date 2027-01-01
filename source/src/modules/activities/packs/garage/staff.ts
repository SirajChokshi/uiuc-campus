import { decideGender, genderDraw, personaOf, pickOfGender, roleGender, type Appearance, type CharactersService, type Recurring } from '../../../characters/api.ts';
import { rngFrom } from '../../sites.ts';
import { castLook, keptGender, namedGender, part, person, roleAt, type Look, type Part } from '../jobs/people.ts';
import type { Lot } from './lots.ts';

const desk = (id: string, name: string, gender?: Part['gender']): Recurring => ({ name, id, gender, outfit: 'staff', jobs: ['mechanic', 'worker'] });

export function attendant(lot: Pick<Lot, 'id'>, C?: CharactersService): Look {
  const id = `garage:${lot.id}`, plain: Appearance = { seed: Math.floor(rngFrom(lot.id)() * 1e6), outfit: 'staff', occupation: 'worker' };
  const { name, look } = person(plain, { gender: keptGender(C, id), role: 'mechanic', seed: id });
  return castLook(C, part(desk(id, name, look.gender), look.role), look);
}

const NAMES = ['Maya', 'Theo', 'Priya', 'Omar', 'Grace', 'Riley'];
export const OWNERS: readonly Part[] = NAMES.map((name) => part({ name: personaOf({ name, role: 'classmate', seed: `garage:${name}`, names: NAMES }).name, id: `garage:${name}`, backpack: true }, 'classmate'));

function ownerPart(name: string, place?: string, C?: CharactersService): Part {
  const o: Recurring = OWNERS.find((k) => k.name === name) ?? { name, id: `garage:${name}`, backpack: true };
  const role = roleAt('classmate', place), id = o.id!, unisex = !namedGender(name);
  if (unisex && roleGender(role)) return part({ ...o, id: `${id}:${roleGender(role)}`, gender: undefined }, role);
  return part(unisex ? { ...o, gender: keptGender(C, id) ?? undefined } : o, role);
}

export function ownerAt(place: string, seed: number): Part {
  const gender = decideGender({ role: roleAt('classmate', place), seed });
  return pickOfGender(OWNERS.map((o) => ownerPart(o.name, place)), gender, genderDraw(seed, 'owner'))!;
}

export const ownerName = (name: string, place?: string) => ownerPart(name, place).name;

export const ownerLook = (name: string, plain: Appearance, C?: CharactersService, place?: string): Look => {
  const who = ownerPart(name, place, C);
  return castLook(C, who, plain, OWNERS.map((o) => (o.name === who.name ? who : o)));
};
