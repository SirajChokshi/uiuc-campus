import { fill, type Job, type Made } from './fill.ts';

const post = self as unknown as Worker;

self.onmessage = (e: MessageEvent<{ id: number; job: Job }>) => {
  const { id, job } = e.data;
  let made: Made[] | null = null;
  try { made = fill(job); } catch {   }
  const M = made?.[0]?.measured;
  post.postMessage({ id, made, back: job.data }, [job.data, ...(made ?? []).flatMap((q) => [q.buf.buffer as ArrayBuffer, q.idx.buffer as ArrayBuffer]),
    ...(M ? [M.boxes.buffer as ArrayBuffer, ...M.hidden.flatMap((h) => (h ? [h.buffer as ArrayBuffer] : []))] : [])]);
};
post.postMessage({ id: -1 });
