import { StallError, watchedFetch } from './stall.ts';

const BUSY = new Set([429, 502, 503, 504]);
const TRIES = 7, MAX_WAIT_S = 60;
let holdUntil = 0;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export async function patientFetch(url: string, init?: RequestInit, giveUp?: () => Promise<boolean>): Promise<Response> {
  for (let i = 0; ; i++) {
    const hold = holdUntil - Date.now();
    if (hold > 0) await sleep(hold);
    const backoff = Math.min(8000, 500 * 2 ** i) * (0.75 + Math.random() / 2);
    let r: Response;
    init?.signal?.throwIfAborted();
    try { r = await watchedFetch(url, init); } catch (e) {
      if (i >= 2 || init?.signal?.aborted || e instanceof StallError) throw e;
      let quit = false;
      const stop = giveUp?.().then((q) => { quit = q; if (!q) return sleep(backoff); });
      await (stop ? Promise.race([stop, sleep(backoff)]) : sleep(backoff));
      if (quit) throw e;
      continue;
    }
    if (!BUSY.has(r.status) || i >= TRIES - 1) return r;
    const after = Number(r.headers.get('retry-after')) || 0;
    if (after > MAX_WAIT_S) return r;
    r.body?.cancel().catch(() => {});
    const wait = Math.max(after * 1000, backoff);
    if (r.status === 429) holdUntil = Math.max(holdUntil, Date.now() + wait);
    else await sleep(wait);
  }
}

export class SharedLoad {
  private users = 0;
  private done = false;
  private ctl = new AbortController();
  readonly signal = this.ctl.signal;

  get wanted() { return this.users > 0; }
  finish() { this.done = true; }

  join<T>(work: Promise<T>, signal: AbortSignal | undefined, left: () => T, leave: () => boolean = () => true): Promise<T> {
    if (this.done) return work;
    if (!signal) { this.users = Infinity; return work; }
    this.users++;
    return new Promise<T>((ok, no) => {
      const quit = () => {
        if (--this.users === 0 && leave()) this.ctl.abort();
        try { ok(left()); } catch (e) { no(e); }
      };
      signal.addEventListener('abort', quit, { once: true });
      work.then(ok, no).finally(() => signal.removeEventListener('abort', quit));
    });
  }
}
