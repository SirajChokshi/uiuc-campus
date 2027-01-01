import type { P3 } from '../../../meta.ts';
import { steps, type Placed } from './near.ts';
import { survey, type Mount } from './optics.ts';

export interface Survey { lamps: P3[]; below: number[]; placed: Placed[] }

export function mounts({ lamps, below, placed }: Survey): Mount[] {
  const it = steps(lamps, placed);
  for (;;) { const r = it.next(); if (r.done) return r.value.map((n, i) => survey(n, below[i])); }
}
