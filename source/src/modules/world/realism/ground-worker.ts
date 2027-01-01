import { run, type PackJob } from './ground-pack.ts';

const ctx = self as unknown as Worker;
ctx.onmessage = async (e: MessageEvent<{ id: number; job: PackJob }>) => {
  try {
    const p = await run(e.data.job);
    ctx.postMessage({ id: e.data.id, p }, [...p.color, ...p.relief].map((d) => d.buffer as ArrayBuffer));
  } catch (err) { ctx.postMessage({ id: e.data.id, err: String(err) }); }
};
