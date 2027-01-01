import type { Any } from './api.ts';
import { charge } from './weston-pay.ts';


export const BATCH = 80_000;
const EASE = 0.8, LEAST = 25;
const GUESS = 0.0015, PATIENCE = 2500;

export class Payer {
  readonly stats = { paidK: 0, binds: 0, worst: 0, owedK: 0 };
  private r: Any;
  private next = 0;
  private rate = GUESS;
  private spent = 0;
  private off = false;

  constructor(r: Any) { this.r = r; }

  owed(q: Any, list: Iterable<Any>): Any[] {
    const out: Any[] = [], seen = new Set<Any>(), queued = new Set(q.B.owed);
    for (const o of q.B.owed) if (o.ib === 0 && !q.peer?.known(o.p)) { seen.add(o); out.push(o); }
    for (const p of list) {
      const o = q.owed(p);
      if (!o || seen.has(o) || !queued.has(o)) continue;
      seen.add(o); out.push(o);
    }
    return out;
  }

  tick(q: Any, list: Iterable<Any>, due: number) {
    const B = q.B, t = performance.now();
    if (this.off || t < this.next || B.off || B.busy || q.peer?.flying) return;
    const owed = this.owed(q, list);
    let all = 0;
    for (const o of owed) all += o.chars;
    this.stats.owedK = Math.round(all / 1000);
    if (!owed.length) { this.next = t + 100; return; }
    const batch: Any[] = [];
    let chars = 0;
    for (const o of owed) {
      if (batch.length && chars + o.chars > BATCH) break;
      batch.push(o); chars += o.chars;
    }
    for (const o of batch) charge(q, o);
    if (!B.send(batch)) { this.off = true; return; }
    B.busy = true;
    this.spent += chars;
    this.stats.paidK = Math.round(this.spent / 1000); this.stats.binds += batch.length;
    this.stats.owedK = Math.round((all - chars) / 1000);
    let over = false;
    const done = () => {
      if (over) return;
      over = true; clearTimeout(timer);
      const took = performance.now() - t;
      B.busy = false;
      B.stats.ms += took; B.stats.worst = Math.max(B.stats.worst, took);
      q.stats.boundK += chars / 1000; q.stats.ms += took;
      this.stats.worst = Math.max(this.stats.worst, Math.round(took));
      if (chars > 20000) this.rate = this.rate * 0.7 + Math.min(GUESS * 2, Math.max(0.00002, (took - 12) / chars)) * 0.3;
      const left = (all - chars) * this.rate;
      const ease = left > 0 ? Math.max(0.2, Math.min(EASE, (due * 800 - left) / left)) : EASE;
      this.next = performance.now() + Math.max(LEAST, Math.min(took, 400) * ease);
      if (typeof q.next === 'number') q.next = Math.max(q.next, this.next + 50);
    };
    const timer = setTimeout(done, PATIENCE);
    (timer as Any)?.unref?.();
    this.r.backend.device.queue.onSubmittedWorkDone().then(done, done);
  }
}
