import type { indoorProfile, IndoorProfile } from '../model.ts';

const DESKS: Record<string, string> = { circulation_desk: 'library', nurse_station: 'clinic', pharmacy_counter: 'pharmacy', checkout: 'shop' };
const EATERY = /restaurant|fast_food|cafe|dining|^bar$/;
const HOME = /apartment|residen|^dorm$|house|hotel|mixed_use/;
const NOT_HOME = /(back|front)[- ]of[- ](the[- ])?house|(brew|steak|coffee|chop|road|cook|bake|tap|smoke)house|homework|home[- ]?made/gi;

export function roomProfile(profile: typeof indoorProfile, surveyed: string | undefined, room: string, interior: string, building: string, name: string, area: number): IndoorProfile {
  const desk = room === 'counter' && surveyed && Object.hasOwn(DESKS, surveyed) && !(surveyed === 'checkout' && EATERY.test(interior)) ? DESKS[surveyed] : room;
  let s = name.replace(/mechanical engineering|plant (biology|sciences?)|food science/gi, ' ');
  if (s !== name) s = s.replace(/\bbar\b/gi, ' ');
  if (/kitchen|dining/.test(room)) s = s.replace(NOT_HOME, ' ');
  if (HOME.test(interior) || HOME.test(building) || interior === 'bar') s = s.replace(/(?<!(ball|tennis|squash|food) )\bcourt\b|stadium view/gi, ' ');
  return profile(desk, interior, building, s, area);
}
