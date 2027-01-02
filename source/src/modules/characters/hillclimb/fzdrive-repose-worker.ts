import { evenAway, evenBuffers, type EvenJob } from '../lanes/mix/evenaway.ts';
import { fitBuffers } from '../lanes/mix/fitaway.ts';
import { buffers, run, type Job, type Posed } from './fzdrive-repose.ts';

self.onmessage = (e: MessageEvent<{ id: number; job: Job; even?: EvenJob }>) => {
  if (e.data.even) {
    let evened = null;
    try { evened = evenAway(e.data.even); } catch {   }
    (self as unknown as Worker).postMessage({ id: e.data.id, done: evened }, evened ? evenBuffers(evened) : []);
    return;
  }
  let done: Posed[] | null = null;
  try { done = run(e.data.job); } catch {   }
  (self as unknown as Worker).postMessage({ id: e.data.id, done }, done ? [...buffers(done), ...fitBuffers(done)] : []);
};
