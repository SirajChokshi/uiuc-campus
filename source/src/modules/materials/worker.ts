import { buffers, finish, type Job } from './finish.ts';

self.onmessage = (e: MessageEvent<Job>) => {
  const f = finish(e.data);
  (self as unknown as Worker).postMessage(f, buffers(f.baked));
};
