import type { Polygon, XZ } from '../../../core/data.ts';
import type { Atlas } from '../atlas.ts';
import type { BuildOpts, Built } from '../build.ts';
import type { Look } from '../character.ts';
import type { Library } from '../library.ts';
import type { Fixture } from '../lightmap.ts';
import type { Mat, Mesher, UV } from '../mesher.ts';
import type { PRoom, Plan } from '../plan.ts';
import type { Surfaces } from '../surfaces.ts';

export interface Finish { roof?: Mat; rc: number; floor: Mat; fc: number; wall: Mat; wc: number; ceil: 'tile' | 'plain' | 'open' | 'beam' | 'sky' | 'coffer' | 'dome'; trim: number; wainscot?: number; lamp?: Look['lamp']; look: Look; turned?: boolean; deep?: boolean }

export interface Stage {
  o: BuildOpts; plan: Plan; M: Mesher; surf: Surfaces; lib: Library; atlas: Atlas; low: boolean;
  fin: Finish[]; fixtures: Fixture[]; lamps: Built['lamps'];
  W: (x: number, y: number, z: number) => { x: number; y: number; z: number };
  finishFor: (r: PRoom, look: Look) => Finish;
  cap: (m: Mat, col: number, p: Polygon, y: number, down?: boolean) => void;
  sign: (uv: UV, x: number, y: number, z: number, nx: number, nz: number, w: number, h: number, depth?: number) => void;
  solid: (x: number, y0: number, z: number, w: number, h: number, d: number, yaw: number) => void;
  crowd: (r: PRoom, p: XZ, rad: number, y0: number) => boolean;
}
