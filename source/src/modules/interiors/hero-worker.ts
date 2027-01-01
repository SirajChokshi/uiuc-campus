import { answer, type Ask } from './hero-jobs.ts';

self.onmessage = (e: MessageEvent<Ask>) => {
  const [reply, moved] = answer(e.data);
  (self as unknown as Worker).postMessage(reply, moved as ArrayBuffer[]);
};
