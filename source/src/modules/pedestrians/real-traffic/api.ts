import type { Anim } from '../../characters/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Actor, Ped } from '../api.ts';

export interface Mover { readonly v: Vehicle; readonly x: number; readonly y: number; readonly z: number; readonly mx: number; readonly mz: number; readonly hw: number; readonly hl: number; readonly speed: number; readonly player: boolean; readonly small: boolean }

export interface Meeting {
  kind: 'hit' | 'brush' | 'leap';
  car: Mover;
  speed: number;
  x: number; z: number;
}

export interface Exposure {
  hurts(car: Mover, speed: number, side: number): boolean;
  leaps(car: Mover): boolean;
}

export interface Errand {
  kind: string;
  to: { x: number; z: number } | null;
  open: boolean;
  lent: boolean;
  reeling: boolean;
  crime: boolean;
  pose: Anim;
  vx: number; vz: number;
}

export interface Bystander {
  errand(): Errand;
  own(on: boolean): void;
  exposed(on: boolean): void;
  sense(dt: number, how: Exposure): Meeting | null;
  strike(m: Meeting): boolean;
  leap(m: Meeting): void;
  shove(car: Mover): void;
  release(): void;
}

export interface Roadside {
  readonly movers: readonly Mover[];
  watch(actor: Actor): Bystander | null;
}

declare module '../api.ts' {
  interface PedestriansService {
    roadside?: Roadside;
  }
}
declare module '../../../core/types.ts' {
  interface GameEvents {
    'ped:struck': { ped: Ped; byPlayer: boolean; x: number; y: number; z: number; cause?: 'vehicle' | 'punch'; speed?: number; vehicle?: Vehicle };
  }
}
