import type { Any } from './api.ts';
import type { Fit } from './exitwarm-pay.ts';


export interface Wanted { m: Any; inside: boolean; rank: number }

export interface WayOut {
  look(): boolean;
  readonly busy: boolean;
  push(ms: number): void;
  owes(): boolean;
  readonly flying: Promise<void> | null;
  drop(which: (rank: number) => boolean): void;
  owe(p: Any, chars: number, fit: Fit, rank: number): void;
}

export const tripcalm: {
  widen?: (list: Wanted[], home: Any) => Wanted[];
  widens?: () => boolean;
  drives?: () => boolean;
  way?: WayOut;
  leaving?: (home: Any, d: number, back: boolean) => boolean;
} = {};
