
import type { XZ } from '../../../core/data.ts';
import type { CueName } from '../../feedback/api.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { ChaseGauge, ChaseOptions, ChaseStatus, Crime, GaugeThreat, Tactic } from '../api.ts';
import type { DriveGoal } from '../driver.ts';
import type { Cruiser, Host, Officer } from '../tactics/host.ts';
import type { Tactics } from '../tactics/tactics.ts';

export type Unit = Cruiser | Officer;
export const isCar = (u: Unit): u is Cruiser => 'd' in u;

export interface Lead {
  path: XZ[];
  weight: number;
  at: XZ;
}

export interface Belief {
  seenAt: XZ; seenVel: XZ; seenTime: number;
  dark: number;
  leads: Lead[];
}

export interface SearchZone {
  at: XZ;
  radius: number;
  outline: number[];
  swept: number[];
}

export interface ChaseMark {
  kind: 'hideout' | 'garage' | 'swap' | 'cutoff' | 'roadblock' | 'tip' | 'lastseen' | 'wreck' | 'oldcar';
  at: XZ;
  label?: string;
}

export interface Concealment {
  hidden: number;
  why: string;
  suspicion: number;
  wanted: string;
  roofed: boolean;
}

export interface PursuitView {
  readonly belief: Readonly<Belief>;
  readonly zone: Readonly<SearchZone> | null;
  readonly marks: readonly ChaseMark[];
  readonly cover: Readonly<Concealment>;
  readonly hint?: string;
  readonly cooldown: number;
  readonly rate: number;
}

export interface Threat { kind: GaugeThreat; side: number; fuse: number; text: string }

export interface Force extends Host {
  routeTo(c: Cruiser, x: number, z: number, offroad: boolean): boolean;
  roadGoal(c: Cruiser, speed: number, stopShort: number): DriveGoal;
  walkTo(c: Officer, x: number, z: number): void;
  park(c: Cruiser): void;
}

export interface Chase {
  readonly ctx: Ctx;
  readonly h: Force;
  readonly tac: Tactics;
  readonly status: ChaseStatus;
  readonly belief: Belief;
  readonly cover: Concealment;
  zone: SearchZone | null;
  readonly marks: ChaseMark[];

  readonly level: number;
  readonly opts: ChaseOptions;
  readonly car: Vehicle | null;
  readonly speed: number;
  readonly scripted: boolean;
  readonly idle: boolean;
  readonly shaken: boolean;
  allows(t: Tactic): boolean;
  layer<T extends Layer>(name: string): T | undefined;

  claim(u: Unit, by: string, rank?: number): boolean;
  free(u: Unit, by: string): void;
  holder(u: Unit): string | null;
  busy(u: Unit): boolean;
  release(c: Cruiser): void;
  quiet(s: number): void;

  credit(name: string, share: number): void;
  loosen(share: number): void;
  lose(o?: { blind?: number; lead?: number; at?: XZ; vel?: XZ; shaken?: boolean }): void;
  tip(at: XZ, vel?: XZ): void;
  spot(u?: Unit): void;
  disguise(lead?: number): void;

  help(text: string, aside?: boolean): void;
  warn(t: Threat | string): void;
  toast(text: string, s?: number): void;
  teach(key: string, text: string, s?: number): boolean;
  radio(text: string, u?: Unit | null, now?: boolean): void;
  cue(name: CueName, k?: number): void;
}

export interface Layer {
  readonly name: string;
  reset?(): void;
  update?(dt: number): void;
  lost?(): void;
  found?(): void;

  sight?(range: number): number;
  limit?(cap: number, had: boolean): number;
  clear?(x: number, y: number, z: number, range: number): boolean;
  cuts?(x: number, y: number, z: number): boolean;
  mapReach?(): number;
  hush?(crime: Crime, x: number, z: number): boolean;
  airSight?(): boolean;
  cool?(rate: number): number;
  guess?(dt: number): { at: XZ; vel: XZ } | null;

  steer?(c: Cruiser, dt: number): boolean;
  aim?(c: Cruiser): XZ | null;
  searchGoal?(c: Cruiser): XZ | null;
  tune?(c: Cruiser, g: DriveGoal): void;
  aimFoot?(c: Officer): XZ | null;
  searchSpot?(c: Officer, x: number, z: number, r: number): XZ | null;
  grip?(fill: number): number;
  braced?(c: Cruiser): boolean;
  gauge?(g: ChaseGauge): void;
}

export type MakeLayer = (c: Chase) => Layer | null;

declare module '../api.ts' {
  interface ChaseStatus { pursuit?: PursuitView }
}
declare module '../../../core/types.ts' {
  interface GameEvents {
    'police:evade': { name: string; share: number; at: XZ };
    'police:moment': { kind: string; at: XZ; text?: string };
  }
}
