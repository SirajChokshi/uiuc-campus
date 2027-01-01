import type { Cuts } from '../cuts/plan.ts';
import type { Cell } from '../cuts/shape.ts';
import type { Model } from '../model.ts';

type Open = Pick<Cuts, 'openings'>;
const opened = new WeakMap<Model, Open>();
export const openFor = (M: Model, o: Open) => { opened.set(M, o); };

export function withCreek(M: Model, C: Cuts): Cuts {
  const o = opened.get(M);
  if (!o) return C;
  const both: Open = { openings: (a, b, c, d): Cell[] => [...C.openings(a, b, c, d), ...o.openings(a, b, c, d)] };
  return both as Cuts;
}

export const creekOpenings = (M: Model) => opened.get(M) as Cuts | undefined;
