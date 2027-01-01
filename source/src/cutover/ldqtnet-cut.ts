
import { bodyReader } from '../core/stall.ts';

const LEAST = 256 * 1024;

type Get = (url: string, range: string, signal?: AbortSignal, fresh?: boolean) => Promise<Response>;
export interface CutHost {
  waits(url: string, lo: number, hi: number): boolean;
  clear(url: string, lo: number, hi: number): Promise<void>;
  cut(bytes: number): void;
}

export function cuttable(get: Get, host: CutHost) {
  const live = new Set<() => void>();
  const send: Get = async (url, range, signal, fresh) => {
    const m = /^bytes=(\d+)-(\d+)$/.exec(range);
    if (!m || !signal) return get(url, range, signal, fresh);
    const lo = +m[1], hi = +m[2] + 1, len = hi - lo;
    let ctl = new AbortController(), cut = false, sent = false, got = 0;
    const stop = () => { if (!sent || cut || len - got < LEAST || !host.waits(url, lo, hi)) return; cut = true; host.cut(len - got); ctl.abort(); };
    const quit = () => ctl.abort(signal.reason);
    signal.addEventListener('abort', quit, { once: true });
    const end = () => { live.delete(stop); signal.removeEventListener('abort', quit); };
    const open = async () => {
      sent = false;
      for (;;) {
        signal.throwIfAborted();
        while (host.waits(url, lo, hi)) {
          let off = () => {};
          await Promise.race([host.clear(url, lo, hi), new Promise((_, no) => { const f = () => no(signal.reason); signal.addEventListener('abort', f, { once: true }); off = () => signal.removeEventListener('abort', f); })]).finally(off);
          signal.throwIfAborted();
        }
        ctl = new AbortController(); cut = false; sent = true;
        try {
          const r = await get(url, `bytes=${lo + got}-${hi - 1}`, ctl.signal, fresh);
          if (!cut) return r;
          r.body?.cancel().catch(() => {});
        } catch (e) { if (!cut || signal.aborted) throw e; }
      }
    };
    live.add(stop);
    let r: Response;
    try { r = await open(); } catch (e) { end(); throw e; }
    const whole = r.headers.get('content-range');
    if (r.status !== 206 || !r.body || !whole?.startsWith(`bytes ${lo}-`)) { end(); return r; }
    let reader = bodyReader(r);
    const body = new ReadableStream<Uint8Array>({
      async pull(c) {
        for (;;) {
          try {
            const x = await reader.read();
            if (x.done) { end(); c.close(); return; }
            got += x.value.byteLength;
            c.enqueue(x.value);
            return;
          } catch (e) {
            if (!cut || signal.aborted) { end(); c.error(e); return; }
          }
          try {
            if (got >= len) { end(); c.close(); return; }
            const n = await open();
            if (n.status !== 206 || !n.body || n.headers.get('content-range') !== whole.replace(`bytes ${lo}-`, `bytes ${lo + got}-`)) {
              n.body?.cancel().catch(() => {});
              throw new Error(`${url}: short read`);
            }
            reader = bodyReader(n);
          } catch (e) { end(); c.error(e); return; }
        }
      },
      cancel() { end(); ctl.abort(); },
    });
    const out = new Response(body, { status: 206, statusText: r.statusText, headers: r.headers });
    Object.defineProperty(out, 'url', { value: r.url });
    return out;
  };
  return { send, cut: () => { for (const f of [...live]) f(); } };
}
