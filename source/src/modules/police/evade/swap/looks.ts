import type { Vehicle } from '../../../vehicles/api.ts';
import { looksOf } from '../../../vehicles/cabby-fleet/retired.ts';
import { paintName } from '../../nhome/channel.ts';
import { paintOf, type Guise } from '../../tactics/disguise.ts';
import { ON_FOOT } from '../../tactics/radio.ts';

const NAMES: Record<string, string> = { suv: 'SUV', sports: 'sports car', police: 'stolen cruiser', firetruck: 'fire truck', taxi: 'sedan' };
const PLAIN = new Set(['police']);

export const isAuto = (v: Vehicle | null | undefined): v is Vehicle => !!v && v.size.x >= 1.2;

export const guiseOf = (v: Vehicle): Guise => ({ kind: looksOf(v.kind), paint: paintOf(v), model: v.modelId });

export function describe(v: Vehicle | null, paint = v ? paintOf(v) : '') {
  if (!v) return ON_FOOT;
  const base = NAMES[v.kind] ?? (v.name || v.kind).toLowerCase();
  if (!paint || PLAIN.has(v.kind) || !isAuto(v)) return base;
  const [r, g, b] = [1, 3, 5].map((i) => Math.pow(parseInt(paint.slice(i, i + 2), 16) / 255, 2.2));
  return `${paintName({ r, g, b })} ${base}`;
}
