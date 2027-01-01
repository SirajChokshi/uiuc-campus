import type { XZ } from '../../core/data.ts';
import type { Release, Vehicle, WorldArea } from '../vehicles/api.ts';
import type { Chauffeur } from './cabby-chauffeur/api.ts';
import type { Curbside } from './ncrowd/api.ts';
import type { Course, Room, DriverStatus, FleeOptions, LeadOptions, PursueOptions, RaceOptions } from './drivers/api.ts';

export type * from './drivers/api.ts';
export type * from './cabby-chauffeur/api.ts';
export type { Release, WorldArea };

export interface TrafficService {
  density: number;
  readonly count: number;
  curbside?: Curbside;
  chauffeur?: Chauffeur;
  driveTo(v: Vehicle, x: number, z: number, opts?: { speed?: number; urgent?: boolean }): Promise<boolean>;
  release(v: Vehicle): void;
  shareMiddle?(x: number, z: number, hold: boolean): boolean;
  clear?(x?: number, z?: number, r?: number): void;
  info?(v: Vehicle): DriverInfo | null;
  pursue?(v: Vehicle, target: () => XZ, opts?: PursueOptions): void;
  flee?(v: Vehicle, from: () => XZ, opts?: FleeOptions): void;
  race?(v: Vehicle, points: XZ[], opts?: RaceOptions): Promise<boolean>;
  lead?(v: Vehicle, to: XZ, follower: () => XZ, opts?: LeadOptions): Promise<boolean>;
  driver?(v: Vehicle): DriverStatus | null;
  share?(v: Vehicle, course: Course): Readonly<Room<Vehicle>> | null;
  cruise?(v: Vehicle, snap?: boolean): boolean;
  zone?(area: WorldArea, opts: { share?: number; closed?: boolean }): Release;
  adopt?(v: Vehicle): boolean;
}

export type Personality = 'calm' | 'timid' | 'hurried' | 'aggressive' | 'distracted';
export type DriverAct = 'none' | 'panic' | 'swerve' | 'shaken' | 'hazards' | 'rage' | 'gawk' | 'yield' | 'overtake' | 'makeWay' | 'park' | 'parked' | 'pullOut';
export type TrafficReaction = 'dodge' | 'panic' | 'nearMiss' | 'stop' | 'hazard' | 'carryOn' | 'rage' | 'calm' | 'gawk' | 'yield' | 'makeWay' | 'overtake' | 'merge' | 'park' | 'pullOut';

export interface DriverInfo {
  indicator: 'left' | 'right' | 'hazard' | null;
  braking: boolean;
  waiting: string;
  street?: string;
  personality?: Personality;
  doing?: DriverAct;
}

declare module '../../core/types.ts' {
  interface Services { traffic: TrafficService; }
  interface GameEvents {
    'traffic:handover': { vehicle: Vehicle; reason: 'hit' | 'stolen' };
    'traffic:honk': { vehicle: Vehicle };
    'traffic:react': { vehicle: Vehicle; kind: TrafficReaction };
  }
}
