


type Any = any;

const NONE = 4, BOTH = 2;

export const MARK =   `
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}
@group(0) @binding(0) var before: texture_depth_2d;
@group(0) @binding(1) var after: texture_depth_2d;
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let q = vec2i(p.xy);
  if (textureLoad(after, q, 0) >= textureLoad(before, q, 0)) { discard; }
  return vec4f(1.0, 0.0, 0.0, 1.0);
}`;

export const isLeaf = (o: Any): boolean => o.userData?.walkinLeaf === true || !!o.name?.startsWith?.('walkin-leaf:');

export const under = (o: Any, root: Any): boolean => { for (let n = o; n; n = n.parent) if (n === root) return true; return false; };

export interface MarkStats { marked: number; leaves: number; passes: number; spared?: number }

export class LeafMask {
  private S: Any; private dev: GPUDevice; private on: () => boolean; private stats: MarkStats;
  private pipe: GPURenderPipeline | null = null;
  private job: Promise<boolean> | null = null;
  private T: { M: Any; g: GPUBindGroup; desc: GPURenderPassDescriptor } | null = null;
  private list: Any[] = [];
  private kept: Any[] = [];
  body: () => Any = () => null;

  constructor(S: Any, on: () => boolean, stats: MarkStats) { this.S = S; this.dev = S.dev; this.on = on; this.stats = stats; }

  static can(S: Any) { return !!S?.dev && ['draw', 'between', 'coverOf', 'fit'].every((k) => typeof S[k] === 'function') && Array.isArray(S.both); }

  get ready() { return !!this.pipe; }

  private desc(): GPURenderPipelineDescriptor {
    const module = this.dev.createShaderModule({ label: 'dxleaf.mark', code: MARK });
    return { label: 'dxleaf.mark', layout: 'auto', vertex: { module, entryPoint: 'vs' }, fragment: { module, entryPoint: 'fs', targets: [{ format: 'rg8unorm' }] } };
  }

  private now() {
    try {
      if (!this.pipe && typeof this.dev.createRenderPipeline === 'function') { this.pipe = this.dev.createRenderPipeline(this.desc()); this.stats.passes++; }
    } catch {   }
  }

  prepare(): Promise<boolean> {
    return (this.job ??= (async () => {
      const d = this.dev, pipe = this.pipe ?? await d.createRenderPipelineAsync(this.desc());
      const t = d.createTexture({ size: [1, 1], format: 'rg8unorm', usage: 0x10 }), enc = d.createCommandEncoder({ label: 'dxleaf.warm' });
      const e = enc.beginRenderPass({ colorAttachments: [{ view: t.createView(), loadOp: 'clear', storeOp: 'discard' }] });
      e.setPipeline(pipe); e.end(); d.queue.submit([enc.finish()]);
      try { await d.queue.onSubmittedWorkDone(); } finally { t.destroy(); }
      if (!this.pipe) { this.pipe = pipe; this.stats.passes++; }
      return true;
    })().catch((e) => { console.warn('[dxleaf] marking leaves is off', e); return false; }));
  }

  install() {
    const S = this.S, draw = S.draw, self = this;
    S.draw = function (plan: Any, L: Any, put: (l: Any[], p?: Any) => void) { return self.draw(draw, plan, L, put); };
  }

  private draw(draw: Any, plan: Any, L: Any, put: (l: Any[], p?: Any) => void) {
    const S = this.S, list = this.list;
    if (!this.on()) return draw.call(S, plan, L, put);
    list.length = 0;
    const where = plan.where, body = this.body();
    const kept = (o: Any, clear: boolean) => {
      const k = where(o, clear);
      if (body && k !== BOTH && under(o, body)) return BOTH;
      return isLeaf(o) && k === NONE ? BOTH : k;
    };
    if (!plan.mask) {
      plan.where = kept;
      try { return draw.call(S, plan, L, put); } finally { plan.where = where; }
    }
    for (const it of L.opaque as Any[]) if (isLeaf(it.object) && kept(it.object, false) === BOTH) list.push(it);
    if (list.length && !this.pipe) { void this.prepare(); this.now(); }
    if (!list.length || !this.pipe) {
      plan.where = kept; list.length = 0;
      try { return draw.call(S, plan, L, put); } finally { plan.where = where; }
    }
    if (body) for (const it of L.opaque as Any[]) if (under(it.object, body) && where(it.object, false) !== BOTH) { this.stats.spared = (this.stats.spared ?? 0) + 1; break; }
    plan.where = (o: Any, clear: boolean) => {
      const k = kept(o, clear);
      return !clear && k === BOTH && isLeaf(o) ? NONE : k;
    };
    try { draw.call(S, plan, L, put); } finally { plan.where = where; }
    const K = S.fit(plan.inside), M = S.coverOf(K);
    if (this.T?.M !== M) this.T = {
      M,
      g: this.dev.createBindGroup({ layout: this.pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: M.mid.createView() }, { binding: 1, resource: K.zv }] }),
      desc: { label: 'dxleaf.mark', colorAttachments: [{ view: M.out.view, loadOp: 'load', storeOp: 'store' }] },
    };
    const T = this.T!;
    S.between((e: GPUCommandEncoder) => {
      if (!S.covered) { e.beginRenderPass({ colorAttachments: [{ view: M.out.view, loadOp: 'clear', storeOp: 'store', clearValue: [plan.inside ? 1 : 0, 0, 0, 1] }] }).end(); S.covered = M.out; }
      e.copyTextureToTexture({ texture: K.z }, { texture: M.mid }, [K.w, K.h]);
    });
    const was = this.kept;
    for (const it of list) {
      const m = it.material;
      if (m && (m.depthTest === false || m.depthWrite === false)) { was.push(m, m.depthTest, m.depthWrite); m.depthTest = m.depthWrite = true; }
    }
    try { put(list); } finally {
      for (let i = 0; i < was.length; i += 3) { was[i].depthTest = was[i + 1]; was[i + 1].depthWrite = was[i + 2]; }
      was.length = 0;
    }
    S.between((e: GPUCommandEncoder) => { const p = e.beginRenderPass(T.desc); p.setPipeline(this.pipe!); p.setBindGroup(0, T.g); p.draw(3); p.end(); });
    this.stats.marked++; this.stats.leaves = list.length;
    list.length = 0;
  }
}
