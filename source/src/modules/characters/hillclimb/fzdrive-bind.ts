
type Any = any;

export interface Fit { colors: (string | null)[]; depth?: string; samples: number }

export function noting(dev: Any, make: () => Any): [Any, Fit | null] {
  if (typeof dev?.createRenderPipelineAsync !== 'function') return [make(), null];
  const was = dev.createRenderPipelineAsync, own = Object.hasOwn(dev, 'createRenderPipelineAsync');
  let fit: Fit | null = null;
  const note = function (this: Any, d: Any) {
    if (!fit && d?.fragment) fit = { colors: Array.from(d.fragment.targets ?? [], (t: Any) => t?.format ?? null), depth: d.depthStencil?.format, samples: d.multisample?.count ?? 1 };
    return was.call(this, d);
  };
  dev.createRenderPipelineAsync = note;
  try { return [make(), fit]; } finally {
    if (dev.createRenderPipelineAsync === note) { if (own) dev.createRenderPipelineAsync = was; else delete dev.createRenderPipelineAsync; }
  }
}

export class FirstUse {
  private dev: Any;
  private open: () => boolean;
  private todo: [Any, Fit][] = [];
  private textures: Any[] = [];
  private passes = new Map<string, Any>();
  private after: (() => void)[] = [];
  private left = 0;

  constructor(dev: Any, open: () => boolean = () => true) { this.dev = dev; this.open = open; }

  add(ready: Promise<unknown>, pipe: () => Any, fit: Fit): Promise<void> {
    this.left++;
    return ready.then(() => {
      const p = pipe();
      if (!p || !this.open()) return;
      return new Promise<void>((ok) => {
        if (!this.todo.length) setTimeout(() => this.flush(), 0);
        this.todo.push([p, fit]);
        this.after.push(ok);
      });
    }).catch(() => {}).finally(() => { if (--this.left === 0) this.free(); });
  }

  private pass({ colors, depth, samples }: Fit) {
    const key = `${colors}|${depth}|${samples}`;
    let p = this.passes.get(key);
    if (!p) {
      const view = (format: string) => { const t = this.dev.createTexture({ size: [1, 1], format, sampleCount: samples, usage: 0x10 }); this.textures.push(t); return t.createView(); };
      p = { colorAttachments: colors.map((f) => (f ? { view: view(f), loadOp: 'clear', storeOp: 'discard' } : null)) };
      if (depth) {
        const a = (p.depthStencilAttachment = { view: view(depth) });
        if (depth !== 'stencil8') Object.assign(a, { depthLoadOp: 'clear', depthStoreOp: 'discard', depthClearValue: 1 });
        if (depth.includes('stencil')) Object.assign(a, { stencilLoadOp: 'clear', stencilStoreOp: 'discard' });
      }
      this.passes.set(key, p);
    }
    return p;
  }

  private flush() {
    const dev = this.dev, todo = this.todo.splice(0), after = this.after.splice(0);
    try {
      dev.pushErrorScope('validation');
      try {
        const enc = dev.createCommandEncoder();
        for (const [pipe, fit] of todo) { const pass = enc.beginRenderPass(this.pass(fit)); pass.setPipeline(pipe); pass.end(); }
        dev.queue.submit([enc.finish()]);
      } finally { dev.popErrorScope().catch(() => null); }
    } catch {   }
    for (const ok of after) ok();
  }

  private free() {
    for (const t of this.textures) t.destroy();
    this.textures = []; this.passes.clear();
  }
}
