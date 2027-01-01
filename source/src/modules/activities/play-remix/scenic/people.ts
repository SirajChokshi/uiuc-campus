import { GUESTS as ALL, type Guest } from '../../packs/roadtrips/voices.ts';
import { castLook } from '../persona.ts';

const cast = new Map<Guest, Guest>();

export function castGuest(g: Guest): Guest {
  if (g.look.gender && g.look.role && g.look.gender === g.sex) return g;
  let c = cast.get(g);
  if (!c) {
    const look = castLook({ ...g.look, sex: g.sex }, { role: 'tour guest', name: g.name });
    cast.set(g, (c = { ...g, sex: look.gender, look }));
  }
  return c;
}

export const GUESTS: Guest[] = ALL.map(castGuest);

export function castOuting<T extends { guest: Guest; partner: Guest | null }>(o: T): T {
  o.guest = castGuest(o.guest);
  if (o.partner) o.partner = castGuest(o.partner);
  return o;
}
