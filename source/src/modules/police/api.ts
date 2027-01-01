import type { XZ } from '../../core/data.ts';
import type { V3 } from '../../core/physics.ts';
import type { Gender } from '../characters/api.ts';
import type { Ped } from '../pedestrians/api.ts';
import type { Vehicle } from '../vehicles/api.ts';

export type Crime = 'assault' | 'carjack' | 'hit_ped' | 'reckless' | 'hit_police' | 'vandalism' | 'trespass';
export interface OfficerInfo { readonly id: number; readonly position: V3; readonly yaw: number; readonly state: string; readonly gender?: Gender; readonly name?: string }
export type Tactic = 'flank' | 'intercept' | 'ram' | 'pit' | 'box';
export type ChaseState = 'responding' | 'chasing' | 'losing' | 'searching';
 
export interface MapUnit {
  readonly at: V3;
  readonly yaw: number;
  readonly kind: 'car' | 'foot' | 'block';
  readonly sees: boolean;
  readonly view: readonly number[];
  readonly near: number;
}

export interface ChaseMap {
  readonly units: readonly MapUnit[];
  readonly air: { readonly pos: V3; readonly spot: V3; readonly sees: boolean } | null;
  readonly finder: MapUnit | null;
}

export interface ChaseStatus {
  chart?: () => ChaseMap;
  state: ChaseState;
  left: number;
  help?: string;
  warn?: string;
  shake: number;
  sight: number;
  foundAt: number;
  gauge?: Readonly<ChaseGauge>;
}

export type GaugeWay = 'drive' | 'jink' | 'wear' | 'sight';
export type GaugeThreat = 'tackle' | 'ram' | 'pit' | 'box' | 'pinned';

export interface ChaseGauge {
  way: GaugeWay;
  fill: number;
  slip: number;
  thrown: boolean;
  move: string;
  gain: number;
  moveAt: number;
  opening: number;
  mark: number;
  idle: boolean;
  threat: GaugeThreat | null;
  side: number;
  fuse: number;
  worn: number;
  gap: number;
  halls?: boolean;
}

export interface ChaseOptions {
  at?: XZ;
  maxLevel?: number;
  minSeconds?: number;
  search?: boolean;
  without?: Tactic[];
  locked?: boolean;
}

export interface PoliceService {
  readonly level: number;
  readonly searching: boolean;
  readonly pursuing?: boolean;
  readonly units: readonly Vehicle[];
  report(crime: Crime, x: number, z: number): void;
  setLevel(level: number): void;
  clear(): void;
  readonly chopper?: { readonly pos: V3 } | null;
  readonly escape?: number;
  readonly arrest?: number;
  readonly searchArea?: { at: XZ; radius: number } | null;
  readonly officers?: readonly OfficerInfo[];
  readonly indoorOfficers?: readonly OfficerInfo[];
  suspended?: boolean;

  readonly spotted?: boolean;
  readonly lastKnown?: XZ | null;
  startChase?(level: number, opts?: ChaseOptions): void;
  readonly disguised?: boolean;
  readonly status?: Readonly<ChaseStatus>;
  disguise?(): boolean;
}

 
export type CallState = 'on' | 'wait' | 'gone';

export interface PhoneCall {
  keep(dt: number): CallState;
  end(linger?: number): void;
}

export interface Callers {
  present(ped: Ped): boolean;
  cost(ped: Ped): number;
  open(ped: Ped, seconds: number, line: string): PhoneCall | null;
}

declare module '../../core/types.ts' {
  interface Services { police: PoliceService; }
  interface GameEvents {
    'police:level': { level: number };
    'police:busted': { fine: number; staged?: 'ticket' | 'escort' | 'takedown' };
    'police:search': { searching: boolean; at: XZ; radius: number };
    'police:escaped': { level: number };
    'police:released': { x: number; z: number; station: string };
    'police:callers': { callers?: Callers };
    'police:tactic': { tactic: Tactic; at: XZ };
  }
}
