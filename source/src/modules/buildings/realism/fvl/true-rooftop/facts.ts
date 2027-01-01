import type { XZ } from '../../../../../core/data.ts';
import type { Model } from '../../../model.ts';
import { owned } from '../../../sites/_owned.ts';
import { TABLE } from './table.ts';

export type Form = 'unit' | 'small' | 'cond' | 'fan' | 'vent' | 'stack';
export type Lay = 'row' | 'double' | 'gapped' | 'cluster';

export interface Plant {
  form: Form;
  also?: Form;
  lay?: Lay;
  many?: boolean;
  n?: number;
  each?: number;
  duct?: boolean;
  wings?: boolean;
  side?: string;
  axis?: string;
  tint?: number;
  at?: XZ;
}
export interface Solar { at?: XZ; w?: number; d?: number; cover?: number; strips?: number; area?: number; fields?: number }
export interface Sky { at?: XZ; form: 'tube' | 'drum' | 'sized'; n?: number; rows?: number; w?: number; d?: number; axis?: string }
export interface Drain { gutter?: number; pipe?: number; head?: boolean; sides?: string[] }

export interface Facts {
  plant?: Plant[];
  solar?: Solar[];
  sky?: Sky[];
  drain?: Drain;
}

let index: Map<string, Facts> | undefined;
const told = new WeakMap<Model, Facts>();

export function roofFacts(m: Model): Facts | undefined {
  const t = told.get(m);
  if (t) return t;
  index ??= new Map(Object.entries(TABLE));
  const f = index.get(m.id);
  return f && !(m as Model & { site?: unknown }).site && !owned(m.id) ? f : undefined;
}
export const tellRoof = (m: Model, f: Facts) => { told.set(m, f); };

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
export function dirOf(side: string): XZ | undefined {
  const i = COMPASS.indexOf(side);
  if (i < 0) return undefined;
  const a = (i * Math.PI) / 4;
  return [Math.sin(a), -Math.cos(a)];
}
