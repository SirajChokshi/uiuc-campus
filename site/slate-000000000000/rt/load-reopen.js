// Opens a decoder again when it failed to open. Runs in the decode worker.
//
// The pieces that need the decoder wait while it is tried again, with a wait that grows. After the last try they
// fail. A later piece may try once more after a longer wait, a bounded number of times.

/** Milliseconds before the first retry and the longest wait. */
export const FIRST = 500, LONGEST = 8000;
/** Retries while pieces wait, and opens of one decoder in all. */
export const TRIES = 4, MOST = 10;

/** Browsers remember a failed import of an address, so each try asks at another. */
const again = (spec, n) => (n ? { ...spec, urls: spec.urls.map((u) => `${u}?layer=${encodeURIComponent(spec.layer)}&again=${n}&`) } : spec);

/** `open` is openCodec of load-codec.js. */
export function reopeners(open, clock = () => performance.now()) {
  const all = new Map(), stats = { failed: 0, retried: 0, recovered: 0, gaveUp: 0 };
  function attempt(c) {
    const tries = c.opens ? 0 : TRIES;
    c.p = (async () => {
      for (let i = 0; ; i++) {
        if (c.opens) stats.retried++;
        try {
          const d = await open(again(c.spec, c.opens++));
          if (c.opens > 1) stats.recovered++;
          c.err = null;
          return d;
        } catch (e) {
          c.err = e ?? new Error('decoder did not open'); stats.failed++;
          if (i >= tries || c.opens >= MOST) break;
          await new Promise((ok) => setTimeout(ok, Math.min(LONGEST, FIRST * 2 ** i)));
        }
      }
      c.p = null;
      c.next = clock() + LONGEST * (c.opens - TRIES);
      if (c.opens >= MOST) stats.gaveUp++;
      throw c.err;
    })();
    return c.p;
  }
  return {
    stats,
    add(id, spec) { all.set(id, { spec, p: null, opens: 0, next: 0, err: null }); },
    async decode(id, bytes, meta) {
      const c = all.get(id);
      if (!c) throw new Error('unknown codec');
      if (!c.p) {
        if (c.err && (c.opens >= MOST || clock() < c.next)) throw c.err;
        attempt(c);
      }
      return (await c.p)(bytes, meta);
    },
  };
}
