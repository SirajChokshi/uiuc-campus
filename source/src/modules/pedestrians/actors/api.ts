import type { XZ } from '../../../core/data.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Anim, Appearance, Gender, GenderVoice, Persona, Pronouns } from '../../characters/api.ts';
import type { CabinSeat, SeatRole, Vehicle } from '../../vehicles/api.ts';
import type { HitCause, NpcOptions, Ped, SayKind } from '../api.ts';

export type ActorPoint = XZ | { x: number; y?: number; z: number };

export interface ActorOptions extends NpcOptions {
  crime?: boolean;
  onHit?: (hit: ActorHit) => void;
  tone?: (text: string) => SayKind;
  unseen?: boolean;
}

export interface DismissOptions {
  speed?: number;
  run?: boolean;
  to?: ActorPoint;
  delay?: number;
}

export interface ActorHit { cause: HitCause; byPlayer: boolean; speed: number; hits: number }

export type ActorState = 'idle' | 'walk' | 'follow' | 'lead' | 'flee' | 'wait' | 'board' | 'ride' | 'hurt' | 'down' | 'removed';

export interface WalkOptions {
  speed?: number;
  run?: boolean;
  within?: number;
  direct?: boolean;
}
export interface FollowOptions {
  gap?: number;
  run?: boolean;
  speed?: number;
  catchUp?: boolean;
  mark?: boolean;
  ride?: boolean;
  role?: SeatRole;
}
export interface LeadOptions extends WalkOptions {
  follower?: () => ActorPoint;
  leash?: number;
  lines?: string[];
}
export interface FleeOptions {
  speed?: number;
  distance?: number;
  time?: number;
  line?: string;
}
export interface BoardOptions {
  seat?: 'driver' | 'passenger';
  role?: SeatRole;
  run?: boolean;
  speed?: number;
  instant?: boolean;
}
export interface ExitOptions {
  instant?: boolean;
  toward?: ActorPoint;
}

export interface Actor {
  readonly position: V3;
  readonly yaw: number;
  readonly state?: ActorState;
  readonly speed?: number;
  readonly gender?: Gender;
  readonly role?: string;
  readonly name?: string;
  readonly pronouns?: Pronouns;
  readonly voice?: GenderVoice;
  readonly persona?: Persona;
  readonly appearance?: Appearance;
  recast?(role: string, o?: { name?: string; gender?: Gender }): void;
  readonly ped?: Ped;
  readonly vehicle?: Vehicle | null;
  readonly cabinSeat?: CabinSeat | null;

  walkTo(at: ActorPoint, opts?: WalkOptions): Promise<boolean>;
  walkAlong?(way: number[], opts?: WalkOptions): Promise<boolean>;
  open?(x: number, z: number, r: number): boolean;
  goIn?(door: { at: XZ; yaw: number }): Promise<boolean>;
  follow(target: () => ActorPoint, opts?: FollowOptions): void;
  stop(): void;
  face(at: ActorPoint): void;
  play(anim: Anim, seconds?: number): void;
  say(text: string): void;
  lookAt?(at: V3 | null, seconds?: number): void;
  emote?(anim: Anim | null, seconds?: number, upper?: boolean): number;
  remove(): void;

  lead?(at: ActorPoint, opts?: LeadOptions): Promise<boolean>;
  flee?(from: ActorPoint | (() => ActorPoint), opts?: FleeOptions): Promise<boolean>;
  enter?(v: Vehicle, opts?: BoardOptions): Promise<boolean>;
  exit?(opts?: ExitOptions): Promise<boolean>;
  dismiss?(opts?: DismissOptions): Promise<boolean>;
  teleport?(at: ActorPoint, yaw?: number): void;
}
