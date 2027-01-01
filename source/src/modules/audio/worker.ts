import { runJob, type Job } from './jobs.ts';
import { clearBank } from './score/voices.ts';

const REST = 15000;
let rest: ReturnType<typeof setTimeout> | undefined;

self.onmessage = (e: MessageEvent<{ id: number; job: Job }>) => {
  clearTimeout(rest);
  const done = runJob(e.data.job);
  (self as unknown as Worker).postMessage({ id: e.data.id, done }, done.pcm.ch.map((c) => c.buffer as ArrayBuffer));
  rest = setTimeout(clearBank, REST);
};
