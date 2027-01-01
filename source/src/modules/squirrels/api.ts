import type { V3 } from '../../core/physics.ts';

export type SquirrelState =
  | 'look'
  | 'run'
  | 'cross'
  | 'forage'
  | 'dig'
  | 'cache'
  | 'eat'
  | 'groom'
  | 'chase'
  | 'climb' | 'perch' | 'descend'
  | 'approach' | 'beg'
  | 'fetch'
  | 'flee';

export interface SquirrelInfo {
  readonly id: number;
  readonly position: V3;
  readonly yaw: number;
  readonly state: SquirrelState;
  readonly kind: 'gray' | 'fox';
  readonly bold: boolean;
  readonly onTree: boolean;
  readonly carrying: boolean;
  readonly nerve?: number;
}

export interface SquirrelStats {
  count: number;
  drawn: number;
  drawCalls: number;
  triangles: number;
  cpuMs: number;
}

export interface SquirrelsService {
  near?(x: number, z: number, r: number): SquirrelInfo[];
  boldAt?(x: number, z: number): boolean;
  toss?(from: V3, to: { x: number; z: number }): void;
  startle?(x: number, z: number, r?: number): void;
  stats?(): SquirrelStats;
}

declare module '../../core/types.ts' {
  interface Services { squirrels: SquirrelsService; }
  interface GameEvents {
    'squirrel:beg': { squirrel: SquirrelInfo };
    'squirrel:fed': { squirrel: SquirrelInfo; x: number; y: number; z: number };
  }
}
