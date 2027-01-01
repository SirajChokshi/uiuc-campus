import { buffersOf, computeLight, type LightJob } from './preload-light.ts';

const ctx = self as unknown as Worker;
ctx.onmessage = ({ data }: MessageEvent<LightJob>) => {
  try { const done = computeLight(data); ctx.postMessage({ done }, buffersOf(done)); } catch (err) { ctx.postMessage({ err: String(err) }); }
};

ctx.postMessage({ up: true });
