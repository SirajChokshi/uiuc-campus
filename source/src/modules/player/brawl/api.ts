import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { BrawlMove } from '../../characters/api.ts';
import type { EngageOptions, FighterState, MeleeBody, MeleeDifficulty, MeleeOutcome, MeleeService } from '../melee/api.ts';
import type { Ground } from '../melee/footing.ts';
import type { Grit, Move, Tier } from '../melee/rules.ts';

export type Level = 'street' | MeleeDifficulty;
export type Went = 'hit' | 'evaded' | 'blocked' | 'soaked' | 'miss';
export type Slip = 'left' | 'right' | 'back';
export interface Blow { finisher: boolean; counter: boolean; bonus?: boolean; paid?: boolean }
export type Result = { outcome: MeleeOutcome; damage: number };

export interface Profile {
  level: Level;
  style: string;
  tier: Tier;
  block: number;
  dodge: number;
  patience: number;
  counter: number;
  opening: number;
  worth: number;
  string: number;
  most: number;
  trick: number;
  keep: number;
  drift: number;
  tough: number;
}

export interface Sight {
  action: MeleeService['action'];
  raised: number;
  stamina: number;
  health: number;
  sinceDodge: number;
}

export interface Coming { m: Move; impact: number; step: number; counter: boolean }

export interface Puppet {
  readonly body: MeleeBody;
  readonly g: Grit;
  readonly state: FighterState;
  readonly t: number;
  readonly dist: number;
  readonly move: Move;
  readonly went: Went;
  readonly fights: boolean;
  readonly answering: boolean;
  readonly closing: boolean;
  readonly rng: () => number;
  readonly sight: Sight;
  readonly crowd: number;
  readonly incoming: number;
  wait: number; exposed: number; cover: number; guarding: boolean; braced: boolean; len: number; leeway: number;
  reply(after: number): void;
  slip(way: Slip, far?: number): boolean;
  readonly slipping: boolean;
  show(m: BrawlMove): void;
  unsettle(): void;
  readonly arena?: Arena;
  room?(at: V3, dx: number, dz: number, len: number): number;
}

export interface Arena {
  readonly me: V3;
  others(): readonly Puppet[];
  readonly world?: Partial<Pick<Ctx, 'geo' | 'services'>>;
  readonly ground?: Ground;
  readonly facing?: number;
  readonly owed?: boolean;
  readonly mark?: object | null;
}

export interface Who { body: MeleeBody; scripted: boolean; timid: boolean; opts: EngageOptions; rng: () => number }

export interface Feet {
  keep: number; drift: number; pace: number;
  ahead?: number;
}
