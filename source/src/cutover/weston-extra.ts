import type { Any } from './api.ts';



export const MOST = 350_000;
const FEW = 4, SMALL = 6000;
const IDLE = /^(fx|activities)$/, SELDOM = 'fx:wallmarks';

const codeOf = (p: Any) => `${p.vertexProgram?.id},${p.fragmentProgram?.id}`;
const usable = (m: Any) => !!m?.isMesh && !!m.material && !Array.isArray(m.material) && m.material.visible !== false && !!m.geometry?.attributes?.position;

export class Extra {
  readonly stats = { extraK: 0, small: 0 };
  private ctx: Any;
  private env: Any;
  private ledger: () => Any;
  private ahead: () => Any;
  private done = new WeakSet<object>();
  private claimed = new Set<string>();
  private chars = 0;
  private shared = false;
  private bound = false;
  private off = false;

  constructor(ctx: Any, env: Any, ahead: () => Any, ledger: () => Any) {
    this.ctx = ctx; this.env = env; this.ahead = ahead; this.ledger = ledger;
  }

  private claim(q: Any, p: Any) {
    const o = q.owed(p), code = codeOf(p);
    if (!o || this.claimed.has(code)) return;
    this.claimed.add(code);
    if (!o.home && (o.ib ?? 4) < 3) return;
    if (this.chars + o.chars > MOST) { if (o.home) o.home = 1; return; }
    if (!o.home) o.ib = o.base = 4;
    o.home = 2; o.westonLater = true;
    this.chars += o.chars; this.stats.extraK = Math.round(this.chars / 1000);
  }

  near(q: Any, homes: readonly Any[], home: Any, eye: Any) {
    if (this.off) return;
    try {
      const A = this.ahead();
      if (!A || typeof A.prepare !== 'function') return;
      if (!this.bound && this.env.ahead?.stage >= 4) { this.bound = true; this.small(); }
      if (!this.shared) {
        this.shared = true;
        const C = (globalThis as Any).__cut?.engine?.app?.carve;
        if (typeof C?.prepare === 'function') C.prepare();
        const list: Any[] = [];
        for (const root of this.ctx.scene.children) if (IDLE.test(root.name)) root.traverse((m: Any) => { if (usable(m) && m.name !== SELDOM && !(m.isInstancedMesh && !m.count)) list.push(m); });
        this.ask(A, q, list, eye);
      }
      const far: Any[] = [];
      for (const h of homes) {
        const o = h !== home && h.shown;
        if (!o || o === h.model || o.visible === false || this.done.has(o)) continue;
        this.done.add(o);
        o.traverseVisible((m: Any) => { if (usable(m)) far.push(m); });
      }
      this.ask(A, q, far, eye);
    } catch (e) { this.off = true; console.warn('[weston] could not prepare around a home', e); }
  }

  private ask(A: Any, q: Any, roots: Any[], eye: Any) {
    if (!roots.length) return;
    const j = A.prepare({ roots, passes: ['view'], eye, seconds: 8 });
    const was = j.request.uses;
    j.request.uses = (p: Any) => { this.claim(q, p); was?.(p); };
  }

  private small() {
    const L = this.ledger(), B = this.ctx.renderer.backend;
    if (typeof L?.owed !== 'function') return;
    const list: Any[] = L.owed().filter((o: Any) => o.rank <= 0 && o.chars < SMALL);
    const run = async () => {
      while (list.length) {
        if (this.env.within) return;
        const dev = B.device, enc = dev.createCommandEncoder({ label: 'weston.bind' }), tex: Any[] = [];
        for (const o of list.splice(0, FEW)) {
          if (L.known(o.pipeline)) continue;
          const view = (format: string) => { const t = dev.createTexture({ size: [1, 1], format, sampleCount: o.samples || 1, usage: 0x10 }); tex.push(t); return t.createView(); };
          const d: Any = { colorAttachments: o.colors.map((f: string | null) => (f ? { view: view(f), loadOp: 'clear', storeOp: 'discard' } : null)) };
          if (o.depth) {
            d.depthStencilAttachment = { view: view(o.depth), depthLoadOp: 'clear', depthStoreOp: 'discard', depthClearValue: 1 };
            if (/stencil/.test(o.depth)) Object.assign(d.depthStencilAttachment, { stencilLoadOp: 'clear', stencilStoreOp: 'discard' });
          }
          L.take(o.pipeline); L.mark(o.pipeline);
          const pass = enc.beginRenderPass(d); pass.setPipeline(o.gpu); pass.end();
          this.stats.small++;
        }
        dev.queue.submit([enc.finish()]);
        await Promise.resolve(dev.queue.onSubmittedWorkDone()).finally(() => { for (const t of tex) t.destroy(); });
        await new Promise((ok) => setTimeout(ok, 150));
      }
    };
    void run().catch((e) => console.warn('[weston] could not bind small passes ahead', e));
  }
}
