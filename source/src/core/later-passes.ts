



import * as THREE from 'three/webgpu';


type Any = any;

const GAP = 30;
const HELD = 64;

export type LaterDraw = readonly [target: THREE.RenderTarget, mesh: THREE.Object3D, mrt?: Any] | { make(): readonly LaterDraw[] } | { isRTTNode: boolean } | ((r: THREE.WebGPURenderer) => void);

export interface LaterHost {
  track(q: Promise<void>): void;
  pin(key: unknown, state: Any, pipe: Any): () => void;
}

let pending: LaterDraw[] = [];
let live: LaterPasses | null = null;

export function drawnLater(...draws: LaterDraw[]) {
  const list = live ? live.todo : pending;
  for (const d of draws) if (d && list.length < HELD) list.push(d);
}

interface Fit { colors: (string | null)[]; depth?: string; samples: number }

function bindOnce(dev: Any, pipe: Any, { colors, depth, samples }: Fit): Promise<void> {
  const made: Any[] = [];
  const view = (format: string) => { const t = dev.createTexture({ size: [1, 1], format, sampleCount: samples, usage: 0x10 }); made.push(t); return t.createView(); };
  const free = () => { for (const t of made) t.destroy(); };
  try {
    const desc: Any = { colorAttachments: colors.map((f) => (f ? { view: view(f), loadOp: 'clear', storeOp: 'discard' } : null)) };
    if (depth) {
      const a = (desc.depthStencilAttachment = { view: view(depth) });
      if (depth !== 'stencil8') Object.assign(a, { depthLoadOp: 'clear', depthStoreOp: 'discard', depthClearValue: 1 });
      if (depth.includes('stencil')) Object.assign(a, { stencilLoadOp: 'clear', stencilStoreOp: 'discard' });
    }
    dev.pushErrorScope('validation');
    try {
      const enc = dev.createCommandEncoder(), pass = enc.beginRenderPass(desc);
      pass.setPipeline(pipe); pass.end();
      dev.queue.submit([enc.finish()]);
    } finally { dev.popErrorScope().catch(() => null); }
    return dev.queue.onSubmittedWorkDone().then(free, free);
  } catch { free(); return Promise.resolve(); }
}

export class LaterPasses {
  readonly stats = { passes: 0, compiled: 0, bound: 0, failed: 0 };
    todo: LaterDraw[];
  private r: Any;
  private host: LaterHost;
  private seen = new WeakSet<object>();
  private state = {};
  private eye: THREE.Camera | null = null;
  private wait = GAP;
  private busy = 0;

  constructor(r: Any, host: LaterHost) { this.r = r; this.host = host; this.todo = pending; pending = []; }

  warm() { while (this.todo.length) this.next(); }

  tick() {
    if (!this.todo.length || this.busy || --this.wait > 0) return;
    this.wait = GAP;
    this.next();
  }

  private next() {
    const d: Any = this.todo.shift()!, r = this.r, be = r.backend, U = THREE.RendererUtils as Any;
    if (r._isDeviceLost || r._precompilationState != null) return;
    const direct = r._renderObjectDirect, begin = be.beginRender, finish = be.finishRender, clear = r.clear;
    const nested: Any[] = [];
    U.resetRendererState(r, this.state);
    be.beginRender = be.finishRender = r.clear = () => {};
    r._renderObjectDirect = (o: Any, m: Any, s: Any, c: Any, l: Any, g: Any, k: Any, id: Any) => this.one(o, m, s, c, l, g, k, id, nested);
    try {
      this.draw(d);
      for (let i = 0; i < nested.length; i++) this.draw(nested[i]);
      this.stats.passes++;
    } catch (e) { this.fail(e); } finally {
      r._renderObjectDirect = direct; be.beginRender = begin; be.finishRender = finish; r.clear = clear;
      U.restoreRendererState(r, this.state);
    }
  }

  private fail(e: unknown) { if (this.stats.failed++ === 0) console.warn('[prepare] could not prepare a later pass', e); }

  private draw(d: Any) {
    const r = this.r;
    if (typeof d === 'function') { d(r); return; }
    if (typeof d.make === 'function') { for (const x of d.make()) this.draw(x); return; }
    let target: Any, mesh: Any, mrt: Any = null;
    if (Array.isArray(d)) [target, mesh, mrt = null] = d;
    else {
      const n = d.getBase?.() ?? d;
      if (!n.isRTTNode || this.seen.has(n) || !n._quadMesh?.material.fragmentNode) return;
      this.seen.add(n);
      target = n.renderTarget; mesh = n._quadMesh;
    }
    r.setRenderTarget(target); r.setMRT(mrt);
    const data = r._textures.get(target), ready = data.depthInitialized;
    data.depthInitialized = true;
    try {
      if (mesh.isQuadMesh) mesh.render(r);
      else r.render(mesh, (this.eye ??= new (THREE.QuadMesh as Any)().camera));
    } finally { data.depthInitialized = ready; r.setMRT(null); }
  }

  private one(o: Any, m: Any, s: Any, c: Any, l: Any, g: Any, k: Any, id: Any, nested: Any[]) {
    const r = this.r, be = r.backend, pipes = r._pipelines, nodes = r._nodes, dev = be.device;
    const all: Set<Any> = r._objects._renderObjects, had = all.size;
    const ro = r._objects.get(o, m, s, c, l, r._currentRenderContext, k, id);
    if (all.size === had) return;
    try {
      ro.drawRange = o.geometry.drawRange; ro.group = g;
      for (const n of ro.getNodeBuilderState().updateBeforeNodes ?? []) if (n.isRTTNode) nested.push(n);
      r._geometries.updateForRender(ro); nodes.updateForRender(ro); r._bindings.updateForRender(ro);
      const list: Promise<void>[] = [], make = dev.createRenderPipelineAsync, own = Object.hasOwn(dev, 'createRenderPipelineAsync');
      let fit: Fit | null = null;
      dev.createRenderPipelineAsync = function (this: Any, desc: Any) {
        if (desc?.fragment) fit = { colors: Array.from(desc.fragment.targets ?? [], (t: Any) => t?.format ?? null), depth: desc.depthStencil?.format, samples: desc.multisample?.count ?? 1 };
        return make.call(this, desc);
      };
      let p: Any;
      try { p = pipes.getForRender(ro, list); } finally { if (own) dev.createRenderPipelineAsync = make; else delete dev.createRenderPipelineAsync; }
      if (!list.length || !fit) return;
      const key = nodes.getForRenderCacheKey(ro), f: Fit = fit;
      this.host.pin(key, nodes.nodeBuilderCache.get(key), p);
      this.stats.compiled++; this.busy++;
      this.host.track(Promise.all(list).then(() => {
        const pipe = be.get(p).pipeline;
        if (pipe) return bindOnce(dev, pipe, f).then(() => { this.stats.bound++; });
      }).catch(() => {}).finally(() => { this.busy--; }));
    } catch (e) { this.fail(e); } finally {
      if (all.has(ro)) ro.dispose();
    }
  }
}

export function offerLater(r: Any, host: LaterHost): LaterPasses | null {
  if (!r.backend?.isWebGPUBackend || typeof r.backend.device?.createRenderPipelineAsync !== 'function' || !(r._objects?._renderObjects instanceof Set) || !r._pipelines?.getForRender || !r._textures?.get) return null;
  return (live = new LaterPasses(r, host));
}
