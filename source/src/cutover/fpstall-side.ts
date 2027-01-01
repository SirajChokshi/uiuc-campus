import type { Any } from './api.ts';
import type { DoorFrame, DoorHooks } from './door-ext.ts';
import { wrap } from './doorlight-hooks.ts';
import { Mixer, weightsOf, whole, type Weights } from './doorlight-mix.ts';





const NONE = 4;
const DST = 2, BIND = 4, ATTACH = 16;

export const SHARES =   `
struct U { w: vec4f, k: vec4f };   // w: street, interior, shared, shared on; k: mask on, coverage without one
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var mask: texture_2d<f32>;
@group(0) @binding(2) var prior: texture_depth_2d;
@group(0) @binding(3) var later: texture_depth_2d;
@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}
@fragment fn fs(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let q = vec2i(p.xy);
  if (textureLoad(later, q, 0) < textureLoad(prior, q, 0)) { return vec4f(1.0, 0.0, 0.0, 1.0); }
  var m = vec2f(u.k.y, 0.0);
  if (u.k.x > 0.5) { m = clamp(textureLoad(mask, q, 0).rg, vec2f(0.0), vec2f(1.0)); }
  return vec4f(mix(mix(u.w.x, u.w.y, m.x), u.w.z, m.y * u.w.w), 0.0, 0.0, 1.0);
}`;
const PLAIN: Weights = { street: 0, inside: 1, shared: 1 };

interface Ext { side: ((root: Any, view: Any) => Any) | null; hooks: DoorHooks[]; core: { views: Any } | null }
interface Mask { view: GPUTextureView; width: number; height: number; texture?: GPUTexture }

const under = (o: Any, root: Any) => { for (; o; o = o.parent) if (o === root) return true; return false; };

export function overBoth(ext: Ext, root: Any, dev: GPUDevice, onView?: (fn: (view: Any) => void) => void) {
  const stats = { kept: 0, off: false };
  const other = ext.side, keep = new Keep(dev, root, stats);
  ext.side = (o, view) => (o === root && keep.ready ? 'both' : other?.(o, view));
  let held: Any = null;
  onView?.((view) => { if (!view) keep.free(); });
  ext.hooks.push({
    begin(f) {
      keep.f = null; keep.done = false;
      const V = ext.core?.views;
      if (stats.off || !V?.I?.sight || typeof V.skips !== 'function') return;
      if (V !== held) {
        held = V;
        const S = V.splitter;
        if (typeof S?.draw !== 'function' || typeof S.between !== 'function' || typeof S.fit !== 'function') { keep.fail('doorways are not split here'); return; }
        wrap(V, 'skips', (was) => (o: Any, pass: string) => {
          if (o === root && keep.ready && V.routed && (pass === 'main' || V.I.sight.street)) return !!V.I.sight.street;
          return was.call(V, o, pass);
        });
        wrap(S, 'draw', (was) => (plan: Any, L: Any, draw: Any) => keep.draw(S, was, plan, L, draw));
      }
      if (f.split) keep.begin(f);
      if (!keep.f && f.eye === 'inside') keep.free();
    },
    end() { keep.f = null; keep.done = false; },
  });
  wrap(Mixer.prototype, 'target', (was) => function (this: Mixer, w: number, h: number) { keep.mixer = this; return was.call(this, w, h); });
  void keep.prepare();
  return stats;
}

class Keep {
  f: DoorFrame | null = null;
  done = false;
  mixer: Mixer | null = null;
  private dev: GPUDevice;
  private root: Any;
  private stats: { kept: number; off: boolean };
  private pipe: GPURenderPipeline | null = null;
  private buf!: GPUBuffer;
  private none!: GPUTextureView;
  private U = new Float32Array(8);
  private W: Weights = { street: 1, inside: 1, shared: 1 };
  private T: { z: GPUTexture; before: GPUTexture; after: GPUTexture; out: GPUTexture; mask: Mask; desc: GPURenderPassDescriptor; key: Any; g: GPUBindGroup | null } | null = null;
  private mine: Any[] = [];

  constructor(dev: GPUDevice, root: Any, stats: { kept: number; off: boolean }) { this.dev = dev; this.root = root; this.stats = stats; }

  get ready() { return !!this.pipe && !this.stats.off; }

