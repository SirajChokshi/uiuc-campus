import { prepare, type Job } from './decode.ts';

const ctx = self as unknown as Worker;
console.warn = console.error = console.log = () => {};
ctx.onmessage = (e: MessageEvent<{ job: Job }>) => {
  try {
    const out = prepare(e.data.job);
    const moved = [out.light.data.buffer, out.stats.open.buffer, ...(out.sky ? [out.sky.data.buffer] : [])] as ArrayBuffer[];
    ctx.postMessage({ out }, moved);
  } catch (err) {
    ctx.postMessage({ err: String((err as Error)?.message ?? err) });
  }
};
