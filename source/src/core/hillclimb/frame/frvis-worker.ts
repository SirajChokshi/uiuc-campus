import { solve, type Fit, type FitJob } from './frvis-fit.ts';

const ctx = self as unknown as Worker;
ctx.onmessage = ({ data }: MessageEvent<FitJob>) => {
  let out: Fit | null = null;
  try { out = solve(data); } catch (e) { console.warn('[occluders]', e); }
  ctx.postMessage(out);
};
