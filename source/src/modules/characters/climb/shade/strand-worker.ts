import { strandPixels } from './strand-pixels.ts';

self.onmessage = (e: MessageEvent<{ id: number; px: Uint8ClampedArray; w: number; h: number }>) => {
  const { id, px, w, h } = e.data;
  let out: Uint8Array | null = null;
  try { out = strandPixels(px, w, h); } catch {   }
  (self as unknown as Worker).postMessage({ id, out }, out ? [out.buffer as ArrayBuffer] : []);
};
