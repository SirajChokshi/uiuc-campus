import type { V3 } from '../../../core/physics.ts';
import type { Anim, BrawlPose, Character, Gender, GenderVoice } from '../../characters/api.ts';
import type { Actor, Ped } from '../../pedestrians/api.ts';
import type { Lendable, RunDown } from '../brawl/lend.ts';
import type { LentBody, LentSource, MeleeFigure } from '../entry-lend/api.ts';
export type { Lendable, RunDown };
export type * from '../entry-lend/api.ts';

export type MeleeMove = 'jab' | 'cross' | 'hook' | 'body' | 'uppercut' | 'overhand' | 'haymaker';
export type MeleeOutcome = 'stagger' | 'knockdown' | 'ko' | 'blocked';
export type FighterState = 'approach' | 'circle' | 'windup' | 'strike' | 'recover' | 'stagger' | 'down' | 'rising' | 'out';
export type MeleeDifficulty = 'easy' | 'normal' | 'hard';
export type MeleeStyle = 'brawler' | 'scrapper' | 'bruiser' | 'shell' | 'slick' | 'thief';
export type MeleeNerve = 'fights' | 'reels' | 'plain';
export type MeleeEnd = 'ko' | 'released' | 'escaped' | 'gave_up' | 'player_down' | 'gone';

export interface MeleeBody {
  readonly brawler: true;
  readonly id: number;
  readonly position: V3;
  yaw: number;
  character(): Character | null;
  move(vx: number, vz: number, dt: number): void;
  play(anim: Anim, speed?: number): void;
  approach?(x: number, z: number, speed: number, dt: number): void;
  strays?(dt: number): boolean;
  alive?(): boolean;
  officer?: boolean;
  gender?: Gender;
  voice?: GenderVoice;
  struck?(hit: { move: MeleeMove; outcome: MeleeOutcome; damage: number; dirX: number; dirZ: number; crime: boolean }): boolean | void;
  changed?(state: FighterState): void;
  back?(why: MeleeEnd): void;
  shuns?(x: number, z: number): boolean;
  quit?(): MeleeEnd | null;
}

export type MeleeWho = Actor | Ped | MeleeBody;

export interface EngageOptions {
  health?: number;
  poise?: number;
  damage?: number;
  difficulty?: MeleeDifficulty;
  crime?: boolean;
  leash?: number;
  downFor?: number;
  passive?: boolean;
  releaseOnKo?: boolean;
  takeOpening?: boolean;
  spare?: number;
  boxer?: boolean;
  style?: MeleeStyle;
  civilian?: boolean;
  nerve?: MeleeNerve;
  vehicles?: boolean;
  suspend?: boolean;
}

export interface Fighter {
  readonly ped: Ped;
  readonly actor?: Actor;
  readonly body?: MeleeBody;
  readonly position: V3;
  readonly health: number;
  readonly maxHealth: number;
  readonly poise: number;
  readonly maxPoise: number;
  readonly state: FighterState;
  readonly scripted: boolean;
  readonly done: Promise<MeleeEnd>;
  release(): void;
}

export interface MeleeService {
  engage(who: MeleeWho, opts?: EngageOptions): Fighter | null;
  offer?(who: Lendable, opts?: EngageOptions): () => void;
  adapt?(src: LentSource | Actor | MeleeFigure): LentBody | null;
  release(who?: MeleeWho): void;
  readonly hostile: readonly Fighter[];
  readonly target: Fighter | null;
  isFighting(who?: MeleeWho): boolean;
  fighter(who: MeleeWho): Fighter | null;
  poseOf?(ped: Ped): BrawlPose | null;
  readonly action: 'none' | 'guard' | 'attack' | 'dodge' | 'block' | 'hurt';
  readonly combo: number;
  quiet?: boolean;
}

export interface MeleeEventBase {
  by: 'player' | 'opponent';
  ped?: Ped;
  fighter?: Fighter;
  gender?: Gender;
  voice?: GenderVoice;
  x: number; y: number; z: number;
  dirX: number; dirZ: number;
  strength: number;
}

export type MeleePuff = 'hit' | 'counter' | 'down' | 'block' | 'break' | 'slip' | 'scuff' | 'land';

declare module '../../../core/types.ts' {
  interface GameEvents {
    'melee:swing': MeleeEventBase & { move: MeleeMove; combo: number; impact: number; heavy: boolean };
    'melee:windup': MeleeEventBase & { move: MeleeMove; seconds: number; ped: Ped; fighter: Fighter };
    'melee:hit': MeleeEventBase & { move: MeleeMove; combo: number; heavy: boolean; outcome: MeleeOutcome; damage: number; health: number; zone: 'head' | 'body'; counter: boolean; officer?: boolean;   guardBroken?: boolean;   brokeGuard?: boolean };
    'melee:miss': MeleeEventBase & { move: MeleeMove };
    'melee:dodge': MeleeEventBase & { way: 'left' | 'right' | 'back' };
    'melee:evade': MeleeEventBase & { move: MeleeMove; clean: boolean };
    'melee:knockdown': MeleeEventBase & { move: MeleeMove; ko: boolean };
    'melee:ko': MeleeEventBase & { move: MeleeMove; ped: Ped; fighter: Fighter };
    'melee:slip': MeleeEventBase & { move: MeleeMove; way: 'left' | 'right' | 'back'; ped: Ped; fighter: Fighter };
    'melee:puff': { kind: MeleePuff; x: number; y: number; z: number; dirX: number; dirY: number; dirZ: number; strength: number };
    'melee:fall': { late: number };
    'melee:engage': { ped: Ped; fighter: Fighter; gender?: Gender; voice?: GenderVoice };
    'melee:end': { ped: Ped; fighter: Fighter; reason: MeleeEnd };
  }
}
