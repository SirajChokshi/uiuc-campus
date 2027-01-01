import type { Done, Job } from './shell-ahead.ts';
import { shellOf } from './shell.ts';
import { canSimplify, simplifierReady } from './simplify.ts';

self.onmessage = async (e: MessageEvent<{ id: number; job: Job }>) => {
  const post = self as unknown as Worker, { id, job } = e.data;
  await simplifierReady;
  let done: Done | null = null;
  try { if (canSimplify()) done = job.hulls.map(shellOf); } catch {   }
  post.postMessage({ id, done }, done ? done.flatMap((s) => ([s.pos.buffer, s.idx.buffer] as ArrayBuffer[])) : []);
};
