import type { Appearance, CharactersService } from '../../../characters/api.ts';
import type { VehicleKind } from '../../../vehicles/api.ts';

export interface Who { name: string; look: Appearance; sex: 'male' | 'female'; role: string;   pick: number;   kept?: boolean }

export const CLUB = 'The Lost & Found Club';
export const CLUB_COLOR = '#ff5fa2';

export const CAST = {
  junie: { name: 'Junie', role: 'president', sex: 'female', pick: 1, look: { seed: 22071, outfit: 'student', backpack: false, shirt: '#e8508f' } },
  arlo: { name: 'Arlo', role: 'treasurer', sex: 'male', pick: 2, look: { seed: 51802, outfit: 'student', backpack: true, shirt: '#3f8f6b' } },
  bea: { name: 'Bea', role: 'head of publicity', sex: 'female', pick: 4, look: { seed: 77310, outfit: 'casual', backpack: false, shirt: '#8a5cd6' } },
  sal: { name: 'Sal', role: 'founding member', sex: 'male', pick: 5, look: { seed: 30944, outfit: 'casual', backpack: true, shirt: '#d9a23a' } },
  chip: { name: 'Chip', role: 'rival', sex: 'male', pick: 8, look: { seed: 64019, outfit: 'casual', backpack: false, shirt: '#2f5fa8' } },
} satisfies Record<string, Who>;
export type WhoId = keyof typeof CAST;

export const GERALD = { name: 'Gerald', kind: 'hatchback' as VehicleKind, color: '#e0457f', room: { riders: 3, prefer: ['veh_car_hatchback_next', 'veh_car_wagon_lifted', 'veh_car_hot_hatch'] } };
export const CHIP_CAR = { name: 'Chip’s SUV', kind: 'suv' as VehicleKind, color: '#e9edf2' };

export const extra = (name: string, seed: number, sex: Who['sex'] = seed % 2 ? 'female' : 'male'): Who => ({ name, sex, pick: seed, role: '', look: { seed, outfit: 'student', backpack: seed % 3 > 0 } });

export type Line = string;
export function parseLine(l: Line): [string, string] {
  const i = l.indexOf(': ');
  return i > 0 && i < 32 ? [l.slice(0, i), l.slice(i + 2)] : ['', l];
}

export function dress(w: Who, chars?: CharactersService): Appearance {
  if (w.kept) return w.look;
  const { shirt, ...plain } = w.look;
  let models = chars?.models?.() ?? [];
  models = models.filter((m) => (m.outfit === 'student' || m.outfit === 'casual') && /^(student|grad_student|casual|visitor|fan)?$/.test(m.occupation ?? '') && (!m.sex || m.sex === w.sex))
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  if (!models.length) return w.look;
  const fit = models.filter((m) => m.backpack === !!w.look.backpack && !/winter/i.test(m.season));
  const pool = fit.length > 3 ? fit : models;
  const m = pool[w.pick % pool.length];
  return { ...plain, outfit: m.outfit, backpack: m.backpack, model: m.id, ...(m.tintable && shirt ? { shirt } : {}) };
}

export const who = (id: WhoId | Who): Who => (typeof id === 'string' ? CAST[id] : id);
