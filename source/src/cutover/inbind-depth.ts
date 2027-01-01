import type { Any } from './api.ts';




export function deepen(rc: Any, t: Any) {
  if (!rc || !t || typeof t.depthBuffer !== 'boolean' || (rc.renderTarget && rc.renderTarget !== t)) return false;
  const depth = t.depthBuffer, stencil = !!t.stencilBuffer;
  if (rc.depth === depth && !!rc.stencil === stencil) return false;
  rc.depth = depth; rc.stencil = stencil;
  return true;
}

export function keepDepth(r: Any, target: () => Any) {
  const seen = { mended: 0 }, begin = r._beginPreCompile, pipes = r._pipelines, get = pipes.getForRender;
  const mend = (rc: Any, t: Any) => { if (rc && t && rc.depth !== t.depthBuffer && t === target() && deepen(rc, t)) seen.mended++; };
  r._beginPreCompile = function (st: Any) {
    mend(st.renderContext, st.renderTarget);
    return begin.call(this, st);
  };
  pipes.getForRender = function (ro: Any, promises?: Any) {
    if (promises && ro.context?.depth === false) mend(ro.context, ro.context.renderTarget ?? r._renderTarget);
    return get.call(this, ro, promises ?? null);
  };
  return seen;
}
