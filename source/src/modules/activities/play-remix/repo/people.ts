import { type Appearance, type CharactersService, firstName, type Gender, genderHash, nameFor, roleGender, type Recurring } from '../../../characters/api.ts';
import { roleAmong } from '../../persona.ts';
import { attendant } from '../../packs/garage/staff.ts';
import type { Lot } from '../../packs/garage/lots.ts';
import { castGender, type CastLook, castLook, drawNamed, groupOf, groupRole, keepLook, type Namer, namesLeft, recurringLook } from '../persona.ts';
import type { Client, FolkOpts, Offer } from './contract.ts';

export const OWNERS = ['Maya', 'Theo', 'Priya', 'Omar', 'Grace'];
export const ownerNamer: Namer = (g, s, used) => firstName(g, s, OWNERS.filter((n) => !used.has(n)));
const TROUPE: Recurring[] = [];
for (let i = 0, used = new Set<string>(); namesLeft(ownerNamer, used); i++) {
  const { name, gender } = drawNamed(ownerNamer, 0, { role: 'owner', seed: i }, used);
  used.add(name);
  TROUPE.push({ name, id: `garage:${name}`, gender, backpack: true, role: 'owner' });
}

export const houseRole = (role: string, place?: string) => groupRole(role, groupOf(place, false));
export const houseGender = (place?: string) => roleGender(houseRole('owner', place));

export function owner(name: string, plain: Appearance, place?: string): Client {
  const look = castLook(plain, { role: houseRole('owner', place), name });
  const fixed = nameFor(look.gender, look.seed ?? 0, name, OWNERS);
  return { name: fixed, whose: `${fixed}’s`, look };
}

export function ownerLook(c: Client, place: string, C?: CharactersService): CastLook {
  const look = keepLook(c.look, { role: 'owner', name: c.name, group: groupOf(place, false) }, C);
  return recurringLook(C, { name: c.name, id: `garage:${c.name}`, gender: look.gender, backpack: true }, look, look.role, TROUPE);
}

export const attendantLook = (lot: Lot, C?: CharactersService): CastLook => keepLook(attendant(lot, C), { role: 'garage attendant' }, C);

export const friendGender = (name: string, place?: string): Gender => castGender({ role: houseRole('friend', place), name, seed: name });
export const drawFriend = (namer: Namer, r: number, place?: string, used?: ReadonlySet<string>, role = 'friend') => drawNamed(namer, r, { role: houseRole(role, place) }, used);
export const friendLook = (name?: string, place?: string, role = 'friend', seed?: number, gender?: Gender): CastLook => {
  const r = houseRole(role, place);
  return castLook({ seed: name ? genderHash(name) % 100000 : seed ?? 0 }, { role: r, name, gender: gender ?? (name ? castGender({ role: r, name, seed: name }) : undefined) });
};

export function folkLook(o: FolkOpts, fallback: Appearance, C?: CharactersService): CastLook {
  const role = o.look?.role || o.who?.role || (o.role === 'extra' ? 'bystander' : o.role === 'ally' ? 'friend' : 'owner');
  if (o.who) return recurringLook(C, { ...o.who, role: roleAmong(o.who.role, role) }, o.look ?? fallback, role);
  const plain = { ...fallback, ...o.look };
  if (o.look && o.look.seed === undefined) plain.seed = fallback.seed;
  if (!o.name) return keepLook(plain, { role }, C);
  return keepLook(plain, { role, name: o.name, gender: o.look?.gender ?? castGender({ role, name: o.name, seed: o.name }) }, C);
}

export const driverOf = (name: string, role = 'rival driver', gender?: Gender): CastLook => castLook({ seed: genderHash(name) % 100000, outfit: 'casual', backpack: false }, { role, name, gender, seed: name });

export function recastOffer(o: Offer) {
  const c = o.client, look = keepLook(c.look, { role: 'owner', name: c.name, group: groupOf(o.place.name, false) });
  const name = nameFor(look.gender, look.seed ?? 0, c.name, OWNERS);
  if (name !== c.name) {
    const swap = (t: string) => t.replace(new RegExp(`\\b${c.name}\\b`, 'g'), name);
    o.intro = swap(o.intro); o.handover = swap(o.handover); o.title = swap(o.title);
    if (o.goal) o.goal = swap(o.goal);
  }
  o.client = { name, whose: `${name}’s`, look };
  return o;
}
