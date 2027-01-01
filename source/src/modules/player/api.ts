import type { Anim } from '../characters/api.ts';
import type * as THREE from 'three/webgpu';
import type { V3 } from '../../core/physics.ts';
import type { Character, Gender, GenderVoice, Pronouns } from '../characters/api.ts';
import type { Vehicle } from '../vehicles/api.ts';
import type { SeatWalk } from './seating/approach.ts';
import type { DrivenBody, PlayerDriver } from './skate/drive.ts';
import type { MeleeMove, MeleeService } from './melee/api.ts';
import type { Ped as MeleePed } from '../pedestrians/api.ts';
import type { CameraBob, EyeView } from './firstperson/api.ts';
export type * from './melee/api.ts';
export type * from './firstperson/api.ts';

export type { DrivenBody, PlayerDriver };
export type PlayerMode = 'foot' | 'drive' | 'ride' | 'locked';

export interface PlayerService {
  readonly position: THREE.Vector3;
  readonly velocity: THREE.Vector3;
  readonly yaw: number;
  readonly cameraYaw: number;
  readonly mode: PlayerMode;
  readonly character: Character;
  readonly gender?: Gender;
  readonly voice?: GenderVoice;
  readonly pronouns?: Pronouns;
  about?(text: string): string;
  readonly vehicle: Vehicle | null;
  teleport(x: number, z: number, yaw?: number, y?: number): Promise<void>;
  carryView?(turn: number, go: () => Promise<void>, moved?: () => void): Promise<void>;
  attach(vehicle: Vehicle | null, mode?: 'drive' | 'ride'): void;
  turnBack?(go: () => void, at?: V3 & { yaw: number }): boolean;
  setLocked(locked: boolean): void;
  showExit?(v: Vehicle): boolean;
  lead?(at?: V3 | null, yaw?: number, pace?: number): V3 | null;
  damage(amount: number, source?: string): void;
  heal(amount: number): void;
  lendBody?(driver: PlayerDriver | null): DrivenBody | null;
  shake(amount: number): void;
  toSeat?(seat: V3, yaw: number): SeatWalk;
  focusCamera?(target: FocusTarget | null, opts?: FocusOptions): void;
  readonly firstPerson?: boolean;
  readonly eyeView?: EyeView;
  readonly cameraBob?: Readonly<CameraBob>;
  readonly cameraFocused?: boolean;
  cameraShot?(shot: CameraShot | null, opts?: CameraShotOptions): void;
  readonly cameraShotActive?: boolean;
  cameraAccent?(accent: CameraAccent): void;
  readonly grounded?: boolean;
  asKeyed?(go: () => void): void;
  readonly courteous?: boolean;
  readonly dead?: boolean;
  unstick?(): void;
  readonly waterDepth?: number;
  readonly swimming?: boolean;
  perform?(anim: Anim, seconds?: number, opts?: PerformOptions): Promise<boolean>;
  sidestep?(p: V3): void;
  readonly performing?: Anim | null;
  arrive?(from: { x: number; z: number }, speed?: number): number;
  readonly arriving?: boolean;
  readonly traversing?: 'vault' | 'mantle' | null;
  readonly melee?: MeleeService;
  readonly boarding?: 'enter' | 'exit' | null;
  readonly wipingOut?: boolean;
  readonly sliding?: boolean;
}

export type FocusTarget = V3 | (() => V3);
export interface FocusOptions {
  seconds?: number;
  distance?: number;
}

export interface CameraPose { from: V3; at: V3; fov?: number }
export type CameraShot = CameraPose | (() => CameraPose | null);
export interface CameraShotOptions {
  blend?: number;
  seconds?: number;
  collide?: boolean;
  smooth?: number;
  releaseOnLook?: boolean;
}
export interface CameraAccent {
  fov?: number;
  push?: number;
  up?: number;
  side?: number;
  nod?: number;
  seconds?: number;
  strength?: number;
  kick?: boolean;
}

declare module '../../core/types.ts' {
  interface Services { player: PlayerService; }
  interface GameEvents {
    'player:mode': { mode: PlayerMode };
    'player:teleport': { x: number; y: number; z: number };
    'player:damaged': { amount: number; source?: string };
    'player:died': {};
    'player:respawn': { x: number; y: number; z: number };
    'player:attack': { x: number; y: number; z: number; yaw: number;   combo?: number; move?: MeleeMove; target?: MeleePed;   officer?: number;   resolved?: boolean;   absorbs?: boolean };
    'player:step': { surface: string; speed: number };
    'player:jump': { surface: string };
    'player:land': { surface: string; speed: number };
    'player:traverse': { kind: 'vault' | 'mantle'; height: number; surface: string };
    'player:knocked': { kind: 'stagger' | 'knockdown'; dx: number; dz: number; strength: number; source?: string };
    'player:board': { vehicle: Vehicle; entering: boolean; done: boolean };
  }
}

export interface PerformOptions {
  face?: number;
  hold?: boolean;
}
export type * from './wipeout/api.ts';

export { aboutPlayer, driverGender, genderAt, playerGender, playerPronouns, playerVoice, type Person } from './voice/gender.ts';
