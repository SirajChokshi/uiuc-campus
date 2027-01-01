import type { XZ } from '../../../../core/data.ts';
import type { Mouth } from '../../packs/roadtrips/banter.ts';
import type { Wish } from '../../packs/roadtrips/rules.ts';
import type { Sight } from '../../packs/roadtrips/scenic.ts';
import type { Person } from '../../packs/roadtrips/trip.ts';

export type Visit = Sight & { seen: boolean; off?: () => void };

export interface Inner {
  rider: Person | null;
  chatter: string[];
  wait: number;
  wishIn: number;
  wishes: Wish[];
  chosen: boolean;
  looking: Visit | null;
  snapped: boolean;
  informed: boolean;
  final?: XZ;
  leaving: Person[];
  ouch: boolean; bruised: number; rest: number;
  mark(v: Visit): void;
  closest(byRoad?: boolean): Visit;
  aimFor(v: Visit): void;
  cycle(): void;
  aboard(): void;
  stunt(c: string, size?: number): void;
  cue(c: string, rest?: number, max?: number): boolean;
  drop(): void;
  goalText(a: unknown): string;
}
export const HOOKS = ['mark', 'closest', 'aimFor', 'cycle', 'aboard', 'stunt', 'cue', 'drop', 'gaze', 'look', 'goalText'] as const;
export const inner = (t: object) => t as Inner;
export const mouthOf = (talk: object) => talk as { mouth: Mouth };
