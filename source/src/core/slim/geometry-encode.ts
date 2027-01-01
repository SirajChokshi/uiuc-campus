import { MeshoptEncoder } from 'meshoptimizer/encoder';

import { perPiece } from './geometry-codec.ts';

const WORTH = 0.85;

export const coderReady: Promise<boolean> = MeshoptEncoder.supported ? MeshoptEncoder.ready.then(() => true, () => false) : Promise.resolve(false);

export function code(src: Uint8Array, stride: number): Uint8Array<ArrayBuffer> | null {
  const step = perPiece(stride) * stride, n = Math.ceil(src.byteLength / step), head = n * 4, parts: Uint8Array[] = [];
  let total = head;
  for (let o = 0; o < src.byteLength; o += step) {
    const len = Math.min(step, src.byteLength - o);
    const p = MeshoptEncoder.encodeVertexBufferLevel(src.subarray(o, o + len), len / stride, stride, 1, 1);
    parts.push(p); total += p.byteLength;
    if (total > src.byteLength * WORTH) return null;
  }
  const out = new Uint8Array(total), ends = new Uint32Array(out.buffer, 0, n);
  let at = head;
  parts.forEach((p, i) => { out.set(p, at); at += p.byteLength; ends[i] = at; });
  return out;
}
