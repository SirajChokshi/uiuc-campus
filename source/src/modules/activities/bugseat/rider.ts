import { placeGender, roleGender, type Appearance, type Gender } from '../../characters/api.ts';
import { keepLook, genderLook, houseRole, issue, namedGender } from '../play-uniforms/gender.ts';
import type { Stamped } from '../persona.ts';

export const FARE = 'taxi passenger';

export function fareLook(look: Appearance, who: string, place?: string): Stamped {
  const house = houseRole(place), g = house ? roleGender(house) : null, named = namedGender(who);
  const role = house && (!named || named === g) ? house : look.role && (!named || (roleGender(look.role) ?? named) === named) ? look.role : FARE;
  return issue(look.identity ? keepLook({ ...look, role }, role, undefined, who) : genderLook({ ...look, role }, { role, name: who }));
}

export function fareFits(gender: Gender, place?: string) {
  const g = placeGender(place);
  return !g || g === gender;
}
