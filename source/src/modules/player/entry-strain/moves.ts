import type { V3 } from '../../../core/physics.ts';
import type { BrawlMove, BrawlPose } from '../../characters/api.ts';
import { MOVES, type Move } from '../melee/rules.ts';

export type Kind = 'shove' | 'throw';
export interface Clinch extends Move { clinch: Kind }

export const NEAR = 2.1;
export const SPACE: Record<Kind, number> = { shove: 0.8, throw: 0.86 };
export const GRAB = 0.17;
export const DRIVE = 1.5;
export const AGAIN = 3;

export const SHOVE: Clinch = {
  clinch: 'shove', name: 'body', clip: 'cross', windup: 0.08, impact: 0.2, chain: 0.5, recover: 0.5, total: 0.62,
  damage: 5, poise: 0, force: 0.55, stop: 0.05, push: DRIVE, across: 0, zone: 'body', heavy: false,
};
export const THROW: Clinch = {
  ...MOVES.haymaker, clinch: 'throw', clip: 'hook_left', windup: 0.2, impact: 0.46, chain: 0.8, recover: 0.78, total: 0.9,
  force: 0.7, stop: 0, push: 0.9, across: 0, zone: 'body',
};

export const THROWS: readonly Clinch[] = [{ ...THROW, across: -1.2 }, { ...THROW, across: 1.2 }];

export const clinchOf = (m: Move | null | undefined): Clinch | undefined => ((m as Partial<Clinch> | null | undefined)?.clinch ? (m as Clinch) : undefined);

export interface Hold {
  kind: Kind;
  grab: number; impact: number; total: number;
  side: number;
  went: 'landed' | 'missed' | null;
  me: V3; them: V3;
  myYaw: number; theirYaw: number;
  mine: BrawlPose; theirs: BrawlPose;
  grips: [V3, V3];
  read: boolean;
}

const holds = new WeakMap<BrawlMove, { hold: Hold; mine: boolean }>();
export const holdOn = (m: BrawlMove | null) => (m ? holds.get(m) : undefined);
export function mark(m: BrawlMove, hold: Hold, mine: boolean) { holds.set(m, { hold, mine }); return m; }
