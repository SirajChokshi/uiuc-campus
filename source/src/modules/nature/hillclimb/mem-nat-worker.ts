import { coderReady, encodeMesh, type Job } from './mem-nat-encode.ts';

self.onmessage = async (e: MessageEvent<Job>) => {
  const done = (await coderReady) ? encodeMesh(e.data) : null;
  const moved = done ? [done.pos, ...done.rest].flatMap((c) => (c ? [c.bytes.buffer] : [])) : [];
  (self as unknown as Worker).postMessage(done, moved);
};
