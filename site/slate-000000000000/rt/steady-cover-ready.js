// Whether a cell can be drawn: all its pieces and models are on the GPU, its textures are uploaded and its
// pipelines are built.

export function coverReady(n) {
  const cells = new Array(n), models = new Map(), texUsers = new Map(), modelUsers = new Map();
  const dirty = new Set(), st = { failed: 0, refused: 0 };
  let unbuilt = null, sent = [], lost = [];
  const isReady = new Uint8Array(n), gen = new Uint32Array(n);
  const cell = (id) => (cells[id] ??= { whole: false, failed: false, tex: [], models: new Set(), lists: new Set(), why: 'missing', pieces: 0 });
  const use = (map, k, v) => { const s = map.get(k); if (s) s.add(v); else map.set(k, new Set([v])); };
  const built = (lists) => { if (unbuilt) for (const l of lists) if (unbuilt.has(l)) return false; return true; };
  let slots = new Map();
  const texIn = (list) => { for (const t of list) if (!slots.has(t)) return false; return true; };

  const modelWhy = (m) => {
    const o = models.get(m);
    if (!o) return 'models';
    if (o.failed) return 'failed';
    if (!o.levels) return 'models';
    if (!texIn(o.tex)) return 'textures';
    if (!built(o.lists)) return 'pipelines';
    return null;
  };
  const staticWhy = (c) => {
    if (c.failed) return 'failed';
    if (!c.whole) return c.pieces ? 'pieces' : 'missing';
    if (!texIn(c.tex)) return 'textures';
    if (!built(c.lists)) return 'pipelines';
    return null;
  };
  const whyOf = (c) => {
    const w = staticWhy(c);
    if (w) return w;
    for (const m of c.models) { const q = modelWhy(m); if (q) return q; }
    return null;
  };
  const touchModel = (m) => { for (const id of modelUsers.get(m) ?? []) dirty.add(id); };
  const touchTex = (t) => { for (const k of texUsers.get(t) ?? []) if (k >= 0) dirty.add(k); else touchModel(-1 - k); };

  const api = {
    /** Called with the id of a cell whose readiness may have changed. */
    changed: null,
    attach(s) { slots = s; },
    piece(id, lists, insts) {
      const c = cell(id);
      c.pieces++;
      for (const l of lists) c.lists.add(l);
      for (const m of insts) { c.models.add(m); use(modelUsers, m, id); }
      dirty.add(id);
    },
    ended(id, tex, g = 0) {
      const c = cell(id);
      gen[id] = g;
      c.whole = true; c.failed = c.refused ?? false; c.tex = tex ?? [];
      for (const t of c.tex) use(texUsers, t, id);
      dirty.add(id);
    },
    failed(id) { const c = cell(id); c.failed = true; st.failed++; dirty.add(id); },
    refused(id) { st.refused++; cell(id).refused = true; api.failed(id); },
    gone(id) {
      const c = cells[id];
      if (!c) return;
      for (const t of c.tex) texUsers.get(t)?.delete(id);
      for (const m of c.models) modelUsers.get(m)?.delete(id);
      cells[id] = undefined;
      if (isReady[id]) { isReady[id] = 0; lost.push(id, gen[id]); }
      dirty.add(id);
    },
    model(m, levels, tex, lists) {
      const o = models.get(m) ?? { levels: 0, tex: [], lists: new Set(), failed: false };
      o.levels = levels; o.tex = tex ?? o.tex; o.failed = false;
      for (const l of lists ?? []) o.lists.add(l);
      for (const t of o.tex) use(texUsers, t, -1 - m);
      models.set(m, o);
      touchModel(m);
    },
    modelFailed(m) { models.set(m, { levels: 0, tex: [], lists: new Set(), failed: true }); touchModel(m); },
    modelGone(m) {
      const o = models.get(m);
      if (!o) return;
      for (const t of o.tex) texUsers.get(t)?.delete(-1 - m);
      models.delete(m);
      touchModel(m);
    },
    tex: touchTex,
    unbuilt(set) {
      unbuilt = set;
      for (let id = 0; id < n; id++) if (cells[id]) dirty.add(id);
    },
    built,
    ready: (id) => isReady[id] === 1,
    why(id) { const c = cells[id]; return c ? whyOf(c) : 'missing'; },
    /** Whether the static part of a cell is ready. Its instances are ready one by one. */
    statics(id) { const c = cells[id]; return !!c && !staticWhy(c); },
    /** Whether the pieces of a cell are all in. */
    whole(id) { const c = cells[id]; return !!c && c.whole && !c.failed; },
    /** Whether an instance of model `m` in cell `id` is ready. */
    inst(id, m) { const c = cells[id]; return !!c && c.whole && !c.failed && !modelWhy(m); },
    modelReady: (m) => !modelWhy(m),
    poll() {
      if (!dirty.size) return null;
      const ids = [...dirty];
      dirty.clear();
      for (const id of ids) {
        const c = cells[id], w = c ? whyOf(c) : 'missing', r = w ? 0 : 1;
        if (c) c.why = w;
        if (r !== isReady[id]) { isReady[id] = r; (r ? sent : lost).push(id, gen[id]); }
        api.changed?.(id);
      }
      return ids;
    },
    /** What became ready and what stopped being ready since the last call. */
    take() {
      if (!sent.length && !lost.length) return null;
      const o = { ready: [], gone: [], ids: [], was: [] };
      for (let i = 0; i < sent.length; i += 2) if (isReady[sent[i]] && gen[sent[i]] === sent[i + 1]) { o.ready.push(sent[i], sent[i + 1]); o.ids.push(sent[i]); }
      for (let i = 0; i < lost.length; i += 2) { o.gone.push(lost[i], lost[i + 1]); if (!isReady[lost[i]]) o.was.push(lost[i]); }
      sent = []; lost = [];
      return o;
    },
    stats: () => ({ ...st }),
  };
  return api;
}
