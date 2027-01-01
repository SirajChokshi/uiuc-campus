import { Forge, type Done, type Job } from './forge.ts';

const pause = () => new Promise<void>((ok) => setTimeout(ok, 0));

export class Smith {
  private worker: Worker | null = null;
  private here: Forge | null = null;
  private fed: Job[] = [];
  private soon: { j: Job; ok: (d: Done) => void }[] = [];
  private idle: { j: Job; ok: (d: Done) => void }[] = [];
  private busy: { j: Job; ok: (d: Done) => void } | null = null;
  private closed = false;

  constructor(threaded: boolean) {
    if (threaded && typeof Worker !== 'undefined') {
      try {
        const w = (this.worker = new Worker(new URL('./forge-worker.ts', import.meta.url), { type: 'module' }));
        w.onmessage = (e: MessageEvent<Done>) => this.finish(e.data);
        w.onerror = (e) => { e.preventDefault?.(); this.fallBack(); };
      } catch { this.worker = null; }
    }
    if (!this.worker) this.here = new Forge();
  }

  private fallBack() {
    if (!this.worker) return;
    this.worker.terminate(); this.worker = null;
    this.here = new Forge();
    for (const j of this.fed) this.here.run(j);
    if (this.busy) { this.soon.unshift(this.busy); this.busy = null; }
    this.pump();
  }

  add(j: Job, urgent = true) {
    return new Promise<Done>((ok) => { if (this.closed) return ok({}); (urgent ? this.soon : this.idle).push({ j, ok }); this.pump(); });
  }

  private pump() {
    if (this.busy || this.closed) return;
    const b = (this.busy = this.soon.shift() ?? this.idle.shift() ?? null);
    if (!b) return;
    if (this.worker) { this.worker.postMessage(b.j); return; }
    void pause().then(() => {
      if (this.closed) return;
      let d: Done = {};
      try { d = this.here!.run(b.j); } catch {   }
      this.finish(d);
    });
  }
  private finish(d: Done) {
    const b = this.busy;
    if (!b) return;
    if (this.worker && (b.j.kind === 'takes' || b.j.kind === 'cries' || b.j.kind === 'layers')) this.fed.push(b.j);
    this.busy = null;
    b.ok(d);
    void Promise.resolve().then(() => this.pump());
  }
  close() {
    this.closed = true; this.worker?.terminate(); this.worker = null;
    for (const q of [this.busy, ...this.soon, ...this.idle]) q?.ok({});
    this.busy = null; this.soon = []; this.idle = []; this.fed = []; }
}
