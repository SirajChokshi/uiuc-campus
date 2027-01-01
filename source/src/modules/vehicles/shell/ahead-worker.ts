import { moved, work, type Ask } from './ahead-work.ts';

self.onmessage = (e: MessageEvent<Ask>) => {
  const post = self as unknown as Worker;
  try { const m = work(e.data); post.postMessage(m, moved(m)); } catch { post.postMessage(null); }
};
