import { coverDone } from './steady-cover-split-plan.js';
// Joins the opening load (boot-plan.js) to the coordinator by wrapping its functions, so that load-plan.js
// needs a single call. Works with the plain planner and with the roaming governor.

const IDLE = 0, LOADING = 1, LIVE = 2;

/**
 * F: the coordinator's functions. H: what bootPlan needs, plus `up()`, `active` and `matTex()`.
 * Returns the wrapped functions, `begin(layers)` and `message(m)`.
 */
export function hookPlan(bootPlan, cfg, F, H) {
  let B = null;
  const W = { ...F };
  const host = { ...H };
  Object.defineProperty(host, 'land', { get: () => H.land });
  // Calls the opening load makes itself go to the originals where a wrapper would turn them back.
  host.startTex = (t, again) => F.startTex(t, again);
  host.read = (src, owner, done) => W.read(src, owner, done);
  host.plainRead = F.read;
  host.loadPiece = (src, owner, done) => W.loadPiece(src, H.land?.urgent ? { prio: Math.min(owner.prio, -25) } : owner, done);
  host.acquire = (r, p, d) => F.acquire(r, H.land?.urgent ? Math.min(p, -25) : p, d);
  host.release = (r) => W.release(r);
  host.plan = () => W.plan();
  host.stop = (c) => W.stopCell(c);
  host.emit = (c, ...b) => F.emit(c, ...b);
  host.resettle = (t) => { if (t.mp && t.state === LIVE) H.up().settle(t); };
  W.read = (src, owner, done) => (B && src.len !== 0 && !src.retrying && B.take(src, owner, done)) || F.read(src, owner, done);
  W.release = (r) => {
    B?.borrow?.(r);
    if (B && r.refs <= 1 && r.state !== LOADING) B.gone(r);
    return F.release(r);
  };
  W.startTex = (t, again) => {
    if (B && !again && H.land?.copy(t, () => F.startTex(t))) return;
    if (B && (again ? B.reloading(t, again) : B.startTex(t))) return;
    return F.startTex(t, again);
  };
  W.startModel = (m) => { if (!B?.startModel(m)) F.startModel(m); };
  W.stopCell = (c) => { B?.stopped(c); F.stopCell(c); };
  W.startCell = (c) => {
    if (!B) return F.startCell(c);
    const list = c.list;
    c.list = B.cellTex(c);
    try { F.startCell(c); } finally { c.list = list; }
  };
  W.loadPiece = (src, owner, done, split, known) => {
    if (!B || src.modelBase === undefined || src.state !== LOADING || src.piece) return F.loadPiece(src, owner, done, split, known);
    const c = src, gen = c.gen;
    return F.loadPiece(src, owner, (r, e) => {
      if (gen !== c.gen || !B.active) return done(r, e);
      if (!r) { B.stopped(c); return done(r, e); }
      const all = [...r.models].filter((m) => m < c.nModel).map((m) => c.modelBase + m);
      c.models = all; coverDone(c, r);
      const some = B.cellModels(c, r.parts);
      c.models = [];
      // Models of other layers' ranges are offsets from this cell's base all the same.
      done({ ...r, models: some === all ? r.models : some.map((g) => g - c.modelBase) }, e);
    }, split, known);
  };
  W.emit = (cmd, ...bufs) => {
    F.emit(cmd, ...bufs);
    if (B && cmd.op === 'cell' && !cmd.more) { const c = H.cells[cmd.id]; queueMicrotask(() => { if (c.state === LIVE) B.landed(c); }); }
  };
  W.flush = () => {
    // The planner looks again only when a cell or a model of its own lands. A model of the opening load that lands
    // last would keep the textures waiting for the gate's timeout.
    if (B) F.checkGate?.();
    if (!B) return F.flush();
    if (H.land?.on && H.land.booting()) {
      H.S.opening = B.stats();
      const was = [...H.active].filter((c) => c.state === LOADING), up = H.gov.pending, owed = H.gov.homehop?.owed;
      const n = H.land.pending();
      if (!n) H.land.settleAll();
      for (const c of was) H.active.delete(c);
      H.gov.pending = () => n;
      if (owed) H.gov.homehop.owed = () => 0;
      try { return F.flush(); } finally {
        H.gov.pending = up;
        if (owed) H.gov.homehop.owed = owed;
        for (const c of was) H.active.add(c);
      }
    }
    H.S.opening = B.stats();
    const more = B.pending();
    const past = B.capped ? [...H.active].filter((c) => B.capped(c)) : [];
    if (!more && !past.length) return F.flush();
    // Counted as one more cell on its way, which every planner waits for.
    if (more) H.active.add(owed);
    for (const c of past) H.active.delete(c);
    try { F.flush(); } finally { H.active.delete(owed); for (const c of past) H.active.add(c); }
  };
  const owed = { state: LOADING };
  W.plan = () => {
    if (B && H.gov) { const n = H.gov.stats.jumps; B.before(); const r = F.plan(); B.after(H.gov.stats.jumps !== n); B.hurry(); return r; }
    if (!B?.active) return F.plan();
    const moved = [];
    for (const c of H.cells) {
      if (c.state === IDLE) {
        if (B.holds(c)) { moved.push(c, c.reach); c.reach = -1e12; } else if (B.wants(c)) { moved.push(c, c.reach); c.reach = Math.max(c.reach, 1e7); }
      } else if (B.keeps(c)) { moved.push(c, c.reach); c.reach = Math.max(c.reach, 1e7); }
    }
    try { F.plan(); } finally { for (let i = 0; i < moved.length; i += 2) moved[i].reach = moved[i + 1]; }
  };

  return {
    W,
    begin(layers) {
      const up = H.up();
      H.gov = host.gov = up.admit && up.moves ? up : null;
      if (H.gov) {
        const G = H.gov, low = new Set(), finish = G.finish, settle = G.settle;
        G.settle = (t) => { if (!t.mp.busy && !t.mp.owed && t.had !== undefined) G.texLanded?.(t); settle(t); };
        host.governed = true;
        host.moves = (t) => G.moves(t);
        // A coarse copy counts at the size it takes. A settle meanwhile must not mistake that for a chosen size.
        host.placed = (t) => { if (G.moves(t)) { G.admit(t); t.bgoal = t.mp.to; t.mp.to = 0; low.add(t); } };
        G.finish = () => {
          for (const t of low) t.mp.to = t.bgoal;
          finish();
          for (const t of low) { t.bgoal = t.mp.to; t.mp.to = 0; }
        };
        host.unplace = (t) => low.delete(t);
        host.model = (m, got, whole) => {
          m.got = true;
          const g = m.g, real = m.real;
          G.model(m, got);
          // Until every level is in, the guess for the whole model stands.
          if (!whole) { m.g = g; m.real = real; }
          H.changed();
        };
        host.due = G.due;
        host.uses = (c, m) => G.uses(c, m);
        host.filled = (c) => { c.placed = false; G.ready(c); };
        host.room = () => G.stats.reach >= 1 && !G.stats.held;
        /** Lets the governor raise what was coarse, inside its budget. */
        host.raise = (list, done) => {
          for (const t of list) { low.delete(t); t.mp.to = 0; t.had = t.texLost ? -1 : 0; }
          G.finish = finish;
          finish();
          const wait = () => (G.pending() ? setTimeout(wait, 100) : done());
          wait();
        };
      }
      B = bootPlan(cfg, host);
      // The entries behind each texture, found through the materials and cells that use them.
      const from = new Map();
      const note = (g, L, i) => { const t = H.texs[g], e = L.textures?.[i]; if (!t || !e) return; let s = from.get(t); if (!s) from.set(t, (s = new Map())); s.set(e, L); };
      let row = 0, ci = 0;
      for (const L of layers) {
        (L.materials ?? []).forEach((m, i) => ['color', 'normal', 'orm', 'emissive'].forEach((k, s) => { const l = m.tex?.[k]; if (l >= 0) note(H.matTex()[(row + i) * 4 + s], L, l); }));
        row += L.materials?.length ?? 0;
        for (const c of L.cells ?? []) if (c.len > 0) {
          const C = H.cells[ci++], list = (c.tex ?? []).filter((l) => L.textures?.[l] !== undefined);
          if (C && list.length === C.list.length) list.forEach((l, i) => note(C.list[i], L, l));
        }
      }
      for (const [t, s] of from) t.bfrom = [...s].map(([e, L]) => [L, e]);
      B.init(layers);
      if (H.gov?.landmarkKeeps) { const stop = host.stop; host.stop = (c) => (H.gov.landmarkKeeps(c, ...H.eye()) ? false : stop(c)); }
      return B;
    },
    message(m) {
      if (m.op === 'boot-look') B?.look(m.eyes);
      else if (m.op === 'boot-near') B?.near(m.x, m.z, m.id, m.ms);
      else if (m.op === 'boot-allow') B?.allow(m.ms);
      else if (m.op === 'boot-release') B?.release();
      else return false;
      H.changed();
      return true;
    },
  };
}
