


import type * as THREE from 'three/webgpu';
import { uploadsSettled } from '../../held-uploads.ts';
import { attachCompression, compressStats, compressor, lend, type Compressor, type Encoder, type Lent } from '../../slim/compress.ts';
import { GpuEncoder, type Pace } from '../../slim/compress-gpu.ts';
import { STEADY } from '../../slim/kernel-pace.ts';


type Any = any;

export const SLICE = 1 << 14;
export const FLIGHT = 16 * SLICE, WIDEST = 32 * SLICE;
export const RATE = 2 * STEADY;
export const BUSY = 0.2;
const SPARE = 250, AIM = 20;

export function limits(cost: number) {
  if (!cost) return { flight: FLIGHT, rate: RATE };
  return { flight: Math.max(SLICE, Math.min(WIDEST, AIM / cost)), rate: Math.min(RATE, BUSY / cost) };
}

export const earlyStats = { done: 0, saved: 0, blocks: 0, runs: 0 };

const wait = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));

class Early {
  c: Compressor | null = null;
  loading = true;
  private make: (device: Any) => Promise<Encoder>;
  private made: Promise<Encoder> | null = null;
  private line: Promise<unknown> = Promise.resolve();
  private ended: Promise<void>;
  private due = 0;
  private sent = 0;
  private room = 0;
  private waited = false;
  private budget: { gpuMs: number; cost?: number } | undefined;

  constructor(after: Promise<unknown>, make: (device: Any) => Promise<Encoder>) {
    this.make = make;
    this.ended = after.then(() => {
      this.loading = false;
      earlyStats.done = compressStats.done; earlyStats.saved = compressStats.saved;
      if (live === this) live = null;
    });
  }

  get on() { return this.loading && !!this.c && compressor() === this.c; }

  open(dev?: Any): Promise<Encoder> {
    return (this.made ??= this.make(dev).then((e) => this.paced(e, dev)));
  }

  private paced(e: Encoder, dev: Any): Encoder {
    this.budget = e.budget;
    const encode = e.encode.bind(e);
    e.encode = async (src, s, use, pace, label) => {
      if (!pace || pace.most || !this.loading) return encode(src, s, use, pace, label);
      await this.clear();
      if (!(await pace.pause(0))) return null;
      this.begin();
      const own = () => SLICE, self = this;
      return encode(src, s, use, {
        hurried: () => !!pace.hurried?.(),
        get most() { return self.loading ? own : undefined; },
        timed: () => {
          const last = !this.loading || this.sent + 2 * SLICE > this.room;
          this.waited = last && !!dev.features?.has?.('timestamp-query');
          return last;
        },
        guard: (f) => pace.guard(f),
        pause: async (n) => { if (n) await this.rest(dev, n); return pace.pause(0); },
      }, label);
    };
    return e;
  }

  private clear() { return this.loading ? Promise.race([uploadsSettled(), this.ended]) : undefined; }

  private begin() {
    const now = performance.now(), { flight, rate } = limits(this.budget?.cost ?? 0);
    this.sent = 0; earlyStats.runs++;
    this.due = Math.max(this.due, now - SPARE);
    this.room = Math.min(flight, Math.max(2 * SLICE, (now - this.due) * rate));
  }

  private async rest(dev: Any, blocks: number) {
    const waited = this.waited;
    this.waited = false;
    this.sent += blocks; this.due += blocks / limits(this.budget?.cost ?? 0).rate;
    earlyStats.blocks += blocks;
    if (this.sent + SLICE <= this.room) return;
    if (!waited) await dev.queue.onSubmittedWorkDone();
    const ahead = this.due - performance.now();
    if (this.loading && ahead >= 4) await wait(ahead);
    await this.clear();
    if (this.loading) this.begin();
  }

  turn(f: (e: Encoder) => Promise<unknown>): Promise<boolean> {
    let mine = false;
    const job = this.line.then(async () => {
      await null;
      if (!this.on) return false;
      const e = await this.open().catch(() => null);
      if (!e || !this.on) return false;
      mine = true;
      await f(e);
      return true;
    });
    this.line = job.catch(() => {});
    return Promise.race([job, this.ended.then(() => mine && job)]);
  }
}

let live: Early | null = null;
export const earlyOn = () => !!live?.on;

export function attachEarly(renderer: unknown, after: Promise<unknown>, make: (device: Any) => Promise<Encoder> = GpuEncoder.open): Compressor | null {
  const early = new Early(after, make);
  early.c = attachCompression(renderer, Promise.resolve(), (dev) => early.open(dev).catch((err) => after.then(() => { throw err; })));
  early.c?.hold(after);
  live = early.c ? early : null;
  return early.c;
}

export function packEarly(t: THREE.Texture) {
  const E = live;
  if (!E?.on) return;
  void E.turn(async () => {
    const r = E.c!.shared().r;
    if (typeof r.initTexture !== 'function') return;
    if (t.source.dataReady) r.initTexture(t);
    await E.c!.ahead(t);
  }).catch((err) => console.warn('[compress] early work failed:', err));
}

export async function lendEarly(run: (lent: Lent | null) => Promise<void>): Promise<void> {
  const E = live;
  if (E?.on && await E.turn(() => lend(true).then(run))) return;
  await run(await lend());
}
