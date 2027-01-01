
import type { Edge } from './graph.ts';
import { hashStr } from './util.ts';

export const placeKey = (x: number, z: number) => `${Math.round(x * 10)},${Math.round(z * 10)}`;

export const placeSeed = (x: number, z: number, salt = '') => hashStr(`${salt}${placeKey(x, z)}`);

export const edgeKey = (e: Pick<Edge, 'line'>) => {
  const p = e.line.p, a = p[0], b = p[p.length - 1];
  return `${placeKey(a[0], a[1])}>${placeKey(b[0], b[1])}`;
};
const seeds = new WeakMap<object, number>();
export function edgeSeed(e: Pick<Edge, 'line' | 'road'>): number {
  let s = seeds.get(e);
  if (s === undefined) seeds.set(e, (s = hashStr(`${e.road.id}:${edgeKey(e)}`)));
  return s;
}

export const itemKey = (it: { id: string; x: number; z: number }) => (/^w\d+$/.test(it.id) ? placeKey(it.x, it.z) : it.id);
