import type { Appearance, CharactersService, Gender } from '../../../characters/api.ts';
import { CAST, CHIP_CAR, dress, who as castOf, type Who, type WhoId } from '../../packs/story/cast.ts';
import { storyLook } from '../../play-remix/story-cast.ts';
import { castGender, castLook, castName, castRole, driverOf, seatDriver } from '../persona.ts';

export function storyCast(C: CharactersService | undefined, c: WhoId | Who, places?: readonly string[]): Who & { gender: Gender } {
  const w = castOf(c), club = Object.values(CAST).some((m) => m.name === w.name);
  const role = castRole({ role: w.look.role || w.role || 'extra', name: w.name, places: club ? undefined : places }, w.look);
  const gender = castGender({ name: w.name, role, gender: w.gender ?? w.look.gender, sex: w.sex, seed: w.look.seed });
  const asked = { ...w, gender, sex: gender, look: castLook({ ...w.look, role }, { name: w.name, gender, role }, C) };
  const look = castLook(club ? dress(asked, C) : storyLook(asked, C, role).look, { name: w.name, gender, role }, C);
  return { ...w, name: castName(w.name, look), sex: look.gender, gender: look.gender, look, kept: true };
}

export function storyDriver(C: CharactersService | undefined, v: { id: number }, r: { owner?: WhoId | Who; name: string }, shown?: Appearance) {
  const o = r.owner ?? (r === CHIP_CAR ? 'chip' : undefined);
  if (!o) return driverOf(C, v, { seed: v.id * 7919, outfit: 'casual', backpack: false });
  const w = storyCast(C, o);
  return seatDriver(C, v, shown ?? w.look, { name: w.name, gender: w.gender, role: w.look.role });
}
