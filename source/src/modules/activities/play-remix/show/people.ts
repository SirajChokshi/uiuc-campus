import { genderHash, type CharactersService, type Gender } from '../../../characters/api.ts';
import { castLook, groupOf, recurringLook, type CastAsk, type CastLook } from '../persona.ts';
import type { Brief, Rival } from './briefs.ts';

export const crowdAsk = (b: Brief, place: string): CastAsk => ({ role: 'onlooker', group: groupOf(place, false) ?? groupOf(b.crowd, true) });

export function crowdOf(b: Brief, place: string, n: number): { gender: Gender; role: string }[] {
  const ask = crowdAsk(b, place);
  return Array.from({ length: n }, (_, i) => {
    const { gender, role } = castLook({ seed: genderHash(`${place}:${i}`) % 100000 }, ask);
    return { gender, role };
  });
}

export const rivalDriver = (r: Rival, C?: CharactersService): CastLook => {
  const look = castLook({ seed: genderHash(r.name) % 100000, outfit: 'casual', shirt: r.color, backpack: false }, { role: 'rival driver', name: r.name });
  return recurringLook(C, { name: r.name, id: `show:${r.id}`, gender: look.gender, shirt: r.color, backpack: false }, look, look.role);
};
