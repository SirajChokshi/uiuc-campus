import { merge, type Job } from './pack.ts';
import { cutLighter, simplifierReady, type Cut, type Indices } from './simplify.ts';

self.onmessage = async (e: MessageEvent<{ id: number; job: Job } | { id: number; cut: Cut }>) => {
  await simplifierReady;
  if ('cut' in e.data) {
    let out: (Indices | null)[] = [];
    try { out = cutLighter(e.data.cut); } catch {   }
    (self as unknown as Worker).postMessage({ id: e.data.id, out }, out.flatMap((a) => (a ? [a.buffer as ArrayBuffer] : [])));
    return;
  }
  let out = null;
  try { out = merge(e.data.job); } catch {   }
  const moved = out ? [out.pos, out.nrm, out.uv, out.bind, out.more ?? null, out.look ?? null, out.color, out.surface, ...out.lods].flatMap((a) => (a ? [a.buffer as ArrayBuffer] : [])) : [];
  (self as unknown as Worker).postMessage({ id: e.data.id, out }, [...new Set(moved)]);
};
