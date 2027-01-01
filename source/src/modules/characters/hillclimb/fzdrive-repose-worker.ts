import { fitBuffers } from '../lanes/mix/fitaway.ts';
import { buffers, run, type Job, type Posed } from './fzdrive-repose.ts';

self.onmessage = (e: MessageEvent<{ id: number; job: Job }>) => {
  let done: Posed[] | null = null;
  try { done = run(e.data.job); } catch {   }
  (self as unknown as Worker).postMessage({ id: e.data.id, done }, done ? [...buffers(done), ...fitBuffers(done)] : []);
};
