import { StallError } from '../stall.ts';
import { Cancelled, Lane, PATIENCE, Queue, clock, raised, type Priority } from './queue.ts';

export interface ByteSource {
  read(path: string, signal: AbortSignal): Promise<Blob>;
  size?(path: string): number | undefined;
}

export class FetchError extends Error {
  status: number;
  constructor(path: string, status: number) { super(`${path}: ${status}`); this.status = status; }
}

export interface ReadOptions { priority?: Priority | (() => Priority); signal?: AbortSignal }

interface Pending {
  path: string;
  ctl: AbortController;
  readers: Set<() => Priority>;
  body: Promise<Blob>;
}

const FALLBACK: Priority = { lane: Lane.refine, score: 0 };
const RETRIES = 2;
const sleep = (ms: number, s: AbortSignal) => new Promise<void>((ok, no) => {
  const t = setTimeout(ok, ms);
  s.addEventListener('abort', () => { clearTimeout(t); no(new Cancelled('read')); }, { once: true });
});

export class Downloads {
  readonly queue: Queue;
  readonly stats = { requests: 0, bytes: 0, hits: 0, shared: 0, cancelled: 0, retries: 0, failed: 0, cached: 0,   rate: 0,   latency: 0.5 };
  cacheLimit: number;
  backoffMs = 400;
  private source: ByteSource;
  private pending = new Map<string, Pending>();
  private cache = new Map<string, Blob>();
  private sizes = new Map<string, number>();

  constructor(source: ByteSource, o: { slots?: number; cache?: number } = {}) {
    this.source = source;
    this.queue = new Queue({ slots: o.slots ?? 8, inflight: 48 << 20, patience: PATIENCE });
    this.cacheLimit = o.cache ?? 32 << 20;
  }

  size(path: string) { return this.sizes.get(path) ?? this.source.size?.(path); }
  has(path: string) { return this.cache.has(path); }

  read(path: string, o: ReadOptions = {}): Promise<Blob> {
    if (o.signal?.aborted) return Promise.reject(new Cancelled(path));
    const hit = this.cache.get(path);
    if (hit) { this.cache.delete(path); this.cache.set(path, hit); this.stats.hits++; return Promise.resolve(hit); }
    const given = o.priority ?? FALLBACK, pri = typeof given === 'function' ? given : () => given;
    const me = () => pri();
    let p = this.pending.get(path);
    if (p) this.stats.shared++;
    else {
      const fresh = { path, ctl: new AbortController(), readers: new Set() } as Pending;
      p = fresh;
      this.pending.set(path, p);
      const top = (): Priority => {
        let best: Priority | undefined;
        for (const r of fresh.readers) { const q = r(); best = best ? raised(best, q) : { ...q }; }
        return best ?? { lane: Lane.ahead, score: -Infinity };
      };
      fresh.body = this.queue.run(top, () => this.download(fresh), { signal: fresh.ctl.signal, size: this.size(path) })
        .then((b) => { this.keep(path, b); return b; })
        .finally(() => { if (this.pending.get(path) === fresh) this.pending.delete(path); });
      fresh.body.catch(() => {});
    }
    const job = p;
    job.readers.add(me);
    const signal = o.signal;
    if (!signal) return job.body;
    return new Promise<Blob>((ok, no) => {
      const gone = () => {
        job.readers.delete(me);
        if (!job.readers.size && this.pending.get(path) === job) {
          this.pending.delete(path);
          this.stats.cancelled++;
          job.ctl.abort();
        }
        no(new Cancelled(path));
      };
      signal.addEventListener('abort', gone, { once: true });
      job.body.then(ok, no).finally(() => signal.removeEventListener('abort', gone));
    });
  }

  private async download(p: Pending): Promise<Blob> {
    const signal = p.ctl.signal;
    for (let n = 0; ; n++) {
      if (signal.aborted) throw new Cancelled(p.path);
      const t = clock();
      this.stats.requests++;
      try {
        const b = await this.source.read(p.path, signal), dt = Math.max(1e-3, clock() - t);
        this.stats.bytes += b.size;
        this.sizes.set(p.path, b.size);
        this.stats.latency += (dt - this.stats.latency) * 0.1;
        if (b.size > 65536) this.stats.rate = this.stats.rate ? this.stats.rate * 0.8 + (b.size / dt) * 0.2 : b.size / dt;
        return b;
      } catch (e) {
        if (signal.aborted) throw new Cancelled(p.path);
        const s = e instanceof FetchError ? e.status : 0;
        const lasting = s >= 400 && s < 500 && s !== 408 && s !== 429;
        if (lasting || n >= RETRIES || e instanceof StallError) { this.stats.failed++; throw e; }
        this.stats.retries++;
        await sleep(this.backoffMs * 2 ** n, signal);
      }
    }
  }

  private keep(path: string, b: Blob) {
    if (b.size > this.cacheLimit / 2 || this.cache.has(path)) return;
    this.cache.set(path, b); this.stats.cached += b.size;
    this.trim(this.cacheLimit);
  }

  trim(limit = 0) {
    for (const [k, b] of this.cache) {
      if (this.stats.cached <= limit) break;
      this.cache.delete(k); this.stats.cached -= b.size;
    }
  }
}
