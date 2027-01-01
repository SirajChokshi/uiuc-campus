import type { CodeJob } from './geometry-codec.ts';
import { code, coderReady } from './geometry-encode.ts';

self.onmessage = async (e: MessageEvent<CodeJob>) => {
  const out = (await coderReady) ? code(e.data.src, e.data.stride) : null;
  (self as unknown as Worker).postMessage(out, out ? [out.buffer] : []);
};
