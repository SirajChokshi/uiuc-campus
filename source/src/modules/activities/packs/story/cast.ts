import { decideGender, nameFits, nameGender, pickModel, roleGender, type Appearance, type CharactersService, type Gender, type Recurring } from '../../../characters/api.ts';
import { lasting } from '../../missions/regulars.ts';
import { personaFor, recurring } from '../../persona.ts';
import { castAs, givenFor, keepNamesake, knownOf, roleFor, storyId, type Cast } from '../../play-story/people.ts';
import type { VehicleKind } from '../../../vehicles/api.ts';

export interface Who { name: string; look: Appearance; gender?: Gender;   sex?: Gender; role: string;   pick: number;   kept?: boolean }

const seedOf = (name: string, seed?: number) => (nameGender(name) ? name : seed);

function member(name: string, pick: number, role: string, look: Appearance, gender?: Gender): Who & { gender: Gender; sex: Gender } {
  const cast = castAs(look, { name, role: role || knownOf(name, look)?.role || 'student', gender, seed: seedOf(name, look.seed) });
  return { name, role, gender: cast.gender, sex: cast.gender, pick, look: cast };
}

export const CLUB = 'The Lost & Found Club';
export const CLUB_COLOR = '#ff5fa2';

export const CAST = {
  junie: member('Junie', 1, 'president', { seed: 22071, outfit: 'student', backpack: false, shirt: '#e8508f' }),
  arlo: member('Arlo', 2, 'treasurer', { seed: 51802, outfit: 'student', backpack: true, shirt: '#3f8f6b' }),
  bea: member('Bea', 4, 'head of publicity', { seed: 77310, outfit: 'casual', backpack: false, shirt: '#8a5cd6' }),
  sal: member('Sal', 5, 'founding member', { seed: 30944, outfit: 'casual', backpack: true, shirt: '#d9a23a' }),
  chip: member('Chip', 8, 'rival', { seed: 64019, outfit: 'casual', backpack: false, shirt: '#2f5fa8' }),
} satisfies Record<string, Who>;
export type WhoId = keyof typeof CAST;

export const GERALD = { name: 'Gerald', kind: 'hatchback' as VehicleKind, color: '#e0457f', room: { riders: 3, prefer: ['veh_car_hatchback_next', 'veh_car_wagon_lifted', 'veh_car_hot_hatch'] } };
export const CHIP_CAR = { name: 'Chip’s SUV', kind: 'suv' as VehicleKind, color: '#e9edf2' };

export function extra(name: string, seed: number, gender?: Gender, role = ''): Who & { gender: Gender; sex: Gender } {
  const look: Appearance = { seed, outfit: 'student', backpack: seed % 3 > 0 }, part = roleFor(look, { name, role: role || knownOf(name, look)?.role || 'student' });
  const decided = decideGender({ name, role: part, gender: givenFor(look, { name, gender }), seed: seedOf(name, seed) });
  const called = !knownOf(name, look) && !nameFits(name, decided) ? personaFor({ gender: decided, role: part, name, seed }).name : name;
  return member(called, seed, role, look, decided);
}

export type Line = string;
export function parseLine(l: Line): [string, string] {
  const i = l.indexOf(': ');
  return i > 0 && i < 32 ? [l.slice(0, i), l.slice(i + 2)] : ['', l];
}

export function dress(w: Who, chars?: CharactersService): Appearance {
  const look = castAs(w.look, { name: w.name, role: w.role || w.look.role, gender: w.gender ?? w.sex, seed: seedOf(w.name, w.look.seed) }, chars);
  if (w.kept) return look;
  const plain = dressed(w, look, chars), id = storyId(w.name, w.look), crew = TROUPE.find((t) => t.id === id);
  const who = crew && !roleGender(look.role) ? crew : lastingOf(id, w.name, look);
  const out = lasting(chars, who, plain, TROUPE);
  keepNamesake(w.name, w.look, out);
  return castAs(out, { name: w.name, role: look.role, gender: look.gender }, chars);
}

const lastingOf = (id: string, name: string, look: Cast): Recurring => recurring({
  name, id, gender: look.gender, role: look.role, outfit: look.outfit === 'player' ? 'casual' : look.outfit, shirt: look.shirt, backpack: look.backpack,
});
const TROUPE = Object.values(CAST).map((w) => lastingOf(storyId(w.name), w.name, w.look as Cast));

function dressed(w: Who, look: Cast, chars?: CharactersService): Cast {
  const { shirt, ...plain } = look;
  const models = (chars?.models?.() ?? []).filter((m) => (m.outfit === 'student' || m.outfit === 'casual') && /^(student|grad_student|casual|visitor|fan)?$/.test(m.occupation ?? ''))
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  const m = roleGender(look.role) ? null : pickModel(models, look.gender, `${w.name}:${w.pick}`, (q) => q.backpack === !!look.backpack && !/winter/i.test(q.season));
  if (!m) return { ...look, gender: look.gender, role: look.role };
  return { ...plain, outfit: m.outfit, backpack: m.backpack, model: m.id, gender: look.gender, role: look.role, ...(m.tintable && shirt ? { shirt } : {}) };
}

export const who = (id: WhoId | Who): Who => (typeof id === 'string' ? CAST[id] : id);
