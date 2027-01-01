import type { BrawlMove, BrawlPose } from '../../characters/melee/api.ts';
import type { Rig } from '../../characters/rig.ts';

export interface Frame {
  readonly who: object;
  readonly stance: BrawlPose['stance'];
  readonly move: BrawlMove | null;
  readonly t: number;
  readonly at: number;
  readonly recorded: boolean;
  readonly hand: 0 | 1;
  readonly vx: number;
  readonly vz: number;
  readonly dt: number;
  readonly clock: number;
  readonly weary: number;
  readonly weight: number;
}
export type Layer = (r: Rig, f: Frame) => void;
