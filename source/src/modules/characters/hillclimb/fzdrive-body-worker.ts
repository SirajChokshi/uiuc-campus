import { simplifierReady } from '../crowds/simplify.ts';
import { make, type Ask } from './fzdrive-body-pack.ts';

self.onmessage = async (e: MessageEvent<Ask>) => {
  const post = self as unknown as Worker;
  try {
    const ask = e.data;
    if (ask.crowd === 3 && !(await simplifierReady)) ask.crowd = -1;
    for (const [m, moved] of make(ask)) post.postMessage(m, moved);
  } finally { post.postMessage(null); }
};
