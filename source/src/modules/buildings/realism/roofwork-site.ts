import type { MeshBuf, Surf } from '../mesh.ts';
import type { Detail, Door, Mass, Model, Run, Wall } from '../model.ts';
import type { RoofPlan } from '../roof.ts';

export interface Later { x: number; y: number; z: number; r: number; draw(m: MeshBuf): void }

export interface RoofLog { slopes: { R: RoofPlan; surf: Surf }[]; later: Later[];   feet?: [number, number, number][];   ceiling?: number }

export interface Site {
  m: MeshBuf; model: Model; q: Mass; d: Detail; mi: number; R: RoofPlan; doors: Door[];
  i0: number; i1: number;
  log?: RoofLog;
  rng: () => number;
  glazing(w: Wall, r: Run): { s0: number; s1: number }[];
}

export const isGrand = (a: string) => a === 'georgian' || a === 'classical' || a === 'gothic';
export const isHome = (a: string) => a === 'house' || a === 'apartment' || a === 'shed';
export const lum = (c: number) => (((c >> 16) & 255) * 0.3 + ((c >> 8) & 255) * 0.59 + (c & 255) * 0.11) / 255;

export { Clutter } from './fvl/save-geo/clutter.ts';
