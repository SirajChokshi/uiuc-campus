export type SkatePhase = 'off' | 'roll' | 'manual' | 'air' | 'grind' | 'bail';

export type TrickKind = 'ollie' | 'flip' | 'grab' | 'grind' | 'manual' | 'spin' | 'gap';

export interface SkateSession {
  maxMult?: number;
  worth?(trick: { base: string; kind: TrickKind }, times: number): number;
  dodge?: boolean;
}

export interface SkateService {
  readonly riding: boolean;
  mount?(): boolean;
  dismount?(opts?: {   stop?: boolean }): void;
  forbid?(why: string): () => void;
  readonly forbidden?: string | null;
  held?: boolean;
  session?: SkateSession | null;
  bank?(): number;
  readonly phase?: SkatePhase;
  readonly speed?: number;
  readonly combo?: { readonly points: number; readonly count: number };
  quiet?: boolean;
}

declare module '../../core/types.ts' {
  interface Services { skate: SkateService; }
  interface GameEvents {
    'skate:trick': { name: string; points: number; x: number; z: number;   base?: string; kind?: TrickKind;   spin?: number };
    'skate:combo': { points: number; count: number };
    'skate:bail': { x?: number; z?: number; reason?: string };
    'skate:mount': {};
    'skate:dismount': {};
  }
}
