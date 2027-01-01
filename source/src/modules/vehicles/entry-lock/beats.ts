import type { Wear } from './wear.ts';

export interface Beats {
  tugs: readonly number[];
  set: number;
  heave: number;
  gives: number;
  end: number;
}

export const BEATS: Record<Wear, Beats> = {
  whole: { tugs: [0.17, 0.35], set: 0.46, heave: 0.72, gives: 1.12, end: 1.36 },
  loose: { tugs: [0.17], set: 0.3, heave: 0.62, gives: 0.62, end: 0.88 },
  bare: { tugs: [0.17], set: 0.3, heave: 0.6, gives: 0.92, end: 1.16 },
};
