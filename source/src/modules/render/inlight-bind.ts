import { codeLength } from '../../core/hillclimb/sweep/sweep-heap-shaders.ts';
import type { N } from './tsl.ts';



const RESTING = 100_000, MOVING = 30_000, MOVED = 400_000, ALL = 2_000_000;
const EASE = { rest: [3, 80], move: [20, 1000] } as const;
const COVERED = 100_000, HOLD = 1000;
const WORTH = 6000;

interface Owed { p: N; chars: number; colors: (string | null)[]; depth?: string; samples: number; rank: number; kind?: string }

const codeOf = (p: N) => `${p.vertexProgram?.id},${p.fragmentProgram?.id}`;

export class Binds {
  readonly stats = { bound: 0, k: 0, ms: 0, worst: 0, left: 0, coveredK: 0 };
  readonly flight = new Set<Promise<unknown>>();
  private byCode = new Map<string, Owed>();
  private paid = 0;
  private r: N;
  private owed: Owed[] = [];
  private seen = new Set<string>();
  private busy = false;
  private next = 0;
  private passes = new Map<string, N>();
  private textures: N[] = [];
  private off = false;
  private moved = 0;
  rank = 1;
  kind: string | undefined;
  private wanted: string | undefined;
  on = false;

  constructor(r: N) {
    this.r = r;
    const be = r.backend, make = be?.createRenderPipeline, U = be?.utils;
    if (typeof make !== 'function' || typeof U?.getCurrentColorFormats !== 'function' || typeof be.device?.queue?.onSubmittedWorkDone !== 'function') { this.off = true; return; }
    const self = this;
    be.createRenderPipeline = function (ro: N, promises: N) {
      const n = promises?.length ?? 0;
      make.call(this, ro, promises);
      if (self.on && promises && promises.length > n) self.note(ro, promises[promises.length - 1]);
    };
  }

  private note(ro: N, job: Promise<unknown>) {
    const p = ro.pipeline, rc = ro.context, U = this.r.backend.utils;
    if (!p) return;
    const code = codeOf(p), chars = codeLength(p.vertexProgram) + codeLength(p.fragmentProgram);
    if (chars < WORTH || this.seen.has(code)) return;
    this.seen.add(code);
    const o: Owed = { p, chars, colors: Array.from(U.getCurrentColorFormats(rc)), depth: U.getCurrentDepthStencilFormat(rc) || undefined, samples: U.getSampleCountRenderContext(rc) || 1, rank: this.rank, kind: this.kind };
    this.byCode.set(code, o);
    const f: Promise<unknown> = Promise.resolve(job).then(() => { this.owed.push(o); this.order(); this.stats.left = this.owed.length; }, () => {}).finally(() => this.flight.delete(f));
    this.flight.add(f);
  }

  private order() { const k = (o: Owed) => o.rank + (o.rank === 2 && o.kind && o.kind === this.wanted ? -0.5 : 0); this.owed.sort((a, b) => k(a) - k(b)); }

  prefer(kind: string | undefined) { if (kind && kind !== this.wanted) { this.wanted = kind; this.order(); } }

  want(p: N, rank: number) {
    const o = p && this.byCode.get(codeOf(p));
    if (!o || o.rank <= rank) return;
    o.rank = rank; this.order(); this.next = 0;
  }

  owes(rank: number) { return !this.off && (this.flight.size > 0 || (this.owed.length > 0 && this.owed[0].rank <= rank)); }

  async drain(rank: number, until = performance.now() + HOLD) {
    const q = this.r.backend?.device?.queue;
    while (!this.off && performance.now() < until) {
      if (this.busy) { await q.onSubmittedWorkDone().catch(() => {}); await null; continue; }
      const batch: Owed[] = [];
      let chars = 0;
      while (this.owed.length && this.owed[0].rank <= rank && (!batch.length || chars + this.owed[0].chars <= COVERED)) { const o = this.owed.shift()!; batch.push(o); chars += o.chars; }
      if (!batch.length) {
        if (!this.flight.size) return;
        await Promise.race([Promise.race(this.flight), new Promise((ok) => setTimeout(ok, 100))]);
        continue;
      }
      const t0 = performance.now();
      if (!this.send(batch)) return;
      this.paid += chars; this.stats.coveredK += chars / 1000;
      this.busy = true;
      await Promise.race([q.onSubmittedWorkDone().catch(() => {}), new Promise((ok) => setTimeout(ok, Math.max(0, until - t0)))]);
      this.busy = false;
      const took = performance.now() - t0;
      this.stats.ms += took; this.stats.worst = Math.max(this.stats.worst, took);
    }
  }

  private send(batch: Owed[]) {
    const be = this.r.backend, dev = be.device;
    try {
      const enc = dev.createCommandEncoder({ label: 'inlight.bind' });
      for (const o of batch) {
        const d = be.has(o.p) ? be.get(o.p) : null;
        if (!d?.pipeline || d.error) continue;
        const pass = enc.beginRenderPass(this.pass(o));
        pass.setPipeline(d.pipeline); pass.end();
        this.stats.bound++; this.stats.k += o.chars / 1000;
      }
      dev.queue.submit([enc.finish()]);
    } catch (e) { console.warn('[inlight] first binds off', e); this.off = true; return false; }
    this.stats.left = this.owed.length;
    return true;
  }

  tick(resting: boolean) {
    const now = performance.now();
    if (this.off || this.over || this.busy || !this.owed.length || now < this.next || this.stats.k * 1000 - this.paid > ALL) return;
    const most = resting ? RESTING : MOVING, batch: Owed[] = [];
    let chars = 0;
    for (let i = 0; i < this.owed.length; i++) {
      const o = this.owed[i];
      if (resting ? batch.length > 0 && chars + o.chars > most : chars + o.chars > most || this.moved + o.chars > MOVED) { if (resting) break; continue; }
      batch.push(o); chars += o.chars; this.owed.splice(i--, 1);
      if (!resting) this.moved += o.chars;
    }
    if (!batch.length) { this.next = now + 500; return; }
    if (!this.send(batch)) return;
    const dev = this.r.backend.device;
    this.busy = true;
    const [ease, least] = resting ? EASE.rest : EASE.move;
    const done = () => {
      const took = performance.now() - now;
      this.busy = false; this.stats.ms += took; this.stats.worst = Math.max(this.stats.worst, took);
      this.next = performance.now() + Math.max(least, Math.min(took, 500) * ease);
      if (!this.owed.length) { for (const t of this.textures.splice(0)) t.destroy(); this.passes.clear(); }
    };
    dev.queue.onSubmittedWorkDone().then(done, done);
  }

  clear() { this.owed = []; this.byCode.clear(); this.stats.left = 0; this.over = true; }
  private over = false;

  private pass({ colors, depth, samples }: Owed) {
    const key = `${colors}|${depth}|${samples}`;
    let d = this.passes.get(key);
    if (d) return d;
    const view = (format: string) => { const t = this.r.backend.device.createTexture({ size: [1, 1], format, sampleCount: samples, usage: 0x10 }); this.textures.push(t); return t.createView(); };
    d = { colorAttachments: colors.map((f) => (f ? { view: view(f), loadOp: 'clear', storeOp: 'discard' } : null)) };
    if (depth) d.depthStencilAttachment = { view: view(depth), depthLoadOp: 'clear', depthStoreOp: 'discard', depthClearValue: 1 };
    this.passes.set(key, d);
    return d;
  }
}
