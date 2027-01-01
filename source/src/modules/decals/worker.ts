import { compose, type Job } from './compose.ts';

self.onmessage = async (e: MessageEvent<Job>) => {
  const post = self as unknown as Worker;
  try {
    const tiles = await compose(e.data);
    post.postMessage({ tiles }, tiles.flatMap((t) => (t.surface ? [t.color.buffer, t.surface.buffer] : [t.color.buffer])) as ArrayBuffer[]);
  } catch (err) { post.postMessage({ err: String(err) }); }
};