  async prepare() {
    try {
      const d = this.dev, module = d.createShaderModule({ label: 'fpstall.shares', code: SHARES });
      const pipe = await d.createRenderPipelineAsync({ label: 'fpstall.shares', layout: 'auto', vertex: { module, entryPoint: 'vs' }, fragment: { module, entryPoint: 'fs', targets: [{ format: 'rg8unorm' }] } });
      this.buf = d.createBuffer({ label: 'fpstall.shares', size: 32, usage: 0x48 });
      this.none = d.createTexture({ label: 'fpstall.none', size: [1, 1], format: 'rg8unorm', usage: BIND }).createView();
      const t = d.createTexture({ size: [1, 1], format: 'rg8unorm', usage: ATTACH }), enc = d.createCommandEncoder({ label: 'fpstall.warm' });
      const e = enc.beginRenderPass({ colorAttachments: [{ view: t.createView(), loadOp: 'clear', storeOp: 'discard' }] });
      e.setPipeline(pipe); e.end();
      d.queue.submit([enc.finish()]);
      try { await d.queue.onSubmittedWorkDone(); } finally { t.destroy(); }
      this.pipe = pipe;
      const self = this;
      wrap(Mixer.prototype, 'mix', (was) => function (this: Any, canvas: GPUTextureView, w: Weights, mask: Mask | null, shared: boolean, fill: number) {
        const mine = self.done ? self.shares(w, mask, shared, fill) : null;
        self.done = false;
        return mine ? was.call(this, canvas, PLAIN, mine, false, fill) : was.call(this, canvas, w, mask, shared, fill);
      });
    } catch (e) { this.fail(e); }
  }

  fail(e: unknown) { this.stats.off = true; this.done = false; this.free(); console.warn('[fpstall] doorway views keep their own sides', e); }

  begin(f: DoorFrame) {
    const w = weightsOf(f.view.spec as Any, this.W);
    if (this.pipe && f.onto && w && !whole(w)) this.f = f;
  }

  draw(S: Any, was: Any, plan: Any, L: Any, draw: (l: Any[], p?: Any) => void) {
    const mine = this.mine;
    mine.length = 0;
    if (this.f && !this.stats.off) for (const it of L.opaque as Any[]) if (under(it.object, this.root) && plan.where(it.object, false) !== NONE) mine.push(it);
    if (!mine.length) return was.call(S, plan, L, draw);
    const where = plan.where, root = this.root;
    plan.where = (o: Any, clear: boolean) => (!clear && under(o, root) ? NONE : where(o, clear));
    try { was.call(S, plan, L, draw); } finally { plan.where = where; }
    let T: NonNullable<Keep['T']> | null = null;
    try {
      const t = (T = this.fit(S.fit(plan.inside).z));
      S.between((e: GPUCommandEncoder) => e.copyTextureToTexture({ texture: t.z }, { texture: t.before }, [t.z.width, t.z.height]));
    } catch (e) { T = null; this.fail(e); }
    draw(mine);
    mine.length = 0;
    if (!T) return;
    const t = T;
    try {
      S.between((e: GPUCommandEncoder) => {
        e.copyTextureToTexture({ texture: t.z }, { texture: t.after }, [t.z.width, t.z.height]);
        if (S.covered) this.mixer?.uncover(e, t.z, t.before, S.covered.view);
      });
      this.done = true;
    } catch (e) { this.fail(e); }
  }

  private fit(z: GPUTexture) {
    if (this.T?.z === z) return this.T;
    this.free();
    const d = this.dev, size = [z.width, z.height];
    const depth = (label: string) => d.createTexture({ label, size, format: z.format, usage: DST | BIND });
    const out = d.createTexture({ label: 'fpstall.shares', size, format: 'rg8unorm', usage: ATTACH | BIND }), view = out.createView();
    return (this.T = {
      z, before: depth('fpstall.before'), after: depth('fpstall.after'), out, mask: { view, texture: out, width: z.width, height: z.height },
      desc: { label: 'fpstall.shares', colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] }, key: null, g: null,
    });
  }

  private shares(w: Weights, mask: Mask | null, shared: boolean, fill: number): Mask | null {
    const T = this.T, d = this.dev;
    if (!T || !this.pipe || (mask?.view && (mask.width !== T.z.width || mask.height !== T.z.height))) return null;
    try {
      const m = mask?.view ?? this.none, U = this.U;
      U[0] = w.street; U[1] = w.inside; U[2] = w.shared; U[3] = mask?.view && shared ? 1 : 0; U[4] = mask?.view ? 1 : 0; U[5] = fill;
      d.queue.writeBuffer(this.buf, 0, U);
      if (T.key !== m || !T.g) {
        T.key = m;
        T.g = d.createBindGroup({ layout: this.pipe.getBindGroupLayout(0), entries: [{ buffer: this.buf }, m, T.before.createView(), T.after.createView()].map((resource, binding) => ({ binding, resource })) });
      }
      const enc = d.createCommandEncoder({ label: 'fpstall.shares' }), e = enc.beginRenderPass(T.desc);
      e.setPipeline(this.pipe); e.setBindGroup(0, T.g); e.draw(3); e.end();
      d.queue.submit([enc.finish()]);
      this.stats.kept++;
      return T.mask;
    } catch (e) { this.fail(e); return null; }
  }

  free() {
    if (this.T) for (const t of [this.T.before, this.T.after, this.T.out]) t.destroy();
    this.T = null;
  }
}
