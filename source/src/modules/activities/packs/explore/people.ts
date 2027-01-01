import { personaOf, roleGender, type Appearance, type CharactersService } from '../../../characters/api.ts';
import { roleAmong } from '../../persona.ts';
import { castLook, part, restore, type Look, type Part } from '../jobs/people.ts';

const host = (name: string, role: string, plain: Appearance, id = `explore:${name}`, age?: Part['age']) => {
  const who = part({ name, id, outfit: plain.outfit === 'player' ? 'casual' : plain.outfit, backpack: plain.backpack, age }, role);
  return { name: who.name, who, plain, look: castLook(undefined, who, plain) };
};

export const HOSTS = {
  guide: host('Renata', 'tour organizer', { seed: 4100, outfit: 'staff' }, 'explore:Renata', 'adult'),
  compass: host('Mikko', 'orienteering coach', { seed: 7781, outfit: 'athlete' }, 'orient-Mikko'),
  lantern: host('Luz', 'lantern walk host', { seed: 6120, outfit: 'casual', backpack: false }),
  hunt: host('Odette', 'scavenger hunt host', { seed: 3121, outfit: 'casual', backpack: true }, 'orient-Odette'),
};

const VISITORS = ['Walter', 'Ifeoma', 'Gus', 'Mei'];
export const PARTY = VISITORS.map((name, k) => host(personaOf({ name, role: 'visitor', seed: 4101 + k, names: VISITORS }).name, 'visitor', { seed: 4101 + k * 4, outfit: 'casual' }, `explore:${name}`, 'adult'));
const TOUR = [HOSTS.guide.who, ...PARTY.map((p) => p.who)];
const KNOWN = new Map([...Object.values(HOSTS), ...PARTY].map((p) => [p.name, p]));

export function met(name: string, look: Appearance, C?: CharactersService): { name: string; look: Look } {
  const k = KNOWN.get(name);
  if (k && Math.abs((look.seed ?? 0) - (k.plain.seed ?? 0)) < 10 && (roleGender(look.role) ?? k.who.gender) === k.who.gender) return { name: k.who.name, look: castLook(C, k.who, k.plain, TOUR.includes(k.who) ? TOUR : undefined) };
  return restore(look, { name, role: roleAmong(look.role, look.occupation) ?? 'visitor' }, C);
}
