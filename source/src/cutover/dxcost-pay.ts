import type { Any } from './api.ts';
import { keyOf, pick, type Fit, type Owed } from './exitwarm-pay.ts';


export const BATCH = 50_000;
export const VISIT = 700_000;
const WORTH = 6000, PATIENCE = 5000, FRAME = 12, CHEAP = 0.00025, JUDGED = 200_000;
const EASE = { rest: [1, 60], move: [1.5, 100], leave: [0.8, 60] } as const;
export type When = keyof typeof EASE;

export interface Known { known(p: Any): boolean; mark(p: Any): void; busy(): boolean }

export class Pay {
  readonly stats = { bound: 0, k: 0, ms: 0, worst: 0, left: 0, spared: 0 };
  private be: Any;
  private L: Known;
  private owed: Owed[] = [];
  private seen = new Set<string>();
  private next = 0;
  private visit = 0;
  private spent = 0;
  private took = 0;
  private off = false;
  private passes = new Map<string, Any>();
  private textures: Any[] = [];
  busy = false;

  constructor(backend: Any, known: Known) { this.be = backend; this.L = known; }

  get cheap() { return this.spent >= JUDGED && this.took / this.spent < CHEAP; }
  get working() { return this.busy || this.owed.length > 0; }

  want(p: Any, chars: number, fit: Fit, rank: number) {
    if (this.off || chars < WORTH) return;
    const key = keyOf(p);
    if (this.seen.has(key)) { for (const o of this.owed) if (o.key === key && rank < o.rank) o.rank = rank; return; }
    if (this.L.known(p)) return;
    this.seen.add(key);
    this.owed.push({ colors: fit.colors, depth: fit.depth, samples: fit.samples, key, p, chars, rank });
    this.stats.left = this.owed.length;
  }

  drop() {
    for (const o of this.owed) this.seen.delete(o.key);
    this.owed = []; this.stats.left = 0; this.visit = 0;
    if (!this.busy) this.free();
  }

  private gpu(p: Any) { const d = this.be.has(p) ? this.be.get(p) : null; return d && !d.error ? d.pipeline ?? null : null; }

  tick(when: When) {
    if (this.busy || this.off || !this.owed.length) return;
    const t0 = performance.now();
    if (t0 < this.next || this.L.busy()) return;
    const n = this.owed.length;
    this.owed = this.owed.filter((o) => !this.L.known(o.p));
    this.stats.spared += n - this.owed.length;
    if (this.visit >= VISIT) this.owed = [];
    const batch = pick(this.owed, BATCH);
    if (!batch.length) { this.stats.left = 0; this.free(); return; }
    this.owed = this.owed.filter((o) => !batch.includes(o));
    this.stats.left = this.owed.length;
    const dev = this.be.device;
    let chars = 0;
    try {
      const enc = dev.createCommandEncoder({ label: 'dxcost.bind' });
      for (const o of batch) {
        const pipe = this.gpu(o.p);
        if (!pipe) { this.seen.delete(o.key); continue; }
        const pass = enc.beginRenderPass(this.pass(o));
        pass.setPipeline(pipe); pass.end();
        this.L.mark(o.p);
        chars += o.chars; this.stats.bound++;
      }
      dev.queue.submit([enc.finish()]);
    } catch (e) { console.warn('[dxcost] first binds off', e); this.off = true; this.drop(); return; }
    this.visit += chars; this.spent += chars; this.stats.k = Math.round(this.spent / 1000);
    this.busy = true;
    const end = () => {
      if (!this.busy) return;
      clearTimeout(timer);
      const ms = performance.now() - t0, S = this.stats;
      this.busy = false; S.ms += Math.round(ms); S.worst = Math.max(S.worst, Math.round(ms));
      this.took += Math.max(0, ms - FRAME);
      const [ease, least] = EASE[when];
      this.next = performance.now() + (this.cheap ? 0 : Math.max(least, Math.min(ms, 400) * ease));
      if (!this.owed.length) this.free();
    };
    const timer = setTimeout(() => { this.off = true; this.drop(); end(); }, PATIENCE);
    Promise.resolve(dev.queue.onSubmittedWorkDone()).then(end, end);
  }

  private pass({ colors, depth, samples }: Fit) {
    const key = `${colors}|${depth}|${samples}`;
    let d = this.passes.get(key);
    if (d) return d;
    const view = (format: string) => { const t = this.be.device.createTexture({ size: [1, 1], format, sampleCount: samples, usage: 0x10 }); this.textures.push(t); return t.createView(); };
    d = { colorAttachments: colors.map((f) => (f ? { view: view(f), loadOp: 'clear', storeOp: 'discard' } : null)) };
    if (depth) {
      d.depthStencilAttachment = { view: view(depth), depthLoadOp: 'clear', depthStoreOp: 'discard', depthClearValue: 1 };
      if (depth.includes('stencil')) Object.assign(d.depthStencilAttachment, { stencilLoadOp: 'clear', stencilStoreOp: 'discard' });
    }
    this.passes.set(key, d);
    return d;
  }

  private free() { for (const t of this.textures.splice(0)) t.destroy(); this.passes.clear(); }
}
