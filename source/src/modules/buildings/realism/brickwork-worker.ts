import { bakeRelief, type ReliefJob } from './brickwork-relief.ts';

self.onmessage = (e: MessageEvent<ReliefJob>) => {
  let out: Uint8Array | null = null;
  try { out = bakeRelief(e.data); } catch { out = null; }
  (self as unknown as Worker).postMessage(out, out ? [out.buffer as ArrayBuffer] : []);
};
