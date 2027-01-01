import { contain, WorkerWatch } from '../../core/recovery.ts';
import { Builder, type ChunkData } from './build-chunk.ts';
import { keepGiven, localBuilder } from './hillclimb/wplan-local.ts';
import type { Model } from './model.ts';

interface Job { id: number; i: number; j: number; lod: number; pri: number; done: (d: ChunkData) => void; fail: (e: unknown) => void }

const SILENT = 60000;

export const KEPT = 1, QUIET = 4000, OPENING = 200;

export class Pool {
  private queue: Job[] = [];
  private idle: Worker[] = [];
  private busy = new Map<Worker, Job | null>();
  private calm = new Map<Worker, () => void>();
  private guard = new WorkerWatch(SILENT);
  private lose = new Map<Worker, (why: string) => void>();
  private next = 0;
  private local: Builder | null = null;
  private slicing = false;
  private order: Worker[] = [];
  private served = 0;
  private thinning = false;
  private held = false;
  private quiet: ReturnType<typeof setTimeout> | undefined;
  private M: Model; private skip: number[];

  constructor(M: Model, skip: number[], off: number[], count: number) {
    this.M = M; this.skip = skip; keepGiven(M, off);
    for (let k = 0; k < count; k++) {
      let w: Worker;
      try { w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }); } catch { break; }
      this.busy.set(w, null); this.order.push(w);
      w.onmessage = (e) => {
        if (!this.busy.has(w)) return;
        this.calm.get(w)?.();
        const job = this.busy.get(w);
        this.busy.set(w, null); this.idle.push(w);
        this.idle.sort((a, b) => this.order.indexOf(b) - this.order.indexOf(a));
        if (job) { this.served++; if (e.data.err) job.fail(new Error(e.data.err)); else job.done(e.data.d); }
        if (this.thinning || (!this.held && this.served >= OPENING)) this.thin();
        this.pump();
      };
      const lose = (why: string) => {
        this.calm.get(w)?.(); this.calm.delete(w); this.lose.delete(w);
        console.warn('[world] worker failed, building on the main thread', why);
        const job = this.busy.get(w);
        if (job) this.queue.push(job);
        this.busy.delete(w); this.idle = this.idle.filter((q) => q !== w); w.terminate();
        this.pump();
      };
      w.onerror = (e) => { e.preventDefault(); lose(e.message); };
      w.onmessageerror = () => lose('unreadable result');
      this.lose.set(w, lose);
      w.postMessage({ input: M.input, skip, off });
    }
  }

  private watch(w: Worker) {
    this.calm.set(w, this.guard.watch(() => { contain('[world] worker stopped answering', new Error(`silent for ${SILENT / 1000} s`)); this.lose.get(w)?.('no answer'); }));
  }

  get pending() { return this.queue.length + [...this.busy.values()].filter(Boolean).length; }

  request(i: number, j: number, lod: number, pri: number) {
    return new Promise<ChunkData>((done, fail) => { this.queue.push({ id: this.next++, i, j, lod, pri, done, fail }); this.pump(); });
  }
  private take() {
    let b = 0;
    for (let k = 1; k < this.queue.length; k++) if (this.queue[k].pri < this.queue[b].pri) b = k;
    return this.queue.splice(b, 1)[0];
  }
  hold() { this.held = true; }
  open() { this.held = false; if (this.served >= OPENING) this.thin(); this.pump(); }

  dispose() {
    clearTimeout(this.quiet);
    for (const w of this.busy.keys()) { this.calm.get(w)?.(); w.onerror = w.onmessageerror = null; w.terminate(); }
    this.busy.clear(); this.calm.clear(); this.lose.clear(); this.idle = []; this.order = []; this.local = null;
  }

  private thin() {
    this.thinning = true;
    while (this.busy.size > KEPT && this.idle.length) { const w = this.idle.shift()!; this.busy.delete(w); this.calm.get(w)?.(); this.calm.delete(w); this.lose.delete(w); w.terminate(); }
  }
  private pump() {
    while (this.idle.length && this.queue.length) {
      const w = this.idle.pop()!, job = this.take();
      this.busy.set(w, job);
      this.watch(w);
      w.postMessage({ id: job.id, i: job.i, j: job.j, lod: job.lod });
    }
    clearTimeout(this.quiet);
    if (this.served && !this.held && !this.thinning && this.busy.size > KEPT && !this.pending) this.quiet = setTimeout(() => this.thin(), QUIET);
    if (!this.busy.size && this.queue.length && !this.slicing) void this.slice();
  }
  private async slice() {
    this.slicing = true;
    this.local ??= localBuilder(this.M, this.skip);
    let t = performance.now();
    while (this.queue.length) {
      const job = this.take(), g = this.local.build(job.i, job.j, job.lod);
      try {
        for (;;) {
          const r = g.next();
          if (r.done) { job.done(r.value); break; }
          if (performance.now() - t > 6) { await new Promise((r2) => setTimeout(r2, 0)); t = performance.now(); }
        }
      } catch (e) { job.fail(e); }
    }
    this.slicing = false;
  }
}
