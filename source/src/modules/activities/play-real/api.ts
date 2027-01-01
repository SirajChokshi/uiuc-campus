import type { Object3D } from 'three/webgpu';
import type { V3 } from '../../../core/physics.ts';
import type { Appearance, Character, Gender } from '../../characters/api.ts';
import type { Actor, Ped } from '../../pedestrians/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { ActivityInfo } from '../api.ts';

export type Role = 'client' | 'host' | 'ally' | 'foe' | 'extra' | 'exempt';

export interface PersonOpts {
  role?: Role;
  name?: string;
  source?: string;
  look?: Appearance;
  activity?: ActivityInfo | null;
  ownFight?: boolean;
  touchable?: () => boolean;
  seize?: () => void;
  resume?: (at: V3, yaw: number) => void;
  judge?: (o: Offence) => boolean | void;
}

export interface Person {
  readonly id: number;
  role: Role;
  readonly name: string;
  readonly source: string;
  readonly look?: Appearance;
  readonly gender?: Gender;
  readonly activity: ActivityInfo | null;
  readonly position: V3;
  readonly yaw: number;
  readonly actor: Actor | null;
  readonly ped: Ped | null;
  readonly body: Character | null;
  readonly alive: boolean;
  readonly seized: boolean;
  readonly yielding?: boolean;
  readonly opts: PersonOpts;
  readonly released?: boolean;
  readonly hurt?: boolean;
  touchable(): boolean;
  seize(): boolean;
  readonly ownFight?: boolean;
  place(at: V3, yaw: number): void;
  resume(): void;
  remove(): void;
  banish?(): void;
}

export type ThingKind = 'gear' | 'scenery' | 'exempt';

export interface ThingOpts {
  kind?: ThingKind;
  what?: string;
  name?: string;
  source?: string;
  activity?: ActivityInfo | null;
  size?: V3;
  restore?: number;
  moved?: (at: V3) => void;
  judge?: (o: Offence) => boolean | void;
}

export interface Thing {
  readonly id: number;
  kind: ThingKind;
  readonly what: string;
  readonly name: string;
  readonly source: string;
  readonly activity: ActivityInfo | null;
  readonly object: Object3D;
  readonly home: V3;
  readonly position: V3;
  readonly alive: boolean;
  down: boolean;
  readonly opts: ThingOpts;
  remove(): void;
}

export type Cause = 'punch' | 'vehicle' | 'knock' | 'shove';

export interface Offence {
  cause: Cause;
  person?: Person;
  thing?: Thing;
  byPlayer: boolean;
  force: number;
  speed?: number;
  vehicle?: Vehicle;
  down?: boolean;
  ko?: boolean;
  count: number;
  activity: ActivityInfo | null;
  at: V3;
}

export type Penalty = 'none' | 'warn' | 'dock' | 'fail';
export interface Verdict { penalty: Penalty; why: string;   share?: number; police?: boolean;   by?: Person }

export interface RunAccess {
  activity(): ActivityInfo | null;
  fail(why: string): void;
  dock(share: number): void;
}

export interface RealService extends RunAccess {
  readonly people: readonly Person[];
  readonly things: readonly Thing[];
  person(who: Actor | Character, o?: PersonOpts): Person | null;
  thing(object: Object3D, o?: ThingOpts): Thing | null;
  find(who: Actor | Ped | Character | Object3D | null | undefined): Person | Thing | null;
  near(x: number, z: number, r: number): Person[];
  offend(o: Omit<Offence, 'count' | 'activity' | 'at'> & { at?: V3 }): Offence;
  link?(person: Person, other: Actor | Ped | Character | Object3D): () => void;
}

declare module '../../../core/types.ts' {
  interface Services { real?: RealService; }
  interface GameEvents {
    'real:enrolled': { person?: Person; thing?: Thing };
    'real:gone': { person?: Person; thing?: Thing };
    'real:offence': Offence;
    'real:verdict': { offence: Offence; verdict: Verdict };
  }
}
