import type { Ctx } from '../../../core/types.ts';
import { busyness, useOf, venueOf, type Use } from '../../indoorlife/rooms.ts';
import { clamp, lerp } from '../dsp.ts';
import type { IndoorProfile } from '../model.ts';

type Hours = Use['hours'];
const EMPTY: Record<string, number> = { amb_cafe: 0.3, amb_bar: 0.2, amb_classroom: 0.35, amb_hallway: 0.5, amb_gym: 0.35, amb_stadium: 0.3, amb_office: 0.6, amb_shop: 0.6 };

const kept = new WeakMap<IndoorProfile, { hours: Hours } | null>();

export function keepHours(p: IndoorProfile | null, S: Ctx['services']) {
  if (!p || kept.has(p)) return;
  kept.set(p, null);
  const I = S.interiors, ins = I?.inside, survey = I?.floor?.survey;
  if (!ins?.room || !survey || S.homes?.current) return;
  const b = ins.building, it = ins.interior;
  const use = useOf(survey.kindOf(ins.room), ins.room, venueOf(it?.kind ?? '', b?.kind ?? '', it?.name || b?.name || ''), true);
  if (use && use.hours !== 'always') kept.set(p, { hours: use.hours });
}

export function fullness(p: IndoorProfile, hour: number) {
  const k = kept.get(p);
  if (!k) return 1;
  let sum = 0;
  for (let i = -2; i <= 2; i++) sum += busyness(k.hours, (hour + i * 0.25 + 24) % 24);
  return clamp((sum / 5 - 0.1) / 0.5);
}

export const bedLevel = (p: IndoorProfile, hour: number) => lerp(EMPTY[p.bed] ?? 1, 1, fullness(p, hour));
export const crowdLevel = (p: IndoorProfile, hour: number) => p.crowd * fullness(p, hour);
export const stirring = (p: IndoorProfile, hour: number, r: number) => r < fullness(p, hour);
