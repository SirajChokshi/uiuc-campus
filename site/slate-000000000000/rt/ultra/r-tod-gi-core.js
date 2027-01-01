// The side of r-tod-gi that holds texels and keys and relights one block per message. Runs in r-tod-gi-work.js,
// or on the page where workers are missing.

import { Pass, openSplit, inflate, undelta } from './r-tod-gi-mix.js';

/** Returns handle(message) -> Promise<[reply, transfer] | null>. Messages take effect in the order given. */
export function core() {
  let pass = null, T = null, chain = Promise.resolve();
  const srcs = new Map();

  async function take(m) {
    switch (m.op) {
      case 'open': {
        const { J, T: t } = await openSplit(m.P, async (f) => m.files[f]);
        T = t; pass = new Pass(J, m.M, T);
        return [{ J }, []];
      }
      case 'init': pass = new Pass(m.J, m.M, null); return [{}, []];
      case 'keys': {
        const got = await Promise.all(m.list.map(async ([k, id, raw]) => [k, id, undelta(await inflate(raw))]));
        for (const [k, id, b] of got) T.tiles[k].set(id, b);
        return [{}, []];
      }
      case 'unkey':
        for (const [k, id] of m.list) T.tiles[k].delete(id);
        for (const B of pass.blocks.values()) if (B.patch && !B.tier) B.patch.keys = [];
        return null;
      case 'src': srcs.set(m.name, m.data); return null;
      case 'add':
        for (const b of m.list) { pass.drop(b.id); pass.add(b.shared ? { ...b, src: srcs.get(b.shared) } : b); }
        return null;
      case 'drop': pass.drop(m.id); return null;
      case 'lamp': if (pass.blocks.has(m.id)) pass.lamp(m.id, m.data); return null;
      case 'run': {
        const t0 = performance.now();
        if (!pass.blocks.has(m.id)) return [{ b: null }, []];
        const b = pass.whole(m.P, m.id);
        // Keys gathered for this block are in the tile store already.
        const A = pass.blocks.get(m.id).patch;
        if (A) A.keys = [];
        return [{ b, ms: performance.now() - t0 }, [b.buffer]];
      }
      case 'bytes': {
        let keys = 0, src = 0, lamps = 0, tiles = 0;
        if (T) { for (const v of T.v) keys += v?.length ?? 0; keys += T.c.length; for (const t of T.tiles) for (const b of t.values()) { keys += b.length; tiles++; } }
        const seen = new Set(srcs.values());
        for (const B of pass.blocks.values()) seen.add(B.src);
        for (const s of seen) src += s.length;
        for (const l of pass.X.lamps.values()) lamps += l.q.length;
        return [{ keys, src, lamps, tiles }, []];
      }
      default: return null;
    }
  }
  return (m) => {
    const r = chain.then(() => take(m));
    chain = r.catch(() => null);
    return r;
  };
}
