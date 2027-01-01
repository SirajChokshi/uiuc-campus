// Reads ranges of tiled files in few requests. The host allows about 1,200 requests a minute for the whole game,
// so ranges asked for together travel as a few long spans, fetched bytes are kept for a while, and a budget per
// minute bounds what this reader adds.

const K = 1024;
/** Bytes of a gap worth bridging, spans per file in one batch, the longest span, and the extent read as one. */
const GAP = 256 * K, PER_FILE = 2, SPAN = 4 << 20, JOIN = 1 << 20;
/** Compressed bytes kept, and how far a span reaches past what was asked so that the next steps find their bytes. */
const KEEP = 6 << 20, PAD = [48 * K, 320 * K];
/** Requests a minute after which each file takes one span, and after which reads wait. */
export const SOFT = 90, HARD = 180;

/** Groups [{ off, len }] of one file into spans [{ lo, hi, list }]. */
export function spans(list, { gap = GAP, most = PER_FILE, span = SPAN } = {}) {
  const a = list.slice().sort((p, q) => p.off - q.off), gaps = [];
  let hi = -Infinity;
  for (const e of a) { if (hi > -Infinity && e.off - hi > gap) gaps.push([e.off - hi, e]); hi = Math.max(hi, e.off + e.len); }
  // Only the widest `most - 1` gaps may cut.
  const cuts = new Set(gaps.sort((p, q) => q[0] - p[0]).slice(0, most - 1).map((g) => g[1]));
  const out = [];
  let s = null;
  for (const e of a) {
    if (!s || cuts.has(e) || (e.off >= s.hi && e.off + e.len - s.lo > span)) out.push((s = { lo: e.off, hi: e.off + e.len, list: [] }));
    s.hi = Math.max(s.hi, e.off + e.len); s.list.push(e);
  }
  return out;
}

/**
 * get(path, init) -> Response. size(path) -> bytes of the file, or 0 when unknown. ahead(path) -> bytes one
 * window spans in that file, read ahead on both sides.
 * Returns { read(path, off, len) -> Promise<Uint8Array>, whole(path) -> Promise<ArrayBuffer>, stats }.
 */
export function reader(get, { size = () => 0, ahead = () => 0, now = () => performance.now(), wait = 4, soft = SOFT, hard = HARD } = {}) {
  const stats = { requests: 0, bytes: 0, kept: 0 };
  const sent = [];
  let held = [], queue = [], timer = 0;
  const whole = new Map(); // files a server without ranges sent whole

  const recent = () => { const t = now(); while (sent.length && t - sent[0] > 60000) sent.shift(); return sent.length; };
  const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));

  async function fetchOnce(path, init) {
    for (let i = 0; ; i++) {
      while (recent() >= hard) await pause(Math.max(50, 60000 - (now() - sent[0]) + 10));
      sent.push(now()); stats.requests++;
      try {
        const r = await get(path, init);
        if (r.ok === false) throw new Error(`${path}: ${r.status}`);
        const b = await r.arrayBuffer();
        stats.bytes += b.byteLength;
        return { b, status: r.status };
      } catch (e) {
        if (i >= 2 || /: 40[34]$/.test(e?.message ?? '')) throw e;
        await pause(/429/.test(e?.message ?? '') ? 2000 * (i + 1) : 250 * (i + 1));
      }
    }
  }

  const find = (path, off, len) => held.find((s) => s.path === path && off >= s.lo && off + len <= s.hi);
  const keep = (s) => {
    held.push(s); stats.kept += s.hi - s.lo;
    while (stats.kept > KEEP && held.length > 1) { const o = held.shift(); stats.kept -= o.hi - o.lo; }
  };
  const part = (s, off, len) => s.p.then((b) => new Uint8Array(b, off - s.lo, len));

  function send() {
    timer = 0;
    const by = new Map();
    for (const q of queue) {
      const s = find(q.path, q.off, q.len);
      if (s) part(s, q.off, q.len).then(q.ok, q.no);
      else (by.get(q.path) ?? by.set(q.path, []).get(q.path)).push(q);
    }
    queue = [];
    const tight = recent() >= soft;
    for (const [path, list] of by) {
      const total = size(path), extent = Math.max(...list.map((q) => q.off + q.len)) - Math.min(...list.map((q) => q.off));
      for (const g of spans(list, tight || extent <= JOIN ? { most: 1, span: Infinity } : {})) {
        let lo = g.lo, hi = g.hi;
        if (total) {
          const pad = Math.min(PAD[1], Math.max(PAD[0], (hi - lo) >> 2, ahead(path) >> 1)) * (tight ? 2 : 1);
          lo = Math.max(0, lo - pad); hi = Math.min(Math.max(total, hi), hi + pad);
          // Leave out what is held on either side.
          for (const o of held) if (o.path === path) { if (o.lo <= lo && o.hi > lo) lo = Math.min(g.lo, o.hi); if (o.hi >= hi && o.lo < hi) hi = Math.max(g.hi, o.lo); }
          if (lo < PAD[0]) lo = 0;
          if (total - hi < PAD[0]) hi = Math.max(hi, total);
        }
        const s = { path, lo, hi };
        s.p = (whole.get(path) ?? fetchOnce(path, { headers: { range: `bytes=${lo}-${hi - 1}` } }).then(({ b, status }) => {
          if (status === 206 || (status === undefined && b.byteLength === hi - lo)) return { b };
          // A server without ranges sends the whole file; keep that one.
          if (whole.size >= 4) whole.delete(whole.keys().next().value);
          whole.set(path, Promise.resolve({ b, all: true }));
          return { b, all: true };
        })).then(({ b, all }) => {
          if (all) b = b.slice(lo, hi);
          if (b.byteLength !== hi - lo) throw new Error(`${path}: short read`);
          return b;
        });
        keep(s);
        s.p.catch(() => { const i = held.indexOf(s); if (i >= 0) { held.splice(i, 1); stats.kept -= s.hi - s.lo; } });
        for (const q of g.list) part(s, q.off, q.len).then(q.ok, q.no);
      }
    }
  }

  return {
    stats,
    read(path, off, len) {
      const s = find(path, off, len);
      if (s) return part(s, off, len);
      return new Promise((ok, no) => { queue.push({ path, off, len, ok, no }); timer ||= setTimeout(send, wait); });
    },
    whole: async (path) => (await fetchOnce(path)).b,
  };
}

/** Bytes of each file a tile index points into. */
export function sizesOf(index, dir, into = new Map()) {
  for (const [off, len, f = index.file] of Object.values(index.at ?? {})) into.set(dir + f, Math.max(into.get(dir + f) ?? 0, off + len));
  return into;
}
