
import { awakeNow, awakeTimeout } from '../awake.ts';
import { countDecoded } from '../bitmap-counter.ts';
import { mayLeave } from './start/stimg-decode.ts';

export { mayLeave };

export type Gate = <T>(f: () => Promise<T>) => Promise<T>;
interface Job { id: number; blob: Blob; o: ImageBitmapOptions }
export interface PoolAsk { most?: number; jobs?: Job[]; drop?: number[] }
export interface PoolTell { id: number; img?: ImageBitmap }

export const WORKERS = 2, MOST = 8, PATIENCE = 15000;
const TURN = 500;

export interface Ticket { img: Promise<ImageBitmap | null>; drop(): void }
interface Wait { job: Job; done: (img: ImageBitmap | null) => void; at?: Hand }
interface Hand { w: Worker; jobs: Map<number, Wait>; weight: number; most: number; fresh: Job[]; quiet?: () => void }
interface Lease { since: number; free: () => void }

export const canPool = () => typeof Worker !== 'undefined' && typeof document !== 'undefined' && /Chrome\/\d+/.test(globalThis.navigator?.userAgent ?? '') && mayLeave(globalThis.createImageBitmap);

export class DecodePool {
  served = 0;
  private spawn: (() => Worker) | null;
  private gate: Gate;
  private workers: number;
  private most: number;
  private hands: Hand[] = [];
  private line: Wait[] = [];
  private leases: Lease[] = [];
  private asking = 0;
  private out = 0;
  private next = 0;
  private flushing = false;
  private patience: number;

  constructor(spawn: (() => Worker) | null, gate: Gate, workers = WORKERS, most = MOST, patience = PATIENCE) {
    this.spawn = spawn; this.gate = gate; this.workers = workers; this.most = most; this.patience = patience;
  }

  get able() { return !!this.spawn; }

  decode(blob: Blob, o: ImageBitmapOptions): Ticket {
    let w!: Wait;
    const img = new Promise<ImageBitmap | null>((done) => { w = { job: { id: this.next++, blob, o }, done }; });
    if (!this.open()) { w.done(null); return { img, drop() {} }; }
    this.line.push(w);
    this.borrow();
    this.feed();
    return { img, drop: () => this.drop(w) };
  }

  private open() {
    while (this.spawn && this.hands.length < this.workers) {
      try {
        const h: Hand = { w: this.spawn(), jobs: new Map(), weight: 0, most: 0, fresh: [] };
        h.w.onmessage = ({ data: { id, img } }: MessageEvent<PoolTell>) => {
          const w = h.jobs.get(id);
          if (img) countDecoded(img);
          if (!w) { img?.close(); return; }
          this.forget(h, w);
          if (img) this.served++;
          w.done(img ?? null);
          this.settle();
        };
        h.w.onerror = (e) => { e.preventDefault(); this.fail(); };
        h.w.onmessageerror = () => this.fail();
        this.hands.push(h);
      } catch { this.fail(); }
    }
    return !!this.spawn;
  }

  private fail() {
    this.spawn = null;
    const left = [...this.hands.flatMap((h) => [...h.jobs.values()]), ...this.line.splice(0)];
    for (const h of this.hands.splice(0)) { h.quiet?.(); h.jobs.clear(); h.w.terminate(); }
    this.out = 0;
    for (const w of left) w.done(null);
    this.settle();
  }

  private forget(h: Hand, w: Wait) {
    h.jobs.delete(w.job.id); h.weight -= w.job.blob.size; this.out--;
    h.quiet?.(); h.quiet = h.jobs.size ? awakeTimeout(() => this.fail(), this.patience) : undefined;
  }

  private drop(w: Wait) {
    const i = this.line.indexOf(w), h = w.at;
    if (i >= 0) this.line.splice(i, 1);
    else if (h?.jobs.has(w.job.id)) {
      const k = h.fresh.indexOf(w.job);
      if (k >= 0) h.fresh.splice(k, 1); else this.tell(h, { drop: [w.job.id] });
      if (!h.jobs.has(w.job.id)) return;
      this.forget(h, w);
    } else return;
    w.done(null);
    this.settle();
  }

  private tell(h: Hand, m: PoolAsk) { try { h.w.postMessage(m); } catch { this.fail(); } }

  private borrow() {
    while (this.spawn && this.asking + this.leases.length < Math.min(this.most, this.line.length + this.out)) {
      this.asking++;
      let came = false;
      const arrive = () => { if (!came) { came = true; this.asking--; } };
      this.gate(() => new Promise<void>((free) => {
        arrive();
        this.leases.push({ since: awakeNow(), free });
        this.feed();
        this.settle();
      })).catch(() => {
        arrive();
        if (!this.leases.length && !this.asking) for (const w of this.line.splice(0)) w.done(null);
      });
    }
  }

  private feed() {
    if (!this.leases.length || !this.hands.length) return;
    for (const w of this.line.splice(0)) {
      const h = this.hands.reduce((a, b) => (b.weight < a.weight ? b : a));
      w.at = h; h.jobs.set(w.job.id, w); h.weight += w.job.blob.size; h.fresh.push(w.job); this.out++;
      h.quiet ??= awakeTimeout(() => this.fail(), this.patience);
    }
    this.spread();
    if (!this.flushing) {
      this.flushing = true;
      queueMicrotask(() => {
        this.flushing = false;
        for (const h of [...this.hands]) if (h.fresh.length) this.tell(h, { jobs: h.fresh.splice(0) });
      });
    }
  }

  private spread() {
    const busy = this.hands.filter((h) => h.jobs.size);
    let left = this.leases.length;
    busy.forEach((h, i) => {
      const n = Math.max(1, Math.min(h.jobs.size, Math.ceil(left / (busy.length - i))));
      left -= n;
      if (n !== h.most) { h.most = n; this.tell(h, { most: n }); }
    });
  }

  private settle() {
    while (this.leases.length > this.out + this.line.length) this.leases.pop()!.free();
    const old = this.leases[0];
    if (old && !this.asking && awakeNow() - old.since > (this.leases.length > 1 ? TURN : 20 * TURN)) { this.leases.shift(); old.free(); this.borrow(); }
    if (this.leases.length) this.spread();
  }
}
