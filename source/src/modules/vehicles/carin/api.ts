
import type { V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Actor } from '../../pedestrians/api.ts';
import type { Vehicle } from '../api.ts';
import type { Car } from '../vehicle.ts';

export interface WayIn {
  side: number;
  across: boolean;
}

export type Temper = 'timid' | 'wary' | 'bold';
export type Style = 'haul' | 'yield' | 'scramble' | 'pushed';

export interface Plan {
  temper: Temper;
  style: Style;
  struggle: number;
  angry: boolean;
}

export interface JackView {
  readonly ctx: Ctx;
  readonly v: Car;
  readonly plan: Plan;
  readonly side: number;
  readonly haul: boolean;
  readonly t: number;
  readonly driver: V3;
  rate: number;
  struggle: number;
  sway: number;
  held: number;
}

export type JackBeat = 'start' | 'grab' | 'struggle' | 'tug' | 'freed' | 'out' | 'seated' | 'end';

export interface Beat { dur: number; until?: () => boolean }

export interface After {
  readonly ctx: Ctx;
  readonly v: Car;
  readonly a: Actor;
  readonly plan: Plan;
  readonly line: string;
  go(to: V3, speed: number, max?: number, within?: number): Beat;
  flee(from: V3, distance: number, time: number): Beat;
  curb(p: V3): V3 | null;
  act(name: string, fallback: string, look?: V3, dur?: number): Beat;
  leave(): Generator<Beat>;
  confront(): Generator<Beat>;
  resign(): Generator<Beat>;
  report(): Generator<Beat>;
}

declare module '../../../core/types.ts' {
  interface GameEvents {
    'vehicle:carjack': { vehicle: Vehicle; beat: JackBeat; plan: Plan; side: number };
  }
}
