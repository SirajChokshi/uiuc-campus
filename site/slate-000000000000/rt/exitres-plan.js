// Holds the finest level of an occupied building's exterior while the player is near one of its exits, so that
// what shows of it from inside is what shows after stepping out. Used by the roaming governor (roam-plan.js).
//
// hold: { keys: ['b:<building>', 'h:<hero>', ...], at: [x, y, z] }   `at` is the eye just outside the exit.
// Held cells load first and are never given up for room. Their textures are judged from `at` as well.

/** Levels of detail by tier, finest first. */
const RANK = { full: 0, close: 0, near: 1, mid: 2, far: 3, distant: 4 };
/** Tiers that only add to another. */
const EXTRA = new Set(['shadow', 'roof', 'detail']);
/** Metres from the exit beyond which a hold lapses, should the host never release it. */
export const STRAY = 80;

const rankOf = (e) => (EXTRA.has(e.tier) ? -1 : RANK[e.tier] ?? 0);
const keysOf = (e) => [...new Set([...(e.objects ?? []), ...(e.iobjects ?? [])].map((r) => r[0]))];

/**
 * Returns find(keys), a Map of the cells holding the finest level of each key per layer to whether that cell holds
 * nothing of anyone else's. `cells` is in the order of the layers' entries.
 */
export function finder(layers, cells) {
  let index = null;
  const build = () => {
    index = new Map();
    let i = 0;
    layers.forEach((L, l) => {
      for (const e of L.cells ?? []) {
        if (!(e.len > 0)) continue;
        const c = cells[i++], r = rankOf(e);
        if (r < 0 || !c || !(e.objects || e.iobjects)) continue;
        const keys = keysOf(e);
        for (const k of keys) {
          if (!/^[bho]:/.test(k)) continue;
          let m = index.get(k);
          if (!m) index.set(k, (m = new Map()));
          const g = m.get(l), one = { c, keys };
          if (!g || r < g.r) m.set(l, { r, list: [one] });
          else if (r === g.r) g.list.push(one);
        }
      }
    });
  };
  return (keys) => {
    if (!index) build();
    const out = new Map(), mine = new Set(keys);
    for (const k of keys) for (const g of index.get(k)?.values() ?? []) for (const o of g.list) out.set(o.c, o.keys.every((q) => mine.has(q) || !/^[bh]:/.test(q)));
    return out;
  };
}

/** `find(keys)` gives the cells to hold. */
export function keeper(find, models) {
  const K = {
    on: false, at: null, cells: new Map(), tex: new Set(),
    stats: { holds: 0, cells: 0, tex: 0, live: 0 },
    set(h) {
      K.cells = h?.keys?.length && h.at ? find(h.keys) : new Map();
      K.on = K.cells.size > 0; K.at = K.on ? h.at : null; K.tex = new Set(); K.mine = new Set();
      if (K.on) { K.stats.holds++; K.gather(); }
      K.stats.cells = K.cells.size; K.stats.tex = K.tex.size; K.stats.live = 0;
    },
    has: (c) => K.on && K.cells.has(c),
    /** Whether a texture belongs to cells of the held building alone, which keep their detail longest. */
    own: (t) => K.on && K.mine.has(t.id),
    mine: new Set(),
    /** Collects the textures of held cells, which models name only once decoded. */
    gather() {
      let live = 0;
      for (const [c, own] of K.cells) {
        if (c.state === 2) live++;
        const take = (i) => { K.tex.add(i); if (own) K.mine.add(i); };
        for (const i of c.list ?? []) take(i);
        for (const i of c.tex ?? []) take(i);
        for (const m of c.models ?? []) for (const i of models[m]?.tex ?? []) take(i);
      }
      K.stats.tex = K.tex.size; K.stats.live = live;
    },
  };
  return K;
}
