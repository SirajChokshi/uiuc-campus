
import { fetchSpan } from './boot-read.js';

const SERVED = '__boot_served__';
const KEEP = 32 << 20, WHOLE = 6e5, MOST = 4 << 20;

export function blocks(files, get, keep = KEEP) {
  const held = new Map();
  let order = [], total = 0, queue = [];
  const find = (f, lo, hi) => held.get(f)?.find((s) => lo >= s.lo && hi <= s.hi);
  const drop = (s) => { const l = held.get(s.f), i = l.indexOf(s); if (i >= 0) { l.splice(i, 1); total -= s.hi - s.lo; } order = order.filter((o) => o !== s); };
  function send() {
    const list = queue.sort((a, b) => (a.f < b.f ? -1 : a.f > b.f ? 1 : a.lo - b.lo)), runs = [];
    queue = [];
    let g = null;
    for (const q of list) {
      const had = find(q.f, q.lo, q.hi);
      if (had) { q.s = had; continue; }
      const [size, pad] = files[q.f];
      let lo = size <= WHOLE ? 0 : Math.max(0, q.lo - pad), hi = size <= WHOLE ? size : Math.min(size, q.hi + pad);
      for (const s of held.get(q.f) ?? []) { if (s.lo < q.lo && s.hi > lo) lo = Math.min(q.lo, s.hi); if (s.hi > q.hi && s.lo < hi) hi = Math.max(q.hi, s.lo); }
      if (g && g.f === q.f && lo <= g.hi + pad && hi - g.lo <= MOST) g.hi = Math.max(g.hi, hi);
      else runs.push((g = { f: q.f, lo, hi }));
      q.s = g;
    }
    for (const s of runs) {
      s.p = get(s.f, s.lo, s.hi);
      s.p.catch(() => drop(s));
      (held.get(s.f) ?? held.set(s.f, []).get(s.f)).push(s);
      order.push(s); total += s.hi - s.lo;
    }
    while (total > keep && order.length > runs.length) drop(order[0]);
    for (const q of list) q.s.p.then((b) => q.ok(b.slice(q.lo - q.s.lo, q.hi - q.s.lo)), q.no);
  }
  return (f, lo, hi) => new Promise((ok, no) => { if (queue.push({ f, lo, hi, ok, no }) === 1) setTimeout(send, 15); });
}

export const serving = () => Array.isArray(SERVED) && SERVED.length > 0 && typeof Worker === 'function';

let hub = null;

export function serveWorkers({ base, whole, tiled, count }) {
  if (!serving()) return;
  const read = blocks(tiled, async (f, lo, hi) => {
    const b = await fetchSpan(new URL(f, base).href, lo, hi);
    count(b.byteLength);
    return b;
  });
  const answer = (url, lo, hi) => {
    if (!url.startsWith(base)) return null;
    const f = decodeURI(url.slice(base.length));
    if (hi === undefined) return whole(f);
    return Object.hasOwn(tiled, f) && hi <= tiled[f][0] ? read(f, lo, hi) : null;
  };
  const first = !hub;
  hub = answer;
  if (!first) return;
  const names = new Set(SERVED.map((f) => new URL(f, import.meta.url).href));
  globalThis.Worker = new Proxy(globalThis.Worker, {
    construct(C, args, to) {
      const w = Reflect.construct(C, args, to);
      let url = '';
      try { url = new URL(String(args[0]), location.href).href; } catch {   }
      if (names.has(url)) {
        const ch = new MessageChannel(), mine = hub;
        ch.port1.onmessage = ({ data: { id, url: u, lo, hi } }) => {
          Promise.resolve().then(() => mine(u, lo, hi)).then((b) => (b ? ch.port1.postMessage({ id, b }, [b]) : ch.port1.postMessage({ id })), () => ch.port1.postMessage({ id }));
        };
        w.postMessage({ bootPort: ch.port2 }, [ch.port2]);
      }
      return w;
    },
  });
}
