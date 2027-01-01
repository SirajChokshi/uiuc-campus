type Any = any;
const COMPUTE = 4;

class Pool {
  node: Any; home: Map<Any, Pool>; size: number; users = 1;
  data: Any;
  filled: Any; at = -1; view: Any = null;
  constructor(node: Any, home: Map<Any, Pool>, size: number, data: Any, filled: Any) {
    this.node = node; this.home = home; this.size = size; this.data = data; this.filled = filled;
    data._pool = this; home.set(node, this);
  }
}

export function shareArrays(r: Any) {
  const be = r.backend, binds = r._bindings, frame = r._nodes?.nodeFrame;
  if (be?.isWebGPUBackend !== true || !(be.data instanceof WeakMap) || !(frame?.updateMap instanceof WeakMap) || typeof binds?._createBindings !== 'function' ||
    typeof be.createUniformBuffer !== 'function' || typeof be.destroyUniformBuffer !== 'function' || typeof be.updateBinding !== 'function') return;
  const homes = new WeakMap<object, Map<Any, Pool>>();
  const create = binds._createBindings, make = be.createUniformBuffer, drop = be.destroyUniformBuffer, send = be.updateBinding;
  let home: Map<Any, Pool> | null = null;

  binds._createBindings = function (list: Any[]) {
    for (const bg of list) {
      const g = binds.get(bg), ctx = g.renderContext;
      if (g.bindGroup === undefined && ctx != null && ctx !== r) {
        home = homes.get(ctx) ?? null;
        if (home === null) homes.set(ctx, (home = new Map()));
      }
      try { create.call(this, [bg]); } finally { home = null; }
    }
  };

  be.createUniformBuffer = function (b: Any) {
    const n = b.nodeUniform, g = b.groupNode;
    if (home === null || b.isNodeUniformBuffer !== true || n?.isArrayBufferNode !== true || n.updateType !== 'render' || g?.shared !== true || g.updateType !== 'render' ||
      n.updateRanges.length !== 0 || (b.visibility & COMPUTE) !== 0 || be.has(b)) return make.call(this, b);
    const size = b.byteLength, p = home.get(n);
    if (p === undefined) { make.call(this, b); new Pool(n, home, size, be.get(b), frame._getMaps(frame.updateMap, n)); }
    else if (p.size !== size) make.call(this, b);
    else { be.data.set(b, p.data); p.users++; }
  };

  be.destroyUniformBuffer = function (b: Any) {
    const p: Pool | undefined = be.data.get(b)?._pool;
    if (p !== undefined) {
      if (--p.users > 0) { be.delete(b); return; }
      p.home.delete(p.node);
    }
    drop.call(this, b);
  };

  be.updateBinding = function (b: Any) {
    const p: Pool | undefined = b.isNodeUniformBuffer === true ? be.data.get(b)?._pool : undefined;
    if (p !== undefined) {
      const n = p.node, id = p.filled.renderId;
      if (id === frame.renderId && n.updateType === 'render' && n.updateRanges.length === 0) {
        if (p.at === id && p.view === n.value) return;
        p.at = id; p.view = n.value;
      } else p.at = -1;
    }
    send.call(this, b);
  };
}
