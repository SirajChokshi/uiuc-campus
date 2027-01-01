
import { awakeNow } from './awake.ts';
import { patientFetch } from './net.ts';
import { awayFetch, type Away } from './pack-away.ts';
import { readBody, watching } from './progress.ts';
import { setSignedOut, waitingPlayer } from './signin.ts';
import { StallError } from './stall.ts';

export const AUTH = {
  probe: [2000, 5000],
  hold: 60000,
  tick: 250,
  patience: 5000,
  calm: 10000,
};

export class PageError extends Error {
  constructor(url: string) { super(`${url}: got a page`); }
}

const drop = (r: Response) => { r.body?.cancel().catch(() => {}); };
const barred = (s: number) => s === 401 || s === 403;
const busy = (s: number) => s === 429 || s >= 500;

export function isPage(b: ArrayBuffer) {
  const u = new Uint8Array(b, 0, Math.min(b.byteLength, 256));
  let i = 0;
  while (i < u.length && (u[i] <= 32 || u[i] >= 0xbb)) i++;
  return u[i] === 60 && /^<(!doctype html|html|head|body|script|meta|title)\b/i.test(new TextDecoder().decode(u.subarray(i)));
}

const suspect = (e: unknown) => e instanceof PageError || e instanceof TypeError || (e instanceof Error && !(e instanceof StallError) && /: 40[13]$/.test(e.message));

type Verdict = 'in' | 'out' | 'unknown';

export class PackAuth {
  private good?: string;
  private out: { back: Promise<void>; open: () => void; since: number } | null = null;
  private asking?: Promise<Verdict>;
  private calmUntil = -Infinity;
  away?: Away;

  served(url: string) { this.good = url; }

  async stale(store: Cache, key: string) {
    if (key.includes('?at=')) return false;
    try { const r = await store.match(key); return !!r && isPage(await (await r.blob()).slice(0, 256).arrayBuffer()); } catch { return false; }
  }

  async fetch(url: string, range: string, signal?: AbortSignal, fresh = false): Promise<Response> {
    const init: RequestInit = { headers: { Range: range }, ...(signal && { signal }), ...(fresh && { cache: 'reload' as RequestCache }) };
    const to = this.away?.to(url);
    const r = await (to ? awayFetch((u, o) => patientFetch(u, o, () => this.lapsed()), to, init) : patientFetch(url, init, () => this.lapsed()));
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    return r;
  }

  async part(url: string, r: Response, size: number, seen: (n: number) => void) {
    const b = await readBody(r, size, seen);
    if (b.byteLength < size && isPage(b)) throw new PageError(url);
    this.arrived(url);
    return b;
  }

  async whole(url: string, r: Response, seen: (n: number) => void) {
    const b = await readBody(r, Number(r.headers?.get('content-length')) || 0, seen);
    if (isPage(b)) throw new PageError(url);
    this.arrived(url);
    return b;
  }

  private arrived(url: string) { this.good = url; if (this.out && !this.away?.to(url)) this.out.open(); }

  async waited(e: unknown, signal?: AbortSignal) {
    if (!suspect(e) || signal?.aborted || !(await this.lapsed())) return false;
    return this.wait(signal).catch(() => false);
  }

  private async lapsed() {
    if (this.out) return awakeNow() - this.out.since < AUTH.hold;
    const probe = this.away ? this.away.manifest : this.good;
    if (!probe || awakeNow() < this.calmUntil) return false;
    this.asking ??= this.ask(probe).then((v) => {
      this.asking = undefined;
      if (v === 'out') this.signOut(probe); else this.calmUntil = awakeNow() + AUTH.calm;
      return v;
    });
    return (await this.asking) === 'out';
  }

  private async ask(url: string): Promise<Verdict> {
    const init = (): RequestInit => ({ headers: { Range: 'bytes=0-255' }, cache: 'no-store', signal: AbortSignal.timeout?.(AUTH.patience) });
    try {
      const r = await fetch(url, init());
      if (barred(r.status)) { drop(r); return 'out'; }
      if (busy(r.status)) { drop(r); return 'unknown'; }
      if (!r.ok) { drop(r); return 'in'; }
      return isPage(await head(r)) ? 'out' : 'in';
    } catch (e) {
      if (!(e instanceof TypeError)) return 'unknown';
    }
    try {
      const r = await fetch(url, { ...init(), redirect: 'manual' });
      drop(r);
      return r.type === 'opaqueredirect' || barred(r.status) ? 'out' : 'in';
    } catch { return 'unknown'; }
  }

  private signOut(url: string) {
    if (this.out) return;
    console.warn('[assets] downloads refused; waiting for sign-in');
    let open!: () => void, wake = () => {};
    const back = new Promise<void>((ok) => { open = ok; });
    const events = ['focus', 'online', 'visibilitychange'], poke = () => wake();
    const out = this.out = { back, since: awakeNow(), open: () => {
      if (this.out !== out) return;
      this.out = null; wake();
      for (const e of events) globalThis.removeEventListener?.(e, poke);
      open(); setSignedOut(false);
    } };
    for (const e of events) globalThis.addEventListener?.(e, poke);
    setSignedOut(true);
    void (async () => {
      for (let gap = AUTH.probe[0]; this.out === out; gap = Math.min(gap * 2, AUTH.probe[1])) {
        await new Promise<void>((ok) => { const t = setTimeout(ok, gap); (t as { unref?: () => void } | undefined)?.unref?.(); wake = () => { clearTimeout(t); ok(); }; });
        wake = () => {};
        if (this.out === out && (await this.ask(this.away?.manifest ?? url)) === 'in') out.open();
      }
    })();
  }

  private wait(signal?: AbortSignal): Promise<boolean> {
    const out = this.out;
    if (!out) return Promise.resolve(true);
    return new Promise((ok, no) => {
      const end = () => { clearInterval(t); signal?.removeEventListener('abort', quit); };
      const quit = () => { end(); no(signal!.reason); };
      const look = () => { if (watching() || waitingPlayer() || awakeNow() - out.since >= AUTH.hold) { end(); ok(false); } };
      const t = setInterval(look, AUTH.tick);
      signal?.addEventListener('abort', quit, { once: true });
      void out.back.then(() => { end(); ok(true); });
      if (signal?.aborted) quit(); else look();
    });
  }
}

async function head(r: Response): Promise<ArrayBuffer> {
  const reader = r.body?.getReader?.();
  if (!reader) return r.arrayBuffer();
  try {
    const { value } = await reader.read();
    return value ? value.slice(0, 256).buffer : new ArrayBuffer(0);
  } finally { reader.cancel().catch(() => {}); }
}
