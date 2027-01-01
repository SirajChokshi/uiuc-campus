import { Builder } from '../build-chunk.ts';
import { Model, type WorldInput } from '../model.ts';
import { reseat } from '../terrainfix/props/baked.ts';
import { isKept } from './wplan-state.ts';

const given = new WeakMap<Model, { input: WorldInput; off: number[] }>();

export function keepGiven(M: Model, off: number[]) { if (isKept(M)) given.set(M, { input: { ...M.input }, off }); }

export function localBuilder(M: Model, skip: number[]) {
  if (!isKept(M)) return new Builder(M, skip);
  const { input, off } = given.get(M) ?? { input: M.input, off: [] };
  const own = structuredClone(input), b = new Builder(new Model(own), skip, off);
  reseat(b.M, own.seated);
  return b;
}
