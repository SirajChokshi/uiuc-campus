import { awakeNow, awakeTimeout } from './awake.ts';

export const STALL = {
  net: 60000,
  woken: 15000,
  queued: 300000,
  worker: 30000,
  image: 60000,
};

export class StallError extends Error {
  constructor(what: string, ms: number) { super(`${what}: stalled for ${Math.round(ms / 1000)} s`); this.name = 'StallError'; }
}

export interface Watch {
  moved(): void;
  end(): void;
}
interface Watched { idle: number; total: number; limit: number; slept?: boolean; net: boolean; waiting: boolean; fail: (ms: number) => void }

const watched = new Set<Watched>();
let cancel: (() => void) | undefined, traffic = false, flowed = 0;
export const flow = () => flowed;

function arm() {
  const every = Math.max(5, Math.min(2000, Math.min(STALL.net, STALL.worker, STALL.image) / 10)), from = awakeNow(), wall = performance.now();
  cancel = awakeTimeout(() => {
    const step = awakeNow() - from, late = step > every * 3;
    if (performance.now() - wall - step > every) for (const w of watched) if (w.net) w.slept = true;
    tick(late ? 0 : step);
  }, every);
}

function tick(step: number) {
  const busy = traffic;
  traffic = false;
  for (const w of [...watched]) {
    w.total += step;
    if (!(w.waiting && busy)) w.idle += step;
    const over = w.idle >= (w.slept ? Math.min(w.limit, STALL.woken) : w.limit) ? w.idle : w.waiting && w.total >= Math.max(w.limit, STALL.queued) ? w.total : 0;
    if (over) { watched.delete(w); w.fail(over); }
  }
  cancel = undefined;
  if (watched.size) arm();
}

export function watch(limit: number, fail: (ms: number) => void, net = false, waiting = false): Watch {
  const w: Watched = { idle: 0, total: 0, limit, net, waiting, fail };
  watched.add(w);
  if (!cancel) arm();
  return {
    moved() { w.idle = w.total = 0; w.slept = false; w.waiting = false; if (net) { traffic = true; flowed++; } },
    end() { watched.delete(w); if (!watched.size) { cancel?.(); cancel = undefined; traffic = false; } },
  };
}

export function bounded<T>(work: Promise<T>, limit: number, what: string, late?: (v: T) => void): Promise<T> {
  return new Promise<T>((ok, no) => {
    let over = false;
    const w = watch(limit, (ms) => { over = true; no(new StallError(what, ms)); });
    work.then((v) => { if (over) late?.(v); else { w.end(); ok(v); } }, (e) => { if (!over) { w.end(); no(e); } });
  });
}

class Transfer {
  private ctl = new AbortController();
  private outer?: AbortSignal | null;
  private what: string;
  private w?: Watch;
  private fail?: (e: Error) => void;
  private cut = () => this.ctl.abort(this.outer!.reason);

  constructor(what: string, outer?: AbortSignal | null) {
    this.what = what; this.outer = outer;
    if (outer?.aborted) this.cut(); else outer?.addEventListener('abort', this.cut, { once: true });
  }
  get signal() { return this.ctl.signal; }
  start(waiting: boolean) {
    this.w = watch(STALL.net, (ms) => { const e = new StallError(this.what, ms); this.fail?.(e); this.ctl.abort(e); }, true, waiting);
  }
  moved() { this.w?.moved(); }
  pause() { this.w?.end(); this.w = undefined; this.fail = undefined; }
  end() { this.pause(); this.outer?.removeEventListener('abort', this.cut); }
  race<T>(p: Promise<T>): Promise<T> {
    return new Promise<T>((ok, no) => { this.fail = no; p.then(ok, no); });
  }
}

const bodies = new WeakMap<Response, Transfer>();

async function drain(t: Transfer, body: ReadableStream<Uint8Array>, size: number) {
  const reader = body.getReader();
  let out = new Uint8Array(size > 0 && size < 2 ** 30 ? size : 65536), n = 0;
  t.start(false);
  try {
    for (;;) {
      const { done, value } = await t.race(reader.read());
      if (done) break;
      t.moved();
      if (n + value.byteLength > out.byteLength) { const more = new Uint8Array(Math.max(out.byteLength * 2, n + value.byteLength)); more.set(out.subarray(0, n)); out = more; }
      out.set(value, n); n += value.byteLength;
    }
  } catch (e) { reader.cancel(e).catch(() => {}); throw e; } finally { t.end(); }
  return n === out.byteLength ? out.buffer : out.buffer.slice(0, n);
}

function guard(r: Response, t: Transfer) {
  const body = typeof Response !== 'undefined' && r instanceof Response ? r.body : null;
  if (!body) { t.end(); return r; }
  bodies.set(r, t);
  const plain = r.arrayBuffer.bind(r);
  const bytes = () => (r.bodyUsed || body.locked ? plain() : drain(t, body, Number(r.headers.get('content-length')) || 0));
  const text = async () => new TextDecoder().decode(await bytes());
  const own = (k: string, value: unknown) => Object.defineProperty(r, k, { value, configurable: true, writable: true });
  own('arrayBuffer', bytes);
  own('text', text);
  own('json', async () => JSON.parse(await text()));
  own('blob', async () => new Blob([await bytes()], { type: r.headers.get('content-type') ?? '' }));
  return r;
}

export function bodyReader(r: Response): Pick<ReadableStreamDefaultReader<Uint8Array>, 'read'> {
  const reader = r.body!.getReader(), t = bodies.get(r);
  if (!t) return reader;
  t.start(false);
  return { read: () => t.race(reader.read()).then((c) => { if (c.done) t.end(); else t.moved(); return c; }, (e) => { t.end(); reader.cancel(e).catch(() => {}); throw e; }) };
}

export async function watchedFetch(url: string, init?: RequestInit, get: (u: string, i?: RequestInit) => Promise<Response> = (u, i) => fetch(u, i)): Promise<Response> {
  const t = new Transfer(url, init?.signal);
  t.start(true);
  let r: Response, sent: Promise<Response> | undefined;
  try { sent = get(url, init && { ...init, signal: t.signal }); r = await t.race(sent); } catch (e) {
    t.end();
    sent?.then((late) => late.body?.cancel(), () => {}).catch(() => {});
    throw e;
  }
  t.moved(); t.pause();
  if (!r.ok) { t.end(); return r; }
  return guard(r, t);
}
