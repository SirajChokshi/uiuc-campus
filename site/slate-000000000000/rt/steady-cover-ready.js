// Whether a cell can be drawn: all its pieces and models are on the GPU, its textures are uploaded and its
// pipelines are built. Lamps and street props keep the level they show until a coarser level of that same prop is ready.

import { stemOf } from './steady-cover-index.js';

/** Metres a prop may stand outside the cell that holds its coarser level. */
const SPILL = 24;
const isProp = (c) => !!c && !c.shade && !c.layer.owns && (c.layer.kind === 'props' || (c.layer.name === 'u-detail' && c.tier === 'clutter'));
const q20 = (v) => Math.round(v * 20);
const spotOf = (x, z) => (q20(x) + 100000) * 200000 + q20(z) + 100000;

export function coverReady(n) {
  const cells = new Array(n), models = new Map(), texUsers = new Map(), modelUsers = new Map();
  const dirty = new Set(), st = { failed: 0, refused: 0, kept: 0, reached: 0, spared: 0 };
  let unbuilt = null, sent = [], lost = [], props = null;
  const isReady = new Uint8Array(n), gen = new Uint32Array(n);
  let full = [];
  const counted = new Uint8Array(n);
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
  /** A prop model that has drawn keeps drawing while it is resident. */
  const modelDrawn = (m) => {
    const o = models.get(m);
    if (!modelWhy(m)) { if (o && !o.shown && props?.model(m)) o.shown = true; return true; }
    return !!o?.shown;
  };
  const staticsDrawn = (id, c) => {
    if (!staticWhy(c)) { if (!c.shown && props?.cell(id)) c.shown = true; return true; }
    return !!c.shown && c.whole && !c.failed;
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
      c.whole = true; c.failed = c.refused ?? false; c.open = false; c.tex = tex ?? [];
      if (c.refused) full.push(id, g); else counted[id] = 0;
      for (const t of c.tex) use(texUsers, t, id);
      if (!c.failed) props?.ended(id);
      dirty.add(id);
    },
    /** A piece of cell `id` is about to arrive. After a load that failed, it begins a new one. */
    began(id) {
      const c = cells[id];
      if (!c?.failed || c.open) return;
      api.gone(id);
    },
    failed(id) { const c = cell(id); c.failed = true; if (!(counted[id] & 1)) { counted[id] |= 1; st.failed++; } dirty.add(id); },
    refused(id) { const c = cell(id); c.refused = c.open = true; if (!(counted[id] & 2)) { counted[id] |= 2; st.refused++; } api.failed(id); },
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
    modelFailed(m) {
      const o = models.get(m);
      if (o?.shown && o.levels) { st.kept++; touchModel(m); return; }
      models.set(m, { levels: 0, tex: [], lists: new Set(), failed: true });
      touchModel(m);
    },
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
    statics(id) { const c = cells[id]; return !!c && staticsDrawn(id, c); },
    /** Whether the pieces of a cell are all in. */
    whole(id) { const c = cells[id]; return !!c && c.whole && !c.failed; },
    /** Whether an instance of model `m` in cell `id` is ready. */
    inst(id, m) { const c = cells[id]; return !!c && c.whole && !c.failed && modelDrawn(m); },
    modelReady: modelDrawn,
    poll() {
      if (!dirty.size) return null;
      const ids = [...dirty];
      dirty.clear();
      for (const id of ids) {
        const c = cells[id], w = c ? whyOf(c) : 'missing', r = w ? 0 : 1;
        if (c) c.why = w;
        if (r !== isReady[id]) { isReady[id] = r; (r ? sent : lost).push(id, gen[id]); }
        api.changed?.(id);
        if (props) props.moved(id);
      }
      return ids;
    },
    /** What became ready and what stopped being ready since the last call. */
    take() {
      if (!sent.length && !lost.length && !full.length) return null;
      const o = { ready: [], gone: [], ids: [], was: [] };
      if (full.length) { o.refused = full; full = []; }
      for (let i = 0; i < sent.length; i += 2) if (isReady[sent[i]] && gen[sent[i]] === sent[i + 1]) { o.ready.push(sent[i], sent[i + 1]); o.ids.push(sent[i]); }
      for (let i = 0; i < lost.length; i += 2) { o.gone.push(lost[i], lost[i + 1]); if (!isReady[lost[i]]) o.was.push(lost[i]); }
      sent = []; lost = [];
      return o;
    },
    stats: () => ({ ...st }),
    /** Joins the cover of `app`. */
    join(app, I) {
      props = propReach(app, I, {
        st,
        whole: (id) => !!cells[id]?.whole,
        changed: (id) => api.changed?.(id, true),
        learnt: (id) => api.learnt?.(id),
      });
    },
    /** The coarser reach of prop `u` over `best`, or -1 where the shared rule applies. */
    top: (u, best) => (props ? props.top(u, best) : -1),
    /** What statics() and modelReady() would answer, without keeping a prop for it. */
    seen: {
      statics(id) { const c = cells[id]; return !!c && (!staticWhy(c) || (!!c.shown && c.whole && !c.failed)); },
      modelReady(m) { const o = models.get(m); return !modelWhy(m) || !!o?.shown; },
      prop: (id) => !!props?.cell(id),
      downs: (id) => props?.downs(id) ?? [],
      told: (id) => !!props?.told(id),
    },
    /** The baked bands of a piece of cell `id`. */
    note: (id, rec, inst) => props?.note(id, rec, inst),
  };
  return api;
}

