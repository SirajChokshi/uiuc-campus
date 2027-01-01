import type { V3 } from '../../../core/physics.ts';
import type { Anim, Character } from '../../characters/api.ts';
import type { Actor } from '../../pedestrians/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Lendable, RunDown } from '../brawl/lend.ts';
import type { Fighter, FighterState, MeleeBody, MeleeEnd, MeleeMove } from '../melee/api.ts';

export interface MeleePunch {
  move: MeleeMove;
  heavy: boolean;
  combo: number;
  damage: number;
  zone: 'head' | 'body';
  x: number; y: number; z: number;
  dirX: number; dirZ: number;
  from: V3;
}

export type MeleeReply = 'fight' | 'stagger' | 'blocked' | 'knockdown' | 'miss';

export interface LendExtras {
  react?(punch: MeleePunch): MeleeReply | void;
  readonly key?: object | string | number;
  readonly hostile?: boolean;
  body?(): MeleeBody | Actor | null | undefined;
  character?(): Character | null;
  readonly ride?: MeleeRide;
}

export interface MeleeRide {
  readonly frame: Vehicle;
  readonly vx: number;
  readonly vz: number;
  point(zone: 'head' | 'body', out: V3): V3;
  edge(dx: number, dz: number): number;
}

export interface LentSource {
  character: Character | null | (() => Character | null | undefined);
  position?: V3;
  yaw?: number;
  place?(position: V3, yaw: number): void;
  id?: number;
  taken?(fighter: Fighter | null): void;
  back?(why: MeleeEnd): void;
  open?(): boolean;
  alive?(): boolean;
  rest?: Anim | (() => Anim);
  blocked?(x: number, z: number): boolean;
  radius?: number;
  react?(punch: MeleePunch): MeleeReply | void;
  runOver?(hit: RunDown): boolean | void;
  struck?: MeleeBody['struck'];
  changed?(state: FighterState): void;
  quit?(): MeleeEnd | null;
}

export interface LentBody extends MeleeBody, Lendable {
  character(): Character | null;
  readonly held: boolean;
  readonly fighter: Fighter | null;
  release(): void;
  dispose(): void;
}

export type MeleeFigure = Character | { readonly yaw: number };
