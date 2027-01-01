import type { MakeLayer } from '../api.ts';
import { Escapes } from './escape.ts';

export const make: MakeLayer = ({ crowd }) => {
  const k = crowd.keepOut;
  return (k.escapes = new Escapes(crowd, k.areas, (a, o, w) => k.send(a, o, w)));
};
