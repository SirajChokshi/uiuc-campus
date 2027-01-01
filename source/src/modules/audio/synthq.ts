import { runJob, type Done, type Job } from './jobs.ts';

interface Item { job: Job; cb: (d: Done) => void }

export class SynthQueue {
  private worker: Worker | null = null;
  private queue: Item[] = [];
  private active: { id: number; item: Item } | null = null;
  private next = 1;

  constructor(threaded: boolean) {
    if (!threaded || typeof Worker === 'undefined') return;
    try {
      const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (e: MessageEvent<{ id: number; done: Done }>) => {
        const a = this.active;
        if (!a || a.id !== e.data.id) return;
        this.active = null;
        this.pump();
        a.item.cb(e.data.done);
      };
      w.onerror = (e) => {
        e.preventDefault?.();
        w.terminate(); this.worker = null;
        if (this.active) { this.queue.unshift(this.active.item); this.active = null; }
      };
      this.worker = w;
    } catch { this.worker = null; }
  }

  get idle() { return !!this.worker && !this.active && !this.queue.length; }

  get size() { return this.queue.length + (this.active ? 1 : 0); }

  add(job: Job, cb: (d: Done) => void, urgent = false) {
    if (urgent) this.queue.unshift({ job, cb }); else this.queue.push({ job, cb });
    if (this.worker) this.pump();
  }

  tick() { if (!this.worker) this.pump(); }

  private pump() {
    if (this.active) return;
    const item = this.queue.shift();
    if (!item) return;
    if (this.worker) {
      this.active = { id: this.next++, item };
      this.worker.postMessage({ id: this.active.id, job: item.job });
    } else {
      try { item.cb(runJob(item.job)); } catch (e) { console.warn('[audio]', e); }
    }
  }
}