/** How far a prop reaches over coarser levels that are not ready. Every coarser cell above counts that can hold it. */
function propReach(app, I, R) {
  const stem = [], mnear = [], mfar = [], stemFar = new Map(), propModel = [];
  for (const L of I.layers) for (const m of L.L.models ?? []) {
    const ls = (m.levels ?? []).filter((l) => l.len > 0), k = `${L.j}|${stemOf(m)}`;
    let near = Infinity, far = 0;
    for (const l of ls) { near = Math.min(near, l.near ?? 0); far = Math.max(far, l.far > 0 ? l.far : 1e30); }
    stem.push(k); mnear.push(near); mfar.push(far); propModel.push(L.kind === 'props' || L.name === 'u-detail');
    stemFar.set(k, Math.max(stemFar.get(k) ?? 0, far));
  }
  const above = new Map(), below = new Map(), known = new Map();
  const holds = (q, x, z) => Math.abs(q.x - x) <= q.h + SPILL && Math.abs(q.z - z) <= q.h + SPILL;
  const around = (c) => c.layer.grid.over({ x: c.x, z: c.z, h: c.h + SPILL + 1 });
  const linked = (id, next) => {
    const seen = new Set(), todo = [...next(id)];
    while (todo.length) {
      const k = todo.pop();
      if (k === id || seen.has(k)) continue;
      seen.add(k);
      for (const j of next(k)) todo.push(j);
    }
    return seen;
  };

  // Every coarser cell that may hold a prop of `id`, linked or not.
  const ups = (id) => {
    let l = above.get(id);
    if (l) return l;
    const c = I.cells[id], seen = linked(id, I.coarse);
    for (const q of around(c)) if (q.chain === c.chain && q.rank > c.rank) seen.add(q.id);
    above.set(id, (l = [...seen].filter((k) => isProp(I.cells[k]))));
    return l;
  };
  const downs = (id) => {
    let l = below.get(id);
    if (l) return l;
    const c = I.cells[id], seen = linked(id, I.fine);
    for (const q of around(c)) if (q.chain === c.chain && q.rank < c.rank) seen.add(q.id);
    below.set(id, (l = [...seen]));
    return l;
  };
  const instKey = (s, x, z) => `${s}|${spotOf(x, z)}`;

  const note = (id, rec, inst) => {
    if (!isProp(I.cells[id])) return;
    let k = known.get(id);
    if (!k) known.set(id, (k = { insts: new Map(), anchors: new Map(), whole: false, told: false }));
    const f = new Float32Array(rec.buffer, rec.byteOffset, rec.length);
    for (let i = 8; i < f.length; i += 16) {
      const a = `${f[i + 2]}|${f[i + 3]}`;
      if (!(k.anchors.get(a) >= f[i + 1])) k.anchors.set(a, f[i + 1]);
    }
    if (!inst) return;
    const g = new Float32Array(inst.buffer, inst.byteOffset, inst.length);
    for (let i = 0; i < inst.length; i += 16) {
      const m = inst[i + 12], s = stem[m];
      if (!s || !(mfar[m] > 0)) continue;
      const b = Math.min(mfar[m], g[i + 15]), a = instKey(s, g[i + 3], g[i + 11]), y = g[i + 7];
      if (!(b > Math.max(g[i + 14], mnear[m]))) continue;
      let l = k.insts.get(a);
      if (!l) k.insts.set(a, (l = []));
      const o = l.find((q) => q.m === m && q.y === y);
      if (o) o.far = Math.max(o.far, b); else l.push({ m, y, far: b });
    }
  };
  const instFar = (k, u, s) => {
    const l = known.get(k).insts.get(instKey(s, u.x, u.z));
    let far = 0;
    if (l) for (const o of l) if (Math.abs(o.y - u.y) < 0.05) far = Math.max(far, o.far);
    return far;
  };

  /** The farthest this prop is baked to draw. */
  const instTop = (u, best) => {
    const s = stem[best.model], top = stemFar.get(s) ?? 0;
    if (top <= best.far + 0.5) return 0;
    let reach = 0;
    for (const k of ups(best.cell)) {
      if (known.get(k)?.whole) reach = Math.max(reach, instFar(k, u, s));
      else if (I.cells[k].e.insts !== 0 && holds(I.cells[k], u.x, u.z)) return top;
    }
    return reach > best.far + 0.5 ? Math.min(reach, top) : 0;
  };
  const baked = (k) => Math.min(Math.max(I.cells[k].e.reach ?? 400, I.cells[k].reach), 1e8);
  const staticTop = (u, best) => {
    const a = `${u.x}|${u.z}`;
    let reach = 0;
    for (const k of ups(best.cell)) {
      const q = I.cells[k], o = known.get(k);
      if (o?.whole) { reach = Math.max(reach, o.anchors.get(a) ?? 0); continue; }
      if (q.e.clusters === 0 || !holds(q, u.x, u.z)) continue;
      reach = Math.max(reach, baked(k));
      for (const j of ups(k)) reach = Math.max(reach, baked(j));
    }
    return reach > best.far + 0.5 ? reach : 0;
  };

  return {
    cell: (id) => isProp(I.cells[id]),
    model: (m) => propModel[m] === true,
    note, downs,
    told: (id) => !!known.get(id)?.told,
    ended(id) { const k = known.get(id); if (k) k.whole = true; },
    // Once a cell is known, what it adds to the reach of finer props no longer changes.
    moved(id) {
      const o = known.get(id);
      if (!o?.whole || o.told) return;
      o.told = true;
      R.learnt?.(id);
      const near = new Set(I.fine(id));
      for (const k of downs(id)) if (!near.has(k) && R.whole(k)) R.changed(k);
    },
    top(u, best) {
      if (!isProp(I.cells[best.cell]) || u.sid < 0 || (u.kind !== 'inst' && u.kind !== 'static') || (best.model >= 0 && !stem[best.model])) return -1;
      const r = best.model >= 0 ? instTop(u, best) : staticTop(u, best);
      if (r > 0) { R.st.reached++; app.keep?.shown?.(best.cell); } else R.st.spared++;
      return r;
    },
  };
}
