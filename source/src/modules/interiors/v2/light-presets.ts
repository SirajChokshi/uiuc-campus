

import type { Lamp } from '../character.ts';
import type { Kind } from '../kinds.ts';
import type { PRoom } from '../plan.ts';

export interface LightPreset {
    kelvin: number;
    level: number;
    exposure: number;
    floor: number; ceiling: number;
    pool: number;
    least: number;
    daylight: number;
    ease: number;
    sun: number;
    direction: number;
    shade: number;
    fixture: Lamp; spacing: number;
    accent: 'seating' | 'desk' | 'counter' | 'none';
}

export interface Accent { x: number; z: number;   radius?: number;   strength?: number }

type Row = [kelvin: number, level: number, exposure: number, floor: number, ceiling: number, pool: number, least: number, daylight: number, ease: number, sun: number, direction: number, shade: number, fixture: Lamp, spacing: number, accent: LightPreset['accent']];
const P = ([kelvin, level, exposure, floor, ceiling, pool, least, daylight, ease, sun, direction, shade, fixture, spacing, accent]: Row): LightPreset =>
  ({ kelvin, level, exposure, floor, ceiling, pool, least, daylight, ease, sun, direction, shade, fixture, spacing, accent });

export const LIGHT_PRESETS = {
  office:    P([4000, 1.05, 0.92, 0.86, 0.95, 0.6,  0.72, 1.3,  0.4,  1,    0.8,  0.6,  'troffer',   3.2, 'desk']),
  classroom: P([4300, 1.08, 0.9,  0.84, 0.95, 0.5,  0.78, 1.2,  0.3,  0.8,  0.7,  0.75, 'troffer',   3.2, 'none']),
  living:    P([3200, 1.05, 0.95, 0.88, 0.95, 0.8,  0.68, 1.4,  0.45, 1,    1,    0.6,  'recessed',  3.6, 'seating']),
  lobby:     P([3500, 1.08, 0.93, 0.85, 0.95, 0.8,  0.7,  1.2,  0.35, 1,    0.9,  0.6,  'drum',      5,   'seating']),
  bedroom:   P([3000, 1.02, 0.95, 0.88, 0.95, 0.8,  0.68, 1.4,  0.45, 1,    1,    0.6,  'recessed',  4,   'desk']),
  kitchen:   P([3600, 1.08, 0.92, 0.86, 0.95, 0.6,  0.75, 1.2,  0.35, 1,    0.8,  0.55, 'can',       2.6, 'counter']),
  bath:      P([3800, 1.08, 0.9,  0.86, 0.95, 0.5,  0.78, 1,    0.25, 0.6,  0.6,  0.5,  'can',       2.6, 'none']),
  corridor:  P([3800, 1.08, 0.93, 0.86, 0.95, 0.65, 0.78, 1.1,  0.25, 0.8,  0.6,  0.5,  'recessed',  4,   'none']),
  meeting:   P([3800, 1.05, 0.92, 0.86, 0.95, 0.65, 0.72, 1.3,  0.4,  1,    0.8,  0.7,  'linear',    4,   'seating']),
  lounge:    P([3000, 1.02, 0.95, 0.88, 0.92, 0.9,  0.65, 1.3,  0.4,  1,    1,    0.6,  'pendant',   4,   'seating']),
  dining:    P([3000, 1.02, 0.95, 0.88, 0.92, 0.9,  0.65, 1.2,  0.35, 0.9,  0.9,  0.7,  'pendant',   3.6, 'seating']),
  library:   P([3400, 1.05, 0.93, 0.86, 0.95, 0.7,  0.7,  1.3,  0.4,  1,    0.9,  0.7,  'linear',    4,   'desk']),
  worship:   P([3000, 1.02, 0.95, 0.88, 0.9,  0.8,  0.68, 1.3,  0.4,  1,    1,    0.65, 'chandelier', 6,  'none']),
  shop:      P([4000, 1.1,  0.93, 0.86, 0.95, 0.55, 0.78, 1.1,  0.25, 0.8,  0.7,  0.6,  'track',     4.5, 'counter']),
  clinical:  P([4500, 1.1,  0.88, 0.82, 0.95, 0.45, 0.8,  1.1,  0.25, 0.7,  0.6,  0.6,  'troffer',   3.2, 'none']),
  sport:     P([4300, 1.1,  0.92, 0.86, 0.92, 0.5,  0.78, 1.1,  0.25, 0.7,  0.6,  0.55, 'strip',     4.5, 'none']),
  utility:   P([4300, 1.1,  0.93, 0.86, 0.92, 0.6,  0.75, 1,    0.25, 0.7,  0.7,  0.6,  'strip',     4.5, 'none']),
  moody:     P([2700, 0.98, 1,    0.95, 0.95, 0.7,  0.75, 0.8,  0.15, 0,    0.7,  0.5,  'pendant',   4.5, 'seating']),
} satisfies Record<string, LightPreset>;
export type PresetName = keyof typeof LIGHT_PRESETS;

const BY_KIND: Record<Kind, PresetName> = {
  office: 'office', open_office: 'office', bank: 'office', mailroom: 'office',
  classroom: 'classroom', lecture: 'classroom', computer_lab: 'classroom', studio: 'classroom',
  living: 'living', apartment: 'living', hall: 'living', dining_room: 'living',
  bedroom: 'bedroom', dorm: 'bedroom', kitchen: 'kitchen', bathroom: 'bath', restroom: 'bath', laundry: 'bath',
  lobby: 'lobby', concourse: 'lobby', corridor: 'corridor', stairs: 'corridor', elevator: 'corridor',
  meeting: 'meeting', lounge: 'lounge', game_room: 'lounge', music: 'lounge', ballroom: 'lounge',
  cafe: 'dining', restaurant: 'dining', dining: 'dining', library: 'library', worship: 'worship',
  shop: 'shop', salon: 'shop', counter: 'shop', gallery: 'shop',
  lab: 'clinical', clinic: 'clinical', kitchen_pro: 'clinical',
  gym: 'sport', fitness: 'sport', locker: 'sport', stands: 'sport',
  storage: 'utility', workshop: 'utility', garage: 'utility', mechanical: 'utility', reserved: 'utility',
  bar: 'moody', theater: 'moody',
};

export const presetFor = (kind: Kind): LightPreset => LIGHT_PRESETS[BY_KIND[kind] ?? 'office'];

export interface RoomLight { preset: LightPreset; accents: Accent[] }
const chosen = new WeakMap<PRoom, RoomLight>();

export function useLight(r: PRoom, preset: PresetName | LightPreset, more: Partial<LightPreset> & { accents?: Accent[] } = {}): RoomLight {
  const { accents = [], ...over } = more;
  const got = { preset: { ...(typeof preset === 'string' ? LIGHT_PRESETS[preset] : preset), ...over }, accents };
  chosen.set(r, got);
  return got;
}
export const chosenLight = (r: PRoom) => chosen.get(r);

export function kelvinTone(kelvin: number): [number, number, number] {
  const w = Math.min(1.2, Math.max(0, (5600 - kelvin) / 2900));
  const raw = [1, 0.93 - w * 0.13, 0.86 - w * 0.3];
  const k = 0.9 / (0.2126 * raw[0] + 0.7152 * raw[1] + 0.0722 * raw[2]);
  return [raw[0] * k, raw[1] * k, raw[2] * k];
}
