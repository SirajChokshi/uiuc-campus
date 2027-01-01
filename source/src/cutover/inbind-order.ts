import type { Any } from './api.ts';




const numbered = /^nodeUniform(\d+)$/;
const rank = (u: Any) => { const m = numbered.exec(u.name ?? ''); return m ? +m[1] : -1; };
const byName = (a: Any, b: Any) => rank(a) - rank(b) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);

export function ofHome(ro: Any) {
  if (ro.material?._uber) return true;
  for (let o = ro.object; o; o = o.parent) if ((!o.parent || !o.parent.parent) && /^(home|early):/.test(o.name ?? '')) return true;
  return false;
}

export function steadyOrder(r: Any, Builder: Any, takes: (ro: Any) => boolean = ofHome) {
  const B = r._bindings, N = r._nodes, P = Builder?.prototype;
  if (typeof B?.getSharedBindGroup !== 'function' || !(B._sharedBindGroups instanceof WeakMap) || typeof N?._createNodeBuilder !== 'function' || typeof P?.sortBindingGroups !== 'function') return false;
  const mine = new WeakSet<object>(), shared = B.getSharedBindGroup, make = N._createNodeBuilder, sort = P.sortBindingGroups;
  const apart = new WeakMap<object, Map<unknown, Any>>();
  let building = false;

  B.getSharedBindGroup = function (g: Any, rc: Any = null) {
    if (!building && !mine.has(g)) return shared.call(this, g, rc);
    const u = g.bindings.find((b: Any) => b.isNodeUniformsGroup);
    if (!u) return shared.call(this, g, rc);
    const order: number[] = (building ? u.uniforms.slice().sort(byName) : u.uniforms).map((x: Any) => x.nodeUniform.node.id);
    const ctx = rc ?? r._currentRenderContext ?? r, all: WeakMap<object, Map<unknown, Any>> = this._sharedBindGroups;
    let cache = all.get(ctx);
    if (!cache) all.set(ctx, (cache = new Map()));
    const layout = order.join();
    apart.set(ctx, { has: (k: unknown) => cache!.has(`${k}|${layout}`), get: (k: unknown) => cache!.get(`${k}|${layout}`), set: (k: unknown, v: Any) => cache!.set(`${k}|${layout}`, v) } as Any);
    this._sharedBindGroups = apart;
    let out: Any;
    try { out = shared.call(this, g, ctx); } finally { this._sharedBindGroups = all; apart.delete(ctx); }
    const at = new Map(order.map((id, i) => [id, i]));
    u.uniforms.sort((a: Any, b: Any) => at.get(a.nodeUniform.node.id)! - at.get(b.nodeUniform.node.id)!);
    if (!mine.has(out)) {
      mine.add(out);
      const v = out.bindings.find((b: Any) => b.isNodeUniformsGroup);
      if (v.uniforms !== u.uniforms) v.uniforms.sort((a: Any, b: Any) => at.get(a.nodeUniform.node.id)! - at.get(b.nodeUniform.node.id)!);
      const d = this.get(out);
      d.cacheKey = `${d.cacheKey}|${layout}`;
    }
    return out;
  };
  N._createNodeBuilder = function (ro: Any, m: Any) {
    const b = make.call(this, ro, m);
    if (b && ro && takes(ro)) b.inbindOrder = true;
    return b;
  };
  P.sortBindingGroups = function () {
    if (!this.inbindOrder) return sort.call(this);
    building = true;
    try { return sort.call(this); } finally { building = false; }
  };
  return true;
}
