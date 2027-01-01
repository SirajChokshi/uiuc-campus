import type { XZ } from '../../../core/data.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Anim, Appearance, Character, Gender, GenderVoice, Pronouns } from '../../characters/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Agent } from '../agent.ts';
import type { HitCause } from '../api.ts';
import type { Building } from '../../../core/data.ts';
import type { ActorHit, ActorPoint } from './api.ts';
import type { Sight } from './cover.ts';
import type { Brawl } from '../entry-pal/brawl.ts';

export interface ActorControl {
  readonly gender?: Gender;
  readonly role?: string;
  hidden: boolean;
  gaze: V3 | null;
  hit(vx: number, vz: number, byPlayer: boolean, cause: HitCause, speed: number, v?: Vehicle): void;
  borrow?(who: Borrower): Loan | null;
}
export interface Borrower {
  tick(dt: number): void;
  hit?(hit: ActorHit, vx: number, vz: number): boolean;
  ended(why: 'back' | 'replaced' | 'removed' | 'moved' | 'hit' | 'broken'): void;
  suspend?: boolean;
}

export interface Loan {
  readonly body: Agent;
  readonly gender?: Gender;
  readonly role?: string;
  readonly pronouns?: Pronouns;
  readonly voice?: GenderVoice;
  readonly crime: boolean;
  move(vx: number, vz: number, dt: number): void;
  report(cause: HitCause, byPlayer: boolean, speed: number, crime?: boolean): void;
  show(state: 'idle' | 'walk' | 'hurt' | 'down'): void;
  giveBack(): void;
}


export interface Rider {
  dress?(look: Appearance): void;
  readonly body?: Character;
  readonly gender?: Gender;
  readonly role?: string;
  update(dt: number): void;
  dispose(): void;
  climbOut?(climb: Climb): void;
  slide?(seconds: number): void;
}

export interface Climb { y: number; hurry: boolean; seconds: number; flee?: boolean }

export interface ActorEnv {
  slice?: number;
  sight?: Sight;
  buildings?(x: number, z: number, r: number): Iterable<Building>;
  doorway?(v: Vehicle, seat: 'driver' | 'passenger', index: number): { x: number; z: number } | null;
  sound?(name: string, at: V3): void;
  open?(ax: number, az: number, bx: number, bz: number, y: number): boolean;
  route?(from: XZ, to: XZ): XZ[];
  vehicle?(): Vehicle | null;
  exists?(v: Vehicle): boolean;
  clip?(anim: Anim): { duration: number; loop: boolean } | null;
  seat?(v: Vehicle, look: Appearance, seat: 'driver' | 'passenger', index: number, climb?: Climb, who?: object): Rider | null;
  inside?(): { key: string; contained(x: number, z: number): boolean } | null;
  freeInside?(x: number, z: number): V3 | null;
  clearInside?(ax: number, az: number, bx: number, bz: number, y: number): boolean;
  release?(a: Agent): void;
  drawn?(a: Agent): boolean;
  wall?(x: number, y: number, z: number, dx: number, dz: number, reach: number): number;
  stoop?(x: number, y: number, z: number): number | undefined;
  gesture?(a: Agent, anim: Anim, seconds?: number, whole?: boolean): number;
  jolt?(a: Agent, from: V3): void;
  brawl?: Brawl;
}

export interface Pt { x: number; z: number; y?: number }

export function toPt(p: ActorPoint | null | undefined): Pt | null {
  if (!p) return null;
  if (Array.isArray(p)) return Number.isFinite(p[0]) && Number.isFinite(p[1]) ? { x: p[0], z: p[1] } : null;
  const q = p as { x: number; y?: number; z: number };
  if (!Number.isFinite(q.x) || !Number.isFinite(q.z)) return null;
  return Number.isFinite(q.y) ? { x: q.x, z: q.z, y: q.y } : { x: q.x, z: q.z };
}
