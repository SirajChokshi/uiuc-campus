import type { V3 } from '../../core/physics.ts';
import type { Appearance, Anim, Gender, GenderVoice, Persona, Pronouns } from '../characters/api.ts';
import type { Vehicle } from '../vehicles/api.ts';
import type { Actor, ActorOptions, ActorPoint } from './actors/api.ts';
export type * from './actors/api.ts';
export type * from './quest/api.ts';
import type { Brawls } from './melee/api.ts';
export type * from './melee/api.ts';
export type * from './play-real/api.ts';
export type * from './real-melee/api.ts';

export interface Ped {
  readonly id: number; readonly position: V3;
  readonly state: string;
  readonly yaw?: number;
  readonly anim?: Anim;
  readonly velocity?: V3;
  readonly name?: string;
  readonly gender?: Gender;
  readonly role?: string;
  readonly pronouns?: Pronouns;
  readonly voice?: GenderVoice;
  readonly persona?: Persona;
  readonly reaction?: Reaction;
}

export type Reaction = 'bump' | 'aside' | 'confront' | 'shove' | 'startle' | 'watch' | 'avoid' | 'point' | 'gawk' | 'gape' | 'film' | 'help' | 'report' | 'intervene' | 'fight' | 'rise' | 'meet' | 'invite' | 'cheer' | 'shelter' | 'play' | 'glance' | 'detour' | 'talk' | 'cower' | 'panic';

export type Gesture = readonly [anim: Anim, seconds: number, looks?: boolean];

export interface NpcOptions {
  appearance?: Appearance; anim?: Anim; name?: string;
  gender?: Gender;
  sex?: Gender;
  role?: string;
  indoor?: boolean;
  anyFloor?: boolean;
  greet?: boolean;
  lines?: string[];
  invulnerable?: boolean;
  reserved?: boolean;
  acts?: readonly Anim[];
  gestures?: readonly Gesture[];
  company?: V3;
}

export type HitCause = 'vehicle' | 'punch';
export type SayKind = 'chatter' | 'greet' | 'annoyed' | 'panic' | 'pain';

export interface PathCourtesy {
  along(who: Ped, dx: number, dz: number): boolean;
  party(who: Ped, dx: number, dz: number): Ped | null;
  leeway(who: Ped, dx: number, dz: number, k: number): number;
  ground(who: Ped, x: number, z: number, dx: number, dz: number, o: { lo: number; hi: number }): void;
  ask(who: Ped, x: number, z: number, dx: number, dz: number, side: number, room: number, clock: { time: number }): void;
}

export interface PedestriansService {
  density: number;
  month?: number;
  readonly count: number;
  near(x: number, z: number, r: number): Ped[];
  farSide?(ped: Ped): { readonly x: number; readonly z: number } | null;
  alarm(x: number, z: number, r: number): void;
  courtesy?: PathCourtesy;
  exchanging?(bus: Vehicle): boolean;
  spawnNpc(at: V3, yaw: number, opts?: NpcOptions): () => void;
  spawnActor?(at: ActorPoint, yaw: number, opts?: ActorOptions): Actor | null;
  spectacle?(x: number, z: number, force?: number): void;
  keepOut?(x: number, z: number, r: number): () => void;
  addFloor?(vertices: ArrayLike<number>, indices: ArrayLike<number>, indoors?: (x: number, z: number) => boolean): void;
  readonly classChange?: boolean;
  readonly brawls?: Brawls;
}

declare module '../../core/types.ts' {
  interface Services { pedestrians: PedestriansService; }
  interface GameEvents {
    'ped:hit': { ped: Ped; byPlayer: boolean; x: number; y: number; z: number; cause?: HitCause; speed?: number; vehicle?: Vehicle };
    'ped:say': { text: string; x: number; y: number; z: number; ped?: Ped; name?: string; kind?: SayKind; gender?: Gender; voice?: GenderVoice };
    'ped:react': { ped: Ped; reaction: Reaction; x: number; y: number; z: number };
  }
}
