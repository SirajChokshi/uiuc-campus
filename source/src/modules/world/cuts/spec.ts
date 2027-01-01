import type { XZ } from '../../../core/data.ts';

export type CutKind = 'pit' | 'stairs' | 'ramp' | 'tunnel' | 'grade';

export type CutY = number | 'grade';

export type CutPoint = [x: number, z: number, y?: CutY];

export interface CutSpec {
  id?: string;
  kind?: CutKind;
  drop?: string[];
  polygon?: XZ[];
  path?: CutPoint[];
  width?: number;
  border?: number;
  y?: CutY;
  depth?: number;
  from?: CutY;
  to?: CutY;
  drive?: boolean;
  build?: 'engine' | 'model' | 'floor';
  surface?: string;
  wall?: 'concrete' | 'brick' | 'stone' | 'glazed' | 'bank' | 'none';
  rail?: 'rail' | 'balustrade' | 'parapet' | 'none';
  railHeight?: number;
  open?: XZ[][];
}

export function isCut(v: unknown) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const o = v as Record<string, unknown>;
  return ['kind', 'y', 'floor_y', 'depth', 'from', 'to', 'replaces', 'build'].some((k) => o[k] !== undefined)
    || (Array.isArray(o.path) && o.path.some((p) => Array.isArray(p) && p[2] !== undefined));
}
