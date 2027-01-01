import type { MeleeBody } from '../../player/api.ts';
import type { Actor, Ped } from '../api.ts';

export interface BrawlHooks {
  start(body: MeleeBody, ped: Ped): boolean;
}

export type BrawlNerve = 'fights' | 'reels' | 'plain';

export interface Brawls {
  attach(hooks: BrawlHooks | null): void;
  take(ped: Ped, suspend?: boolean): MeleeBody | null;
  nerve(ped: Ped): BrawlNerve;
  provoke(ped: Ped): MeleeBody | null;
  canHit(ped: Ped): boolean;
  wade(x: number, z: number): void;
  miss(x: number, y: number, z: number): void;
  actor(ped: Ped): Actor | undefined;
  knock(ped: Ped, dx: number, dz: number): void;
  dismiss(ped: Ped, how: 'flee' | 'leave'): void;
}
