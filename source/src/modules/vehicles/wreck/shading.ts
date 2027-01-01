
import type { Extra } from './table.ts';

type N = any;

export interface Body {
  extra: Extra;
  hl: N; hw: N;
  ends: N; flanks: N;
  seed: N;
  rig: N;
}

export interface Wound { end: N; flank: N; cave: N; hl: N; hw: N; dead: N; alive: N; seed: N; bare: N; extra: Extra }

export interface Marks { fold: N; scuff: N; gouge: N; chip: N; hollow: N }

export interface Shading {
  shape?(b: Body): (q: N, move: N) => N;
  pose?(at: N, n: N, b: Body): { move: N; tilt: N };
  marks?(m: Marks, w: Wound, detail: boolean): Marks;
}
