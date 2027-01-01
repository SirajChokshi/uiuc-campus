import { paint, type Job, type Pixels } from './paint.ts';

self.onmessage = (e: MessageEvent<{ id: number; job: Job }>) => {
  let out: Pixels[] | null = null;
  try { out = paint(e.data.job); } catch { out = null; }
  (self as unknown as Worker).postMessage({ id: e.data.id, out }, out ? out.map((p) => p.buffer) : []);
};
