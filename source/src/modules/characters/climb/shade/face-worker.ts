import { shapeFace, type ShapeJob, type ShapeOut } from './face-shape.ts';

self.onmessage = (e: MessageEvent<{ id: number; job: ShapeJob }>) => {
  let out: ShapeOut | null = null;
  try { out = shapeFace(e.data.job); } catch {   }
  (self as unknown as Worker).postMessage({ id: e.data.id, out }, out ? out.occ.map((o) => o.buffer as ArrayBuffer) : []);
};
