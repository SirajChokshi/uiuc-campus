import * as TSL from 'three/tsl';
import type { TslNode as N } from '../../../../materials/api.ts';
import { KEPT, SHAPE, STORED, WORD } from './flag-bits.ts';

const T: N = TSL;
const { int } = T;
const shift = (from: number, to: number) => int(Math.log2(to / from));

export function flagWord(stored: N): N {
  const w = int(stored.mul(32767).add(65536.5)).bitAnd(int(0xffff));
  const top = w.bitAnd(int(SHAPE.trim)).shiftRight(shift(SHAPE.top, SHAPE.trim));
  const host = w.bitXor(top).bitAnd(int(STORED.host)).shiftLeft(shift(STORED.host, WORD.host));
  const authored = w.bitAnd(int(STORED.authored)).shiftLeft(shift(STORED.authored, WORD.authored));
  return T.float(w.bitAnd(int(KEPT)).bitOr(top).bitOr(host).bitOr(authored));
}
