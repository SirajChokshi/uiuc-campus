
import type { BrawlPose } from '../../characters/api.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Blow, Coming, Feet, Profile, Result, Went, Who } from '../brawl/api.ts';
import type { PlayerService } from '../api.ts';
import type { MeleeEnd, MeleeService } from '../melee/api.ts';
import type { Foe } from '../melee/foe.ts';
import type { Ground } from '../melee/footing.ts';
import type { Mark, Move } from '../melee/rules.ts';

export interface Field {
  readonly ctx: Ctx;
  readonly player: PlayerService;
  readonly melee: MeleeService;
  readonly foes: readonly Foe[];
  readonly all: readonly Foe[];
  readonly focus: Foe | null;
  readonly owner: Foe | null;
  readonly guarding: boolean;
  readonly pose: BrawlPose | null;
  readonly ground: Ground;
  readonly inside: boolean;
  wish(): [number, number, number];
  room(dx: number, dz: number, len: number): number;
  strike(f: Foe, m: Move, dx: number, dz: number, o?: Partial<Blow>): Result;
  end(f: Foe, why: MeleeEnd): void;
}

export interface Dodge { readonly f: Foe; way: 'left' | 'right' | 'back'; dx: number; dz: number; len: number }
export interface Reeling { len: number; dx: number; dz: number; push: number }
export interface Push { dx: number; dz: number; far: number; fall: boolean }

export type Next = (m: Move, o: Blow, how?: 'block' | 'take') => Result;

export interface Part {
  tick?(dt: number): void;
  joined?(f: Foe): void;
  ended?(f: Foe, why: MeleeEnd): void;
  profile?(w: Who, p: Profile | null): Profile | null;
  turn?(f: Foe, counter: boolean): boolean | undefined;
  rest?(f: Foe, rest: number): number;
  feet?(f: Foe, g: Feet | null, dt: number): Feet | null;
  choose?(f: Foe, m: Move, counter: boolean, second: boolean): Move;
  lead?(f: Foe, m: Move, lead: number): number;
  threw?(f: Foe, m: Move, went: Went, again: boolean): boolean;
  sees?(f: Foe, c: Coming): void;
  hit?(f: Foe, m: Move, o: Blow, next: Next): Result;
  struck?(f: Foe, m: Move, r: Result): void;
  push?(f: Foe, p: Push): Push;
  harm?(f: Foe, m: Move, damage: number): number;
  reel?(f: Foe, m: Move, r: Reeling): Reeling;
  focus?(best: Foe | null, was: Foe | null, dt: number): Foe | null;
  aim?<T extends Mark & { foe?: Foe }>(mark: T | null, marks: readonly T[], aim: number, counter: boolean): T | null;
  blow?(f: Foe | null, m: Move, counter: boolean): Move;
  dodge?(d: Dodge): Dodge;
  strays?(f: Foe, dt: number): boolean;
}

export type MakePart = (field: Field) => Part;

export interface Shot {
  me: V3; at: V3; yaw: number; dt: number;
  who: object;
  free: number;
  far: number;
  goal: number;
  across: number;
  tilt: number; drop: number;
}
