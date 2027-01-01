import { packWalk, unpackRoads, walkBuffers, type Roads } from './fzdrive-walk-pack.ts';

self.onmessage = (e: MessageEvent<Roads>) => {
  const post = self as unknown as Worker;
  try { const w = packWalk(unpackRoads(e.data)); post.postMessage(w, walkBuffers(w)); } catch { post.postMessage(null); }
};
