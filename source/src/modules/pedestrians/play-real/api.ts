import type { V3 } from '../../../core/physics.ts';
import type { Appearance } from '../../characters/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Actor, HitCause, NpcOptions } from '../api.ts';

export interface CastRules {
  off(): boolean;
  own?(): boolean;
  open(): boolean;
  crime(): boolean;
  road(v: Vehicle, speed: number): boolean;
  struck(hit: { cause: HitCause; byPlayer: boolean; speed: number; vehicle?: Vehicle }): void;
  keep(): boolean;
}

export interface CastHold {
  readonly look: Appearance;
  readonly hurt: boolean;
  readonly lent: boolean;
  readonly hidden: boolean;
  readonly kept: boolean;
  readonly doing: string;
  readonly goal: { x: number; z: number } | null;
  readonly sinceRide: number;
  keep(): boolean;
  leave(run: boolean): void;
  drop(): void;
  tick(dt: number): void;
}

export interface CastBridge {
  hold(actor: Actor, rules: CastRules): CastHold | null;
  stand(at: V3, yaw: number, opts: NpcOptions, spawn: (at: V3, yaw: number, opts: NpcOptions) => Actor | null): Actor | null;
  post?(at: V3, yaw: number, opts: NpcOptions, place: (at: V3, yaw: number, opts: NpcOptions) => () => void, spawn: (at: V3, yaw: number, opts: NpcOptions) => Actor | null): Actor | null;
}

declare module '../api.ts' {
  interface PedestriansService {
    readonly castRules?: CastBridge;
  }
}
