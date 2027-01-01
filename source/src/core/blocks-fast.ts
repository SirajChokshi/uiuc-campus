
import { encodeChain, type Mip } from './bc7.ts';
import { kernel } from './bc-kernel.ts';
import code from './bc7-wasm.ts';
import { encodeAgain, encodeOnce } from './slim/encoder-bc7.ts';

const simd = kernel(code);

export function encodeFast(levels: Mip[], apart = false): Mip[] {
  const k = simd();
  if (!k) return encodeChain(levels);
  const encode = (d: Uint8Array, w: number, h: number) => k.encode(apart ? 1 : 0, 16, d, w, h);
  const top = levels.length > 1 ? encodeAgain : encodeOnce;
  return levels.map(({ data, width, height }, i) => ({ data: i ? encode(data, width, height) : top(encode, data, width, height, apart), width, height }));
}
