import { codeLength } from '../core/hillclimb/sweep/sweep-heap-shaders.ts';
import type { Any } from './api.ts';
import { ledger } from './doorprep-binds.ts';
import { keyOf, type Fit } from './exitwarm-pay.ts';



const OPEN = 25_000;
const EASE = { rest: [1.5, 80], move: [2, 120], near: [0.4, 30] } as const;
const PATIENCE = 5000, FRAME = 12;
const CHEAP = 0.00025, JUDGED = 150_000;
const BUDGET = 3_000_000;

export type Moment = keyof typeof EASE;
interface Owed { p: Any; fit: Fit; chars: number; rank: number; key: string; twin: boolean }

export class Payer {
  readonly stats = { bound: 0, k: 0, ms: 0, worst: 0, left: 0 };
  private be: Any;
  private owed: Owed[] = [];
  private seen = new WeakSet<object>();
  private pairs = new Set<string>();
  private busy = false;
  private next = 0;
  private spent = 0;
  private took = 0;
  private off = false;
  private passes = new Map<string, Any>();
  private textures: Any[] = [];

  constructor(be: Any) { this.be = be; }

  get working() { return this.busy || this.owed.length > 0; }
  get waiting() { return this.owed.length; }

  want(p: Any, fit: Fit, rank: number) {
    if (this.off || !p?.vertexProgram || this.seen.has(p)) return;
    const key = keyOf(p), twin = this.pairs.has(key);
    if (!twin && ledger.known(p)) return;
    this.seen.add(p); this.pairs.add(key);
    const chars = codeLength(p.vertexProgram) + codeLength(p.fragmentProgram);
    this.owed.push({ p, fit, chars, rank, key, twin });
    this.stats.left = this.owed.length;
  }

  drop(only?: (rank: number) => boolean) {
    const keep: Owed[] = [];
    for (const o of this.owed) {
      if (only && !only(o.rank)) { keep.push(o); continue; }
      this.seen.delete(o.p);
      if (!o.twin) this.pairs.delete(o.key);
    }
    const n = this.owed.length - keep.length;
    this.owed = keep; this.stats.left = keep.length;
    if (!keep.length && !this.busy) this.free();
    return n;
  }

  private gpu(p: Any) { const d = this.be.has(p) ? this.be.get(p) : null; return d && !d.error ? d.pipeline ?? null : null; }

  tick(m: Moment) {
    if (this.busy || this.off || !this.owed.length) return;
    const t0 = performance.now();
    if (ledger.busy || t0 < this.next) return;
    this.owed = this.owed.filter((o) => o.twin || !ledger.known(o.p));
    if (!this.owed.length || this.spent >= BUDGET) { this.owed = []; this.stats.left = 0; this.free(); return; }
    this.owed.sort((a, b) => a.rank - b.rank);
    const batch = [this.owed.shift()!];
    let chars = batch[0].twin ? 0 : batch[0].chars;
    for (let i = 0; i < this.owed.length;) {
      const o = this.owed[i], c = o.twin ? 0 : o.chars;
      if (o.rank === batch[0].rank && chars + c <= OPEN && batch.length < 6) { batch.push(o); chars += c; this.owed.splice(i, 1); } else i++;
    }
    this.stats.left = this.owed.length;
    const dev = this.be.device;
    try {
      const enc = dev.createCommandEncoder({ label: 'dxhitchb.bind' });
      for (const o of batch) {
        const pipe = this.gpu(o.p);
        if (!pipe) continue;
        const pass = enc.beginRenderPass(this.pass(o.fit));
        pass.setPipeline(pipe); pass.end();
        ledger.mark(o.p);
        this.stats.bound++;
      }
      dev.queue.submit([enc.finish()]);
    } catch (e) { console.warn('[dxhitchb] first binds off', e); this.off = true; this.owed = []; this.stats.left = 0; return; }
    this.spent += chars; this.stats.k = Math.round(this.spent / 1000);
    this.busy = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const limit = new Promise<void>((ok) => { timer = setTimeout(() => { this.off = true; this.owed = []; this.stats.left = 0; ok(); }, PATIENCE); });
    void Promise.race([Promise.resolve(dev.queue.onSubmittedWorkDone()).catch(() => {}), limit]).then(() => {
      clearTimeout(timer);
      const ms = performance.now() - t0, S = this.stats;
      this.busy = false; S.ms += Math.round(ms); S.worst = Math.max(S.worst, Math.round(ms));
      this.took += Math.max(0, ms - FRAME);
      const cheap = this.spent >= JUDGED && this.took / this.spent < CHEAP, [ease, least] = EASE[m];
      this.next = performance.now() + (cheap || !chars ? 0 : Math.max(least, Math.min(ms, 400) * ease));
      if (!this.owed.length) this.free();
    });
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
