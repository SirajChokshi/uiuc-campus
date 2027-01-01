import type { VehicleKind } from '../../vehicles/api.ts';

export interface Range {
  idle: number;
  easy: number; hard: number;
  roll: number;
  top: number;
}

export const RANGES = {
  road_sedan: { idle: 830, easy: 2500, hard: 3250, roll: 1900, top: 3500 },
  road_sports: { idle: 700, easy: 3900, hard: 4850, roll: 3100, top: 5150 },
  road_pickup: { idle: 855, easy: 2000, hard: 2600, roll: 1500, top: 2800 },
  road_van: { idle: 840, easy: 2400, hard: 3100, roll: 1750, top: 3300 },
  road_truck: { idle: 650, easy: 1450, hard: 1800, roll: 1100, top: 1900 },
} satisfies Record<string, Range>;
export type Family = keyof typeof RANGES;
export const FAMILIES = Object.keys(RANGES) as Family[];

export interface Tune {
  family: Family;
  shares: Family[];
  range: Range;
  gain: number;
  effort: number;
  sport: number;
  cut: number;
  shut: number; open: number;
  knock: number;
  pitch: number;
  heft?: number;
}

const tune = (family: Family, o: Partial<Tune> = {}): Tune => ({
  family, shares: [], range: RANGES[family], gain: 1, effort: 0.8, sport: 0.3, cut: 0.32, shut: 800, open: 3400, knock: 0, pitch: 1, ...o,
});
const lively = (family: Family, o: Partial<Tune> = {}) => tune(family, { gain: 1.2, effort: 1, sport: 1, cut: 0.16, shut: 1300, open: 6000, knock: 0.5, ...o });

const work = (family: Family, o: Partial<Tune> = {}) => tune(family, { gain: 0.95, effort: 0.85, sport: 0.2, cut: 0.38, shut: 900, open: 3600, ...o });

export const TUNES: Partial<Record<VehicleKind, Tune>> = {
  sedan: tune('road_sedan', { gain: 0.75, effort: 0.85, open: 3800 }),
  taxi: tune('road_sedan', { gain: 0.75, open: 3300 }),
  hatchback: tune('road_sedan', { gain: 0.8, effort: 0.9, sport: 0.5, cut: 0.26, open: 4400, pitch: 1.04 }),
  suv: tune('road_sedan', { gain: 0.8, cut: 0.36, pitch: 0.93 }),
  van: work('road_van', { shares: ['road_sedan'], gain: 0.9, effort: 0.8, open: 3000 }),
  ambulance: work('road_van', { gain: 1.05, effort: 0.9, open: 3400, pitch: 0.96 }),
  sports: lively('road_sports'),
  police: lively('road_sports', { gain: 1.1, effort: 0.9, sport: 0.7, cut: 0.22, open: 4500, knock: 0 }),
  pickup: work('road_pickup', { shares: ['road_sedan', 'road_sports'], gain: 0.9, effort: 0.95, sport: 0.35, cut: 0.32, open: 3800 }),
  truck: work('road_truck', { gain: 1.2, cut: 0.5, open: 4200 }),
  firetruck: work('road_truck', { gain: 1.25, effort: 0.95, sport: 0.35, cut: 0.45, open: 4800 }),
  bus: work('road_truck', { gain: 1.15, sport: 0.15, cut: 0.5, open: 3600, pitch: 1.04 }),
};
export const tuneOf = (kind: string): Tune | null => (Object.hasOwn(TUNES, kind) ? TUNES[kind as VehicleKind]! : null);
