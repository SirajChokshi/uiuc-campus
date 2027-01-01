import type { VehicleKind } from '../api.ts';
import type { HitKind } from './api.ts';
import { clamp } from './core.ts';

export interface Place {
  along: number; across: number;
  lengthwise?: number;
  brought?: number;
  pace?: number;
}

interface Worth {
  from: number;
  usual: number; worth: number;
  most: number;
}

export const WORTH: Record<HitKind, Worth> = {
  rear: { from: 3, usual: 7, worth: 0.055, most: 0.09 },
  side: { from: 2.2, usual: 4, worth: 0.17, most: 0.22 },
  tbone: { from: 4, usual: 11, worth: 0.22, most: 0.28 },
  headon: { from: 4, usual: 12, worth: 0.1, most: 0.16 },
  pit: { from: 0, usual: 6, worth: 0.42, most: 0.5 },
};

const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

function spot(kind: HitKind, p: Place) {
  const off = Math.abs(p.across), along = p.along, length = p.lengthwise ?? 0, brought = p.brought ?? 1;
  switch (kind) {
    case 'rear': return 0.8 + 0.6 * smooth(0.4, 1.2, off);
    case 'side': {

      return (0.9 + 0.25 * smooth(0.3, 0.9, Math.abs(along)) + (along > 0.3 ? 0.1 : 0)) * (1 - 0.5 * smooth(1.4, 1.9, Math.abs(along)));
    }
    case 'tbone': return (1.15 - 0.35 * smooth(0.3, 1.1, Math.abs(along))) * (0.5 + 0.5 * smooth(0.2, 0.6, brought));
    case 'headon': return (1 - 0.3 * smooth(0.6, 1.6, off)) * (0.5 + 0.5 * smooth(0.3, 0.8, p.lengthwise ?? 1));
    case 'pit': return 1;
    default: { const never: never = kind; return never; }
  }
}

export function cost(kind: HitKind, speed: number, place?: Place) {
  const w = WORTH[kind];
  if (kind === 'pit') return Math.min(w.most, w.worth * clamp(0.85 + 0.15 * (speed / w.usual), 0.85, 1.25));
  if (!(speed >= w.from)) return 0;
  const k = speed < w.usual ? 0.35 + 0.65 * ((speed - w.from) / (w.usual - w.from)) ** 1.2 : 1 + (0.8 * (speed - w.usual)) / w.usual;
  let d = Math.min(w.most, w.worth * k);
  if (!place) return d;
  d = Math.min(w.most * 1.1, d * spot(kind, place));
  const bump = bumpShare(kind, place);
  if (bump > 0) d += (Math.min(d, cost('rear', Math.max(speed, WORTH.rear.from)) * 1.3) - d) * bump;
  return d * (0.4 + 0.6 * smooth(5, 11, place.pace ?? 20));
}

export function bumpShare(kind: HitKind, p: Place) {
  return kind === 'side' && Math.abs(p.along) > 1.2 ? smooth(0.5, 0.85, p.lengthwise ?? 0) : 0;
}

export function crashCost(force: number, otherCar: boolean) {
  const f = otherCar ? force * 0.7 : force;
  return f < 6 ? 0 : Math.min(0.14, 0.025 + (f - 6) * 0.008);
}

const BULK: Partial<Record<VehicleKind, number>> = { hatchback: 0.85, sports: 0.95, suv: 1.25, pickup: 1.35, van: 1.4, police: 1.15, ambulance: 2.2, truck: 4, bus: 6, firetruck: 8, bike: 0.1, scooter: 0.1 };
export const MOST = 0.3;
export const heft = (by: VehicleKind, target: VehicleKind) => clamp(Math.pow((BULK[by] ?? 1) / (BULK[target] ?? 1), 0.5), 0.6, 1.4);


export const FAIR = {
  share: 0.55, most: 0.12,
  flurry: 0.2, refill: 0.025,
  stand: 0.12, grace: 5,
};

export interface Fair { left: number; at: number; until: number; stood: boolean }
export const fair = (): Fair => ({ left: FAIR.flurry, at: 0, until: -1, stood: false });

export function fairly(f: Fair, amount: number, integrity: number, t: number) {
  f.left = Math.min(FAIR.flurry, f.left + Math.max(0, t - f.at) * FAIR.refill); f.at = t;
  let d = Math.min(FAIR.most, amount * FAIR.share);
  if (d > f.left) d = f.left + (d - f.left) * 0.25;
  f.left = Math.max(0, f.left - d);
  if (!f.stood && integrity - d < FAIR.stand) { f.stood = true; f.until = t + FAIR.grace; return Math.max(0, integrity - FAIR.stand); }
  if (t < f.until) return Math.max(0, Math.min(d, integrity - FAIR.stand / 2));
  return d;
}
