import { run, type Job, type Result } from './jobs.ts';

interface Task { job: Job; done: (r: never) => void; fail: (e: unknown) => void }
interface Slot { w: Worker; tasks: Map<number, Task> }

const DEPTH = 8;

export class Pool {
  private slots: Slot[] = [];
  private queue: Task[] = [];
  private next = 0;
  private started = false;
  private most = 8;
  private idle: ReturnType<typeof setTimeout> | undefined;

  private start() {
    this.started = true;
    if (typeof Worker === 'undefined') return;
    const n = Math.min(this.most, Math.max(2, Math.min(8, (navigator.hardwareConcurrency || 4) - 1)));
    for (let i = 0; i < n; i++) {
      let w: Worker;
      try { w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }); } catch { break; }
      const s: Slot = { w, tasks: new Map() };
      this.slots.push(s);
      w.onmessage = (e: MessageEvent<{ id: number; r: never; err?: string }>) => {
        const t = s.tasks.get(e.data.id);
        if (!t) return;
        s.tasks.delete(e.data.id);
        if (e.data.err !== undefined) t.fail(new Error(e.data.err)); else t.done(e.data.r);
        this.pump();
        if (this.most < 8) this.rest();
      };
      w.onerror = (e) => {
        e.preventDefault();
        console.warn('nature: worker failed', e.message);
        w.terminate();
        this.slots = this.slots.filter((o) => o !== s);
        for (const t of s.tasks.values()) if (t.job.type === 'image') t.fail(new Error('worker lost')); else this.queue.unshift(t);
        this.pump();
      };
    }
  }

  run<J extends Job>(job: J): Promise<Result<J>> {
    clearTimeout(this.idle);
    if (!this.started) this.start();
    return new Promise((done, fail) => { this.queue.push({ job, done: done as Task['done'], fail }); this.pump(); });
  }

  private pump() {
    if (!this.slots.length) { for (const t of this.queue.splice(0)) run(t.job).then(([r]) => t.done(r as never), t.fail); return; }
    while (this.queue.length) {
      const s = this.slots.reduce((a, b) => (b.tasks.size < a.tasks.size ? b : a));
      if (s.tasks.size >= DEPTH) return;
      const t = this.queue.shift()!;
      s.tasks.set(this.next, t);
      s.w.postMessage({ id: this.next++, job: t.job }, t.job.type === 'image' ? [t.job.buf] : []);
    }
  }

  dispose() { for (const s of this.slots) s.w.terminate(); this.slots = []; }

  thin(n = 2) { this.dispose(); this.most = n; this.started = false; }
  private rest() {
    clearTimeout(this.idle);
    this.idle = setTimeout(() => { if (!this.queue.length && this.slots.every((s) => !s.tasks.size)) this.thin(this.most); }, 10000);
  }
}
