import { packTexels, unpackTexels, type UnpackJob } from './texel-pack.ts';

self.onmessage = (e: MessageEvent<Uint8Array | UnpackJob>) => {
  const m = e.data, out = m instanceof Uint8Array ? packTexels(m) : unpackTexels(m.packed, m.size);
  (self as unknown as Worker).postMessage(out, out ? [out.buffer as ArrayBuffer] : []);
};
