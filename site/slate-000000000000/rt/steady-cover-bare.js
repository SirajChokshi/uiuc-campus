// A model with no level resident borrows the nearest resident level of the same object, such as the coarser copy of
// a bench or a plant. Only cluster records are copied. The copy sits in the model's own slot and leaves in the frame
// the real model arrives.
import { ownerStem, stemOf } from './steady-cover-index.js';

/** Models followed, by loader id. */
export function index(layers) {
  const models = new Map(), stems = new Map();
  let id = 0;
  (layers ?? []).forEach((L, j) => {
    const empty = !(L.cells ?? []).some((c) => c.len > 0);
    for (const m of L.models ?? []) {
      const k = id++, levels = empty ? [] : (m.levels ?? []).filter((l) => l.len > 0);
      if (!levels.length || ownerStem(m) || !(m.r > 0)) continue;
      const e = { id: k, a: Math.min(...levels.map((l) => l.near ?? 0)), c: m.c ?? [0, 0, 0], r: m.r, key: `${j}|${stemOf(m)}` };
      models.set(k, e);
      (stems.get(e.key) ?? stems.set(e.key, []).get(e.key)).push(e);
    }
  });
  return { models, stems };
}

/** Whether o can stand in for e. */
export const alike = (e, o) => e !== o && Math.abs(e.r - o.r) <= e.r * 0.35 && Math.hypot(e.c[0] - o.c[0], e.c[1] - o.c[1], e.c[2] - o.c[2]) <= e.r * 0.35;

/** G: { lend(h), free(h), moved(id) } */
export function steadyBare(app, G) {
  const X = index(app.layers);
  const st = { lent: 0, made: 0, peak: 0 };
  const users = new Map(), pieces = new Map(), stand = new Map(), dirty = new Set();
  const mark = (id) => {
    const e = X.models.get(id);
    if (!e) return;
    for (const o of X.stems.get(e.key)) if (users.has(o.id)) dirty.add(o.id);
  };
  const clear = (id) => {
    const s = stand.get(id);
    if (!s) return;
    G.free(s.h);
    stand.delete(id);
    st.lent--;
    G.moved(id);
  };
  const api = {
    stats: () => ({ ...st }),
    model(id) { clear(id); mark(id); },
    /** Before model level h of `id` is freed. */
    gone(id, h) {
      const e = X.models.get(id);
      if (!e) return;
      for (const o of X.stems.get(e.key)) if (stand.get(o.id)?.from === h) clear(o.id);
      mark(id);
    },
    add(h, u) {
      const mine = new Set();
      for (let t = 12; t < u.length; t += 16) if (X.models.has(u[t])) mine.add(u[t]);
      if (!mine.size) return;
      pieces.set(h, mine);
      for (const id of mine) {
        const n = users.get(id) ?? 0;
        users.set(id, n + 1);
        if (!n) dirty.add(id);
      }
    },
    drop(h) {
      const mine = pieces.get(h);
      if (!mine) return;
      pieces.delete(h);
      for (const id of mine) {
        const n = users.get(id) - 1;
        if (n > 0) { users.set(id, n); continue; }
        users.delete(id);
        clear(id);
      }
    },
    /** models: the renderer's table. True when a stand-in changed. */
    flush(models) {
      let moved = false;
      for (const id of dirty) {
        const e = X.models.get(id);
        if (!users.has(id) || models.get(id)?.levels.some((l) => l.nC > 0)) { if (stand.has(id)) { clear(id); moved = true; } continue; }
        let from = null, best = Infinity;
        for (const o of X.stems.get(e.key)) {
          if (!alike(e, o)) continue;
          for (const l of models.get(o.id)?.levels ?? []) {
            const d = Math.abs((l.baked ?? l.near) - e.a);
            if (l.nC > 0 && l.cov && d < best) { best = d; from = l; }
          }
        }
        if ((stand.get(id)?.from ?? -1) === (from?.id ?? -1)) continue;
        clear(id);
        moved = true;
        const h = from && G.lend(from);
        if (!h) continue;
        stand.set(id, { h, from: from.id });
        st.lent++; st.made++;
        G.moved(id);
      }
      dirty.clear();
      st.peak = Math.max(st.peak, stand.size);
      return moved;
    },
    has: (id) => stand.has(id),
    level: (id) => (stand.has(id) ? [stand.get(id).h] : undefined),
    /** Stand-ins as [model, level]. */
    stands: () => [...stand].map(([id, s]) => [id, s.h]),
  };
  return api;
}
