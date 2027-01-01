// Stand-ins for full-screen passes of the engine. The code and bindings of chosen passes are noted as they are
// made, a changed copy of each is compiled beside it, and while `live()` holds the copy is drawn in its place.

const FULL = /struct FsIn\s*\{[^}]*\};?\s*@vertex fn vs\(/;

/** Notes passes whose label `wants(label)` accepts. Call before those passes are made. */
export function watchPasses(d, wants) {
  const code = new WeakMap(), made = [], byPipe = new WeakMap(), groups = new WeakMap();
  const mk = d.createShaderModule, mkp = d.createRenderPipelineAsync, mkg = d.createBindGroup;
  let binding = null;
  const W = { made, byPipe, groups, on: [], raw: { module: (x) => mk.call(d, x), pipe: (x) => mkp.call(d, x) } };

  d.createShaderModule = function (desc) {
    const m = mk.call(this, desc);
    if (m && typeof desc?.label === 'string' && wants(desc.label) && typeof desc.code === 'string') code.set(m, desc);
    return m;
  };
  const note = (desc, p) => {
    const src = desc?.fragment && code.get(desc.fragment.module);
    if (!src || !p) return;
    const R = { label: src.label, code: src.code, desc, pipe: p };
    byPipe.set(p, R); made.push(R);
    for (const f of W.on) f(R);
  };
  d.createRenderPipelineAsync = function (desc) {
    const job = mkp.call(this, desc);
    if (!desc?.fragment || !code.has(desc.fragment.module)) return job;
    return job.then((p) => { note(desc, p); return p; });
  };
  d.createBindGroup = function (desc) {
    const g = mkg.call(this, desc);
    if (binding && g) groups.set(g, { R: binding, entries: Array.from(desc.entries, (e) => ({ binding: e.binding, resource: e.resource })) });
    return g;
  };
  /** Notes the groups `G` binds for watched passes. Call beneath the target pool. */
  W.follow = (G) => {
    const bind = G.bind;
    G.bind = function (P, list) {
      const R = P?.pipe && byPipe.get(P.pipe);
      if (!R) return bind.call(this, P, list);
      binding = R;
      try { return bind.call(this, P, list); } finally { binding = null; }
    };
  };
  return W;
}

export const isFull = (R) => R.desc.layout === 'auto' && R.desc.vertex?.entryPoint === 'vs' && R.desc.fragment?.entryPoint === 'fs'
  && R.desc.vertex.module === R.desc.fragment.module && !R.desc.depthStencil && FULL.test(R.code);

/** Compiles `code` with the targets of R. Resolves to { pipe, layout }. */
export async function variant(W, R, label, code, targets = R.desc.fragment.targets) {
  const module = W.raw.module({ label, code });
  const pipe = await W.raw.pipe({ label, layout: 'auto', vertex: { module, entryPoint: 'vs' }, fragment: { module, entryPoint: 'fs', targets } });
  return { pipe, layout: pipe.getBindGroupLayout(0) };
}

export const bindLike = (d, V, entries, more = []) => d.createBindGroup({ layout: V.layout, entries: [...entries, ...more] });

export function run(enc, pipe, group, desc) {
  const p = enc.beginRenderPass(desc);
  p.setPipeline(pipe); p.setBindGroup(0, group); p.draw(3); p.end();
}

export const swap = (s, a, b) => {
  if (typeof a === 'string' ? !s.includes(a) : !a.test(s)) throw new Error(`anchor missing: ${String(a).slice(0, 60)}`);
  return s.replace(a, () => b);
};
