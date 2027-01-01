import { genderHash, type CharactersService } from '../../../characters/api.ts';
import type { Route } from '../../packs/roadtrips/routes.ts';
import type { TripWorld } from '../../play-world/trips/cast.ts';
import { castOf, laidOut } from '../../play-world/trips/exam.ts';
import { kit } from '../../plan.ts';
import { castLook, type CastLook, drawing, keepLook, recurringLook } from '../persona.ts';
import { tripPerson } from '../trip-cast.ts';
import type { Tale } from './cast.ts';
import type { Spot } from './layout.ts';

const ROLES: Record<string, string> = { 'Coach Lou': 'coach', 'Prof. Lin': 'professor', Mover: 'mover', Courier: 'courier', 'The Squad': 'club member', 'Mrs. Okafor': 'wife' };
const roleOf = (who: string) => ROLES[who] ?? 'student';

export const taleLook = (tale: Tale, plain: Parameters<typeof castLook>[0] = {}, C?: CharactersService): CastLook => {
  const look = castLook(plain, { role: roleOf(tale.who), name: tale.who, gender: tale.gender, seed: tale.who }, C);
  return recurringLook(C, { name: tale.who, id: `exam:${tale.who}`, gender: look.gender }, look, look.role);
};

export function taleDriver(tale: Tale, spot: Spot): CastLook {
  if (spot.id === 'chase') return castLook({ seed: genderHash(tale.who) % 100000, outfit: 'casual', backpack: false }, { role: 'thief', gender: tale.driver, seed: `${tale.who} thief` });
  return taleLook(tale, { seed: genderHash(tale.who) % 100000, outfit: 'casual', backpack: false });
}

export function examWorldOf(make: () => TripWorld, r: Route, spots: Spot[], order: readonly { id: string; tale: Tale }[]) {
  const tw = drawing(kit, () => ({ role: 'student' }), make);
  const by = new Map<string, Tale>();
  for (const spot of laidOut(tw, spots)) {
    const tale = order.find((q) => q.id === spot.id)?.tale, c = castOf(r, spot);
    if (tale && c) by.set(c.who, tale);
  }
  const soon = tw.personSoon.bind(tw);
  tw.personSoon = (id, who, w) => {
    const tale = by.get(who);
    soon(id, who, { ...w, look: tale ? taleLook(tale, w.look, tw.ctx.services.characters) : keepLook(w.look, { role: 'bystander' }, tw.ctx.services.characters) });
  };
  return castExam(tw, r, spots, order);
}

export function castExam(tw: TripWorld, r: Route, spots: Spot[], order: readonly { id: string; tale: Tale }[]) {
  for (const spot of laidOut(tw, spots)) {
    const tale = order.find((q) => q.id === spot.id)?.tale, c = castOf(r, spot);
    if (!tale || !c) continue;
    const look = taleLook(tale, c.w.look, tw.ctx.services.characters);
    if (tw.pending(c.who) || tw.travelling) { tw.forget(c.who); tw.personSoon(c.who, c.who, { ...c.w, look }); continue; }
    const m = tripPerson(tw, c.who, c.who, { ...c.w, look }, { role: look.role, name: tale.who });
    if (m) tw.dismiss(m.f, { stay: true, pose: 'idle' });
  }
  return tw;
}
