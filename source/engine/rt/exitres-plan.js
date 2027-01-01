


const RANK = { full: 0, close: 0, near: 1, mid: 2, far: 3, distant: 4 };
const EXTRA = new Set(['shadow', 'roof', 'detail']);
export const STRAY = 80;

const rankOf = (e) => (EXTRA.has(e.tier) ? -1 : RANK[e.tier] ?? 0);
const keysOf = (e) => [...new Set([...(e.objects ?? []), ...(e.iobjects ?? [])].map((r) => r[0]))];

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
    own: (t) => K.on && K.mine.has(t.id),
    mine: new Set(),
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
