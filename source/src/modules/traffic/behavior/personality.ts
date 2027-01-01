import type { VehicleKind } from '../../vehicles/api.ts';
import { clamp } from '../path.ts';

import type { Personality } from '../api.ts';
export type { Personality };

export interface Traits {
  kind: Personality;
  pace: number;
  nerve: number;
  acc: number;
  dec: number;
  headway: number;
  gap: number;
  lag: number;
  accept: number;
  press: number;
  weave: number;
  side: number;
  temper: number;
  signals: number;
  after: { stop: number; hazard: number; carryOn: number; rage: number };
}

type Base = Omit<Traits, 'kind'>;
const BASE: Record<Personality, Base> = {
  calm: { pace: 1.02, nerve: 0.5, acc: 1, dec: 1, headway: 1, gap: 1, lag: 0.05, accept: 1, press: 1, weave: 0.4, side: 0.3, temper: 0.35, signals: 1, after: { stop: 0.15, hazard: 0.1, carryOn: 0.72, rage: 0.03 } },
  timid: { pace: 0.9, nerve: 0.15, acc: 0.9, dec: 0.9, headway: 1.2, gap: 1.2, lag: 0.3, accept: 1.25, press: 0.6, weave: 0.15, side: 0.9, temper: 0.15, signals: 1, after: { stop: 0.5, hazard: 0.35, carryOn: 0.15, rage: 0 } },
  hurried: { pace: 1.12, nerve: 0.75, acc: 1.2, dec: 1.15, headway: 0.85, gap: 0.9, lag: 0, accept: 0.85, press: 1.5, weave: 0.8, side: -0.6, temper: 0.65, signals: 0.85, after: { stop: 0, hazard: 0.05, carryOn: 0.8, rage: 0.15 } },
  aggressive: { pace: 1.2, nerve: 0.92, acc: 1.35, dec: 1.25, headway: 0.72, gap: 0.8, lag: 0, accept: 0.78, press: 1.8, weave: 1, side: -0.8, temper: 1, signals: 0.55, after: { stop: 0.1, hazard: 0, carryOn: 0.4, rage: 0.5 } },
  distracted: { pace: 0.96, nerve: 0.4, acc: 0.95, dec: 1.1, headway: 1.05, gap: 1.05, lag: 0.9, accept: 1.05, press: 1.1, weave: 0.3, side: 0.1, temper: 0.4, signals: 0.7, after: { stop: 0.35, hazard: 0.25, carryOn: 0.4, rage: 0 } },
};

export const PERSONALITIES = Object.keys(BASE) as Personality[];
const MIX: Record<Personality, number> = { calm: 46, timid: 14, hurried: 22, aggressive: 9, distracted: 9 };
const LEAN: Partial<Record<VehicleKind, Partial<Record<Personality, number>>>> = {
  sports: { calm: 10, timid: 0, hurried: 35, aggressive: 40, distracted: 5 },
  taxi: { calm: 15, timid: 0, hurried: 45, aggressive: 25, distracted: 5 },
  pickup: { calm: 35, timid: 5, hurried: 25, aggressive: 20, distracted: 8 },
  van: { calm: 40, timid: 10, hurried: 30, aggressive: 6, distracted: 8 },
  truck: { calm: 60, timid: 25, hurried: 5, aggressive: 0, distracted: 0 },
  bus: { calm: 70, timid: 20, hurried: 0, aggressive: 0, distracted: 0 },
  police: { calm: 60, timid: 0, hurried: 20, aggressive: 0, distracted: 0 },
  ambulance: { calm: 60, timid: 0, hurried: 20, aggressive: 0, distracted: 0 },
  firetruck: { calm: 60, timid: 0, hurried: 10, aggressive: 0, distracted: 0 },
};

export function pickPersonality(kind: VehicleKind, r: number): Personality {
  const mix = LEAN[kind] ?? MIX;
  let total = 0;
  for (const p of PERSONALITIES) total += mix[p] ?? 0;
  let t = r * total;
  for (const p of PERSONALITIES) if ((t -= mix[p] ?? 0) < 0) return p;
  return 'calm';
}

export function traits(kind: Personality, rng: () => number, vehicle: VehicleKind = 'sedan'): Traits {
  const b = BASE[kind], j = (v: number, by: number) => v + (rng() - 0.5) * 2 * by;
  const t: Traits = { ...b, kind, pace: j(b.pace, 0.04), nerve: clamp(j(b.nerve, 0.07), 0.02, 0.98), lag: b.lag * (0.6 + rng() * 0.8), weave: clamp(j(b.weave, 0.1), 0, 1), temper: clamp(j(b.temper, 0.1), 0, 1) };
  if (vehicle === 'police' || vehicle === 'ambulance' || vehicle === 'firetruck' || vehicle === 'bus' || vehicle === 'truck') { t.after = { stop: 0.3, hazard: 0.4, carryOn: 0.3, rage: 0 }; t.signals = 1; }
  return t;
}

export type Aftermath = keyof Traits['after'];
export function aftermath(t: Traits, heat: number, r: number, canRage: boolean): Aftermath {
  const w = { stop: t.after.stop, hazard: t.after.hazard * (0.6 + heat), carryOn: t.after.carryOn * (1.4 - heat * 0.7), rage: canRage ? t.after.rage * (0.7 + heat) : 0 };
  let x = r * (w.stop + w.hazard + w.carryOn + w.rage);
  for (const k of ['rage', 'hazard', 'stop', 'carryOn'] as Aftermath[]) if (w[k] > 0 && (x -= w[k]) < 0) return k;
  return 'carryOn';
}
