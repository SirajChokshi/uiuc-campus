import type { Vehicle } from '../api.ts';

export type HitKind = 'rear' | 'side' | 'tbone' | 'headon' | 'pit';
export type TakedownCause = 'wreck' | 'pit' | 'pin' | 'box' | 'surrender';
export type TakedownState = 'free' | 'shaken' | 'spinning' | 'held' | 'down';
export type Flank = 'left' | 'right';
export interface Spot3 { x: number; y: number; z: number }

export interface TakedownOpts {
  attackers?: () => readonly (Vehicle | null | undefined)[];
  toughness?: number;
  holdTime?: number;
  pitEase?: number;
  wreckEnds?: boolean;
  holdEnds?: boolean;
  showDamage?: boolean;
  feedback?: boolean;
  name?: string;
  tag?: string;
  onSeize?(): void;
  onResume?(): void;
}

export interface Takedown {
  readonly target: Vehicle;
  readonly tag: string;
  readonly integrity: number;
  readonly state: TakedownState;
  readonly down: boolean;
  readonly cause: TakedownCause | null;
  readonly seized: boolean;
  readonly pace: number;
  readonly hold: number;
  readonly holdKind: 'pin' | 'box' | null;
  readonly pitReady: { by: Vehicle; flank: Flank } | null;
  hurt(amount: number, by?: Vehicle | null): void;
  finish(cause?: TakedownCause, by?: Vehicle | null): void;
  release(): void;
}

export interface TakedownService {
  engage(target: Vehicle, opts?: TakedownOpts): Takedown;
  of(target: Vehicle | null | undefined): Takedown | null;
  readonly all: readonly Takedown[];
}

interface Base { takedown: Takedown; target: Vehicle; by: Vehicle | null; tag: string }
export interface TakedownHit extends Base {
  kind: HitKind;
  speed: number;
  damage: number;
  at: Spot3;
}
export interface TakedownPit extends Base { flank: Flank;   quality: number; speed: number }
export interface TakedownHold extends Base { kind: 'pin' | 'box'; progress: number }
export interface TakedownEnd extends Base { cause: TakedownCause }

declare module '../../../core/types.ts' {
  interface Services { takedown?: TakedownService; }
  interface GameEvents {
    'takedown:engaged': Base;
    'takedown:hit': TakedownHit;
    'takedown:pitwarn': Base & { flank: Flank; seconds: number };
    'takedown:pit': TakedownPit;
    'takedown:recovered': Base;
    'takedown:holding': TakedownHold;
    'takedown:escaped': TakedownHold;
    'takedown:pinned': Base;
    'takedown:boxed': Base;
    'takedown:disabled': TakedownEnd;
    'takedown:released': Base;
  }
}
