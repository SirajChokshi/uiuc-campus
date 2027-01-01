
import type { Any } from './api.ts';

export function guardStore(r: Any, post: Any, count: () => void): () => void {
  const pass = post?.graph?.pass, kernel = post?.graph?.S?.store?.kernel, compute = r?.compute;
  if (!pass || !kernel || typeof compute !== 'function' || typeof pass.updateBefore !== 'function') return () => {};
  const own = Object.hasOwn(r, 'compute');
  let live = true;
  const mine = function (this: Any, node: Any, ...a: Any[]) {
    if (!live || node !== kernel) return compute.call(this, node, ...a);
    const had = Object.hasOwn(pass, 'updateBefore'), draw = pass.updateBefore;
    pass.updateBefore = () => { count(); return false; };
    try { return compute.call(this, node, ...a); } finally { if (had) pass.updateBefore = draw; else delete pass.updateBefore; }
  };
  r.compute = mine;
  return () => { live = false; if (r.compute === mine) { if (own) r.compute = compute; else delete r.compute; } };
}
