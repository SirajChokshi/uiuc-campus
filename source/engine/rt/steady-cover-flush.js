












const WHOLE = 1, STATIC = 2, READY = 4;
const ASKS = ['ready', 'statics', 'whole', 'inst', 'modelReady', 'built', 'top'];

export function coverChanges(I, R, ofCell, fading, touch, dirty, models = Infinity, reachOf = null, G = {}, finer = (id) => I.fine(id)) {
  const n = I.cells.length, seen = new Array(n), stale = new Set(), loose = new Map();
  let polling = false, below = null, keeper = false, spare = null, moved = false;
  const order = [], ahead = [];
  let ordered = false, passed = false;
  const reaches = Float64Array.from(I.cells, (c) => c.reach);
  const entry = (id) => (seen[id] ??= { state: -1, models: [], ready: [], now: new Set() });
  const mark = (u) => { u.unseen = true; stale.add(u); };

  const reorder = () => {
    const out = new Set(ahead);
    for (let i = 0; i < order.length && out.size < dirty.size; i += 2) {
      const fine = order[i + 1];
      for (const u of order[i]) if (dirty.has(u) && (!fine || !u.want || u.levels.length)) out.add(u);
    }
    for (const u of dirty) out.add(u);
    dirty.clear();
    for (const u of out) dirty.add(u);
  };

  const tied = (l) => !l.stand && l.cell >= 0 && !!seen[l.cell]?.now.has(l.model);
  const untied = (u, m) => {
    for (const l of u.levels) if (l.model === m && !tied(l)) return true;
    return false;
  };
  const watch = (u) => {
    const ls = u.levels;
    for (let i = 0; i < ls.length; i++) {
      const l = ls[i], m = l.model;
      if (m < 0 || m >= models || tied(l)) continue;
      let w = loose.get(m);
      if (!w) loose.set(m, (w = { ready: modelReady(m), users: new Set() }));
      w.users.add(u);
    }
  };
  const lookLoose = () => {
    for (const [m, w] of loose) {
      const r = modelReady(m);
      if (r === w.ready) continue;
      w.ready = r;
      for (const u of w.users) if (u.gone || !untied(u, m)) w.users.delete(u); else mark(u);
      if (!w.users.size) loose.delete(m);
    }
  };

  const { poll, piece, unbuilt, gone, note } = R;
  const asked = ASKS.map((k) => R[k]), lent = G.lent;
  const statics = (id) => (masked ? R.statics(id) : R.seen.statics(id));
  const modelReady = (m) => (masked ? R.modelReady(m) : R.seen.modelReady(m));
  let masked = false;
  const isMasked = () => {
    if (G.lent !== lent) return true;
    for (let i = 0; i < ASKS.length; i++) if (R[ASKS[i]] !== asked[i]) return true;
    return false;
  };
  R.poll = function (...a) {
    if (polling) return poll.apply(this, a);
    const was = masked;
    masked = isMasked();
    if (was && !masked) for (let id = 0; id < n; id++) for (const u of ofCell[id] ?? []) mark(u);
    if (loose.size) lookLoose();
    if (moved) lookReach();
    polling = true; spare = null;
    ordered = !!dirty;
    passed = false;
    if (ordered) for (const u of dirty) ahead.push(u);
    try {
      const r = poll.apply(this, a);
      if (keeper && spare && !dirty.size) touch(spare);
      else if (ordered && passed && dirty.size > 1) reorder();
      return r;
    } finally { polling = ordered = false; spare = null; order.length = ahead.length = 0; }
  };
  R.piece = function (id, lists, insts, ...a) {
    const s = entry(id);
    for (const m of insts) { if (!s.models.includes(m)) { s.models.push(m); s.ready.push(0); } s.now.add(m); }
    s.state = -1;
    return piece.call(this, id, lists, insts, ...a);
  };
  R.gone = function (id, ...a) {
    if (seen[id]) seen[id].now.clear();
    return gone.call(this, id, ...a);
  };
  R.unbuilt = function (...a) {
    for (let i = 0; i < n; i++) if (seen[i]) seen[i].state = -1;
    return unbuilt.apply(this, a);
  };

  const learnt = (id) => {
    if (!R.seen.prop(id)) return;
    for (const k of R.seen.downs(id)) for (const u of ofCell[k] ?? []) mark(u);
  };
  R.learnt = learnt;
  R.note = function (id, ...a) {
    const r = note.call(this, id, ...a);
    if (R.seen.told(id)) learnt(id);
    return r;
  };

  const guarded = (u) => {
    if (u.kind === 'owner' || u.owner?.kind === 'owner') return true;
    const ls = u.levels;
    for (let i = 0; i < ls.length; i++) if (ls[i].stand) return true;
    return false;
  };
  const pass = (set, fine) => {
    passed = true;
    if (!keeper || spare || dirty.size) return;
    for (const u of set) if (!fine || !u.want || u.levels.length) { spare = u; return; }
  };

  const kept = (set, fine) => {
    if (!set.size) return;
    pass(set, fine);
    if (keeper) {
      for (const u of set) if ((u.fade || u.unseen || guarded(u)) && (!fine || !u.want || u.levels.length)) touch(u);
      return;
    }
    if (fading.size) {
      if (fading.size > set.size) { for (const u of set) if (u.fade) touch(u); } else for (const u of fading) if (set.has(u)) touch(u);
    }
    if (!stale.size) return;
    const one = (u) => { if (!fine || !u.want || u.levels.length) touch(u); };
    if (stale.size > set.size) { for (const u of set) if (u.unseen) one(u); } else for (const u of stale) {
      if (u.gone) stale.delete(u);
      else if (set.has(u)) one(u);
    }
  };

  const under = (id) => {
    if (!below) {
      below = new Map();
      for (let k = 0; k < n; k++) {
        if (!I.fine(k).length) continue;
        for (const r of I.root(k)) { const l = below.get(r); if (l) l.push(k); else below.set(r, [k]); }
      }
    }
    return below.get(id) ?? [];
  };

  const lookReach = () => {
    moved = false;
    for (let id = 0; id < n; id++) {
      const r = I.cells[id].reach;
      if (r === reaches[id]) continue;
      reaches[id] = r;
      for (const u of ofCell[id] ?? []) if (u.want) mark(u);
      learnt(id);
      for (const k of under(id)) for (const f of I.fine(k)) for (const u of ofCell[f] ?? []) if (!u.want) mark(u);
    }
  };
  if (reachOf) {
    const clear = reachOf.clear;
    reachOf.clear = function (...a) { moved = true; return clear.apply(this, a); };
  }

  return {
    changed(id, learntAbove = false) {
      const s = entry(id), was = s.state;
      const now = (R.whole(id) ? WHOLE : 0) | (statics(id) ? STATIC : 0) | (R.ready(id) ? READY : 0);
      const all = learntAbove === true || !polling || masked || was < 0 || !!I.cells[id]?.layer.named, diff = was ^ now;
      s.state = masked && polling ? -1 : now;
      let moved = null;
      const ms = s.models;
      for (let i = 0; i < ms.length; i++) {
        const r = modelReady(ms[i]) ? 1 : 0;
        if (r === s.ready[i]) continue;
        s.ready[i] = r;
        if (!all) (moved ??= new Set()).add(ms[i]);
      }
      const own = ofCell[id];
      if (own) {
        if (ordered) order.push(own, false);
        if (all || diff & WHOLE) for (const u of own) touch(u);
        else if (!moved && !(diff & STATIC)) kept(own, false);
        else {
          pass(own, false);
          const fixed = (diff & STATIC) !== 0;
          for (const u of own) {
            if (u.fade || u.unseen || u.lost || (keeper && guarded(u))) { touch(u); continue; }
            if (u.want) { if (fixed) touch(u); continue; }
            const ls = u.levels;
            for (let i = 0; i < ls.length; i++) {
              const l = ls[i];
              if (l.cell === id && (l.model < 0 ? fixed : moved?.has(l.model))) { touch(u); break; }
            }
          }
        }
      }
      const up = finer(id);
      for (let j = 0; j < up.length; j++) {
        const set = ofCell[up[j]];
        if (!set) continue;
        if (ordered) order.push(set, true);
        if (all || diff & READY) { for (const u of set) if (!u.want || u.levels.length) touch(u); } else kept(set, true);
      }
    },
    keeps() { keeper = true; },
    failed: mark,
    wrap: (settle) => function (u, ...a) {
      if (u.unseen) { u.unseen = false; stale.delete(u); }
      if (u.kind === 'inst') watch(u);
      const r = settle.call(this, u, ...a);
      if (!keeper && u.kept !== undefined) keeper = true;
      return r;
    },
  };
}
