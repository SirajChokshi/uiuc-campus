
import { awakeTimeout } from '../awake.ts';
import { countDecoded } from '../bitmap-counter.ts';
import { mayLeave } from '../hillclimb/start/stimg-decode.ts';

interface Job { id: number; blob: Blob; o: ImageBitmapOptions }
export interface PoolAsk { most?: number; jobs?: Job[]; first?: boolean }
export interface PoolTell { id: number; img?: ImageBitmap; up?: boolean }

export const TRIP_DECODE = { most: 12, workers: 3, here: 8, patience: 15000, start: 400 };
export const tripDecodeStats = { away: 0, here: 0, unstarted: 0 };

export const canPool = () => typeof Worker !== 'undefined' && /Chrome\/\d+/.test(globalThis.navigator?.userAgent ?? '') && mayLeave(globalThis.createImageBitmap);

interface Hand { w: Worker; jobs: Map<number, (img: ImageBitmap | null) => void>; weight: number; fresh: Job[]; quiet?: () => void; up: boolean; late: boolean; starting?: () => void }

export class TripPool {
  private spawn: (() => Worker) | null;
  private hands: Hand[] = [];
  private next = 0;
  private flushing = false;
  constructor(spawn: (() => Worker) | null) { this.spawn = spawn; }
  get able() { return !!this.spawn; }

  warm() {
    if (!this.spawn || this.hands.length) return;
    const cores = globalThis.navigator?.hardwareConcurrency || 4, n = Math.max(1, Math.min(TRIP_DECODE.workers, cores >> 1));
    try {
      for (let i = 0; i < n; i++) {
        const h: Hand = { w: this.spawn(), jobs: new Map(), weight: 0, fresh: [], up: false, late: false };
        h.w.onmessage = ({ data: { id, img, up } }: MessageEvent<PoolTell>) => {
          if (!h.up) { h.up = true; h.late = false; h.starting?.(); h.starting = undefined; }
          if (up) return;
          const done = h.jobs.get(id);
          h.jobs.delete(id);
          this.watch(h);
          if (img) countDecoded(img);
          if (done) done(img ?? null); else img?.close();
        };
        h.w.onerror = (e) => { e.preventDefault(); this.fail(); };
        h.w.onmessageerror = () => this.fail();
        h.w.postMessage({ most: Math.ceil(TRIP_DECODE.most / n) } satisfies PoolAsk);
        this.hands.push(h);
      }
    } catch { this.fail(); }
  }

  private watch(h: Hand) {
    h.quiet?.();
    h.quiet = h.jobs.size ? awakeTimeout(() => this.fail(), TRIP_DECODE.patience) : undefined;
  }

  private unstarted(h: Hand) {
    if (h.up || h.starting) return;
    h.starting = awakeTimeout(() => {
      h.starting = undefined;
      h.late = true; h.fresh = []; h.weight = 0;
      const left = [...h.jobs.values()]; h.jobs.clear();
      this.watch(h);
      tripDecodeStats.unstarted += left.length;
      for (const done of left) done(null);
    }, TRIP_DECODE.start);
  }

  private fail() {
    this.spawn = null;
    for (const h of this.hands.splice(0)) {
      h.quiet?.(); h.starting?.(); h.w.terminate();
      const left = [...h.jobs.values()]; h.jobs.clear();
      for (const done of left) done(null);
    }
  }

  decode(blob: Blob, o: ImageBitmapOptions, first = false): Promise<ImageBitmap | null> {
    this.warm();
    const h = this.hands.reduce<Hand | null>((a, b) => (b.late || (a && (a.up !== b.up ? a.up : a.weight <= b.weight)) ? a : b), null);
    if (!h) return Promise.resolve(null);
    return new Promise((ok) => {
      const id = this.next++, weight = blob.size + 16384;
      h.weight += weight;
      h.jobs.set(id, (img) => { h.weight -= weight; ok(img); });
      if (!h.quiet) this.watch(h);
      this.unstarted(h);
      if (first) { try { h.w.postMessage({ jobs: [{ id, blob, o }], first } satisfies PoolAsk); } catch { this.fail(); } return; }
      h.fresh.push({ id, blob, o });
      if (!this.flushing) {
        this.flushing = true;
        queueMicrotask(() => {
          this.flushing = false;
          for (const q of [...this.hands]) if (q.fresh.length) try { q.w.postMessage({ jobs: q.fresh.splice(0) } satisfies PoolAsk); } catch { this.fail(); }
        });
      }
    });
  }
}

let pool: TripPool | null = null;
export function tripPool(): TripPool | null {
  if (!pool) { if (!canPool()) return null; pool = new TripPool(() => new Worker(new URL('./tripload-worker.ts', import.meta.url), { type: 'module' })); }
  return pool.able ? pool : null;
}
export function usePool(p: TripPool | null) { pool = p; }

export const tripDecode = (blob: Blob, o: ImageBitmapOptions) => pooled(blob, o, false);
export const tripDecodeFirst = (blob: Blob, o: ImageBitmapOptions) => pooled(blob, o, true);
async function pooled(blob: Blob, o: ImageBitmapOptions, first: boolean): Promise<ImageBitmap> {
  const pool = tripPool(), img = await pool?.decode(blob, o, first);
  if (img) { tripDecodeStats.away++; return img; }
  tripDecodeStats.here++;
  if (!pool?.able) return createImageBitmap(blob, o);
  if (running >= TRIP_DECODE.here) await new Promise<void>((r) => line.push(r)); else running++;
  try { return await createImageBitmap(blob, o); } finally { const go = line.shift(); if (go) go(); else running--; }
}


const hurried = new Map<string, number>();
let running = 0;
const line: (() => void)[] = [];

export function hurryDecodes(path: string) {
  hurried.set(path, (hurried.get(path) ?? 0) + 1);
  tripPool()?.warm();
  let on = true;
  return () => {
    if (!on) return;
    on = false;
    const n = (hurried.get(path) ?? 1) - 1;
    if (n > 0) hurried.set(path, n); else hurried.delete(path);
  };
}
export const hurries = (path: string | undefined) => hurried.size > 0 && path !== undefined && hurried.has(path);

let hurriedNow = 0;
const waiting: (() => void)[] = [];
export const hurryBusy = () => hurriedNow > 0;
const GIVE_WAY = 3000;
export const afterHurry = () => new Promise<void>((r) => { const t = setTimeout(r, GIVE_WAY); waiting.push(() => { clearTimeout(t); r(); }); });

export async function runHurried<T>(f: () => Promise<T>): Promise<T> {
  hurriedNow++;
  try {
    if (tripPool()) return await f();
    if (running >= TRIP_DECODE.here) await new Promise<void>((r) => line.push(r)); else running++;
    try { return await f(); } finally { const go = line.shift(); if (go) go(); else running--; }
  } finally { if (--hurriedNow === 0) for (const go of waiting.splice(0)) go(); }
}
