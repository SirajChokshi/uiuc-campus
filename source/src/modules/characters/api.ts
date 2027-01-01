import type { FirstPerson } from './firstperson/api.ts';
export type { FirstPerson };
import type * as THREE from 'three/webgpu';
import type { SeatFinder, SeatPrep } from './cabinfit/types.ts';
import type { TumbleAnim } from './tumble/names.ts';
import type { IndoorAnim } from './climb/indoor/names.ts';
import type { Jumper } from './jumpb/api.ts';
import type { HomeAnim } from './climb/home/names.ts';
import type { ParadeAnim } from './climb/parade/names.ts';
import type { TraversePose } from './traverse/api.ts';
export type { IndoorAnim } from './climb/indoor/names.ts';
export type * from './traverse/api.ts';
import type { BrawlPose } from './melee/api.ts';
export type * from './melee/api.ts';
export type * from './jumpb/api.ts';
export type * from './tumble/names.ts';
export type { HomeAnim } from './climb/home/names.ts';
export type { ParadeAnim } from './climb/parade/names.ts';
export type * from './cabinfit/types.ts';
import type { Ragdoll } from './wipeout/api.ts';
export type * from './wipeout/api.ts';
import type { AgilePose } from './agility/api.ts';
export type * from './agility/api.ts';
import type { DrawnGenders, Gender } from './gender/index.ts';
export * from './gender/index.ts';

export type Anim = 'idle' | 'walk' | 'run' | 'sprint' | 'jump' | 'fall' | 'sit' | 'sit_ground' | 'drive' | 'ride' | 'ride_stand' | 'punch' | 'hit' | 'down' | 'wave' | 'talk' | 'phone' | 'cheer' | 'cower' | 'interact' | 'drink' | 'jump_land' | 'car_enter' | 'car_exit' | ActionAnim | TumbleAnim | IndoorAnim | HomeAnim | ParadeAnim;

export type ActionAnim = 'vault' | 'mantle' | 'dodge' | 'dodge_left' | 'dodge_right' | 'dodge_back' | 'roll' | 'leap_left' | 'leap_right' | 'land_hard' | 'stumble' | 'get_up'
  | 'handoff' | 'receive' | 'throw' | 'catch' | 'pick_up' | 'high_five'
  | 'nod' | 'shake_head' | 'shrug' | 'point'
  | 'stretch' | 'look_around' | 'check_watch' | 'catch_breath' | 'hands_on_hips'
  | 'cheer_pump' | 'cheer_jump' | 'clap' | 'dance' | ReactionAnim;

export type ReactionAnim = 'stagger' | 'flinch' | 'startle' | 'gasp' | 'duck' | 'shove' | 'apologize'
  | 'angry' | 'calm_down' | 'guard' | 'laugh' | 'film' | 'phone_call' | 'look_up' | 'shiver' | 'kneel';

interface V3 { x: number; y: number; z: number }
export interface AirOptions {
  airtime?: number;
  gravity?: number;
}
export interface OneShotOptions {
  seconds?: number;
  upper?: boolean;
}

export interface Appearance {
  seed?: number; outfit?: 'casual' | 'student' | 'police' | 'staff' | 'athlete' | 'player'; shirt?: string; pants?: string; skin?: string; backpack?: boolean;
  model?: string;
  occupation?: string;
  worn?: 'cape';
  identity?: string;
  gender?: Gender;
  role?: string;
}

export interface ModelInfo { id: string; name: string; outfit: NonNullable<Appearance['outfit']>; occupation?: string; sex?: 'male' | 'female'; gender?: Gender; season: string; backpack: boolean; tintable: boolean;
  uniforms?: string[];
  onCall?: true }

export interface Recurring {
  name: string;
  id?: string;
  sex?: 'male' | 'female';
  gender?: Gender;
  role?: string;
  age?: 'young' | 'adult' | 'older';
  outfit?: Exclude<NonNullable<Appearance['outfit']>, 'player'>;
  jobs?: readonly string[];
  likes?: readonly string[];
  shirt?: string;
  backpack?: boolean;
}

type P3 = readonly [number, number, number];
export interface RideFit {
  still?: boolean;
  hand: P3;
  crank?: P3;
  crankRadius?: number;
  foot?: P3;
  steer?: { at: P3; rake: number; from: P3 };
}

export interface Character {
  object: THREE.Object3D;
  height: number;
  readonly gender?: Gender;
  drawnGenders?(): DrawnGenders;
  steerRide?(angle: number): void;
  play(anim: Anim, speed?: number): void;
  update(dt: number): void;
  fitRide?(fit: RideFit | null): void;
  followRide?(other: Character, take?: 'on' | 'off'): void;
  lean?(turn: number, accel?: number): void;
  steer?(speed: number | null, turn?: number): void;
  crankTurn?(): number;
  lookAt?(point: V3 | (() => V3 | null | undefined) | null): void;
  wear?(o: THREE.Object3D, at: THREE.Vector3): void;
  oneShot?(anim: Anim | null, opts?: OneShotOptions): number;
  air?(vy: number, opts?: AirOptions): void;
  jumper?(): Jumper;
  crossings?(): TraversePose;
  brawl?(): BrawlPose;
  impact?(from: V3, strength?: number): void;
  ragdoll?(): Ragdoll;
  agile?(): AgilePose;
  readonly appearance?: Appearance;
  setAppearance(a: Appearance): void;
  dispose(): void;
}

export interface Stance {
  who: object;
  hero: boolean;
  anim: Anim;
  x: number; y: number; z: number;
  size: number;
  half: number;
  points: Float32Array;
}

export interface StanceWatch {
  takes(x: number, y: number, z: number): boolean;
  readonly keeps?: boolean;
  posed(all: readonly Stance[]): void;
}

export interface CharactersService {
  drawn?(): { bodies: readonly Character[]; crowds: unknown };
  create(a?: Appearance): Character;
  resolve?(a?: Appearance, opts?: { lasting?: boolean; unpacked?: boolean }): Appearance;
  driver?(vehicle: object, usual: Appearance): Appearance;
  setDriver?(vehicle: object, who: Appearance): void;
  castFor?(who: Recurring, troupe?: readonly Recurring[]): Appearance;
  watchStances?(watch: StanceWatch | null): void;
  firstPerson?: FirstPerson;
  crowd(max: number): Crowd;
  models?(outfit?: Appearance['outfit']): ModelInfo[];
  genderOf?(a: Appearance): Gender;
  seatOffset?(anim: Anim): THREE.Vector3 | null;
  findSeats?(find: SeatFinder | null): void;
  prepareSeat?: SeatPrep;
  clipInfo?(anim: Anim): { duration: number; loop: boolean; door?: THREE.Vector3; impact?: number } | null;
}

export interface Crowd {
  object: THREE.Object3D;
  add(a?: Appearance): number;
  appearance?(id: number): Appearance | null;
  gender?(id: number): Gender | null;
  drawnGenders?(id: number): DrawnGenders | null;
  remove(id: number): void;
  set(id: number, x: number, y: number, z: number, yaw: number, anim: Anim, speed: number): void;
  update(dt: number): void;
  dispose?(): void;
}

declare module '../../core/types.ts' {
  interface Services { characters: CharactersService; }
  interface GameEvents {
    'characters:speak': { at: V3; text: string; seconds: number; tone?: 'chatter' | 'greet' | 'annoyed' | 'panic' | 'laugh' };
  }
}
