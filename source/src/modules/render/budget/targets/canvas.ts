import type { N } from '../../tsl.ts';

export function bareCanvas(r: N) {
  if (r.depth !== true || r.stencil || r.needsFrameBufferTarget !== true) return false;
  const data = r._canvasTarget && r.backend.has(r._canvasTarget) ? r.backend.get(r._canvasTarget) : null;
  if (data?.descriptor) return false;
  r.depth = false;
  return true;
}
