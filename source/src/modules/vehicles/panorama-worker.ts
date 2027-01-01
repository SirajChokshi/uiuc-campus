import { Painter, type View } from './panorama-away.ts';

const painter = new Painter();
self.onmessage = (e: MessageEvent<View>) => {
  const post = self as unknown as Worker;
  try {
    const p = painter.paint(e.data);
    post.postMessage(p, [p.ring.buffer, p.depth.buffer]);
  } catch { post.postMessage(null); }
};
