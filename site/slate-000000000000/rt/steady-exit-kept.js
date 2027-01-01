// Saves the writes of steady-exit-switch.js that would end where they began.
//
// Before the cover settles, every landmark used to get its plain bands back and then its switch again. The cover
// writes bands without reading them, so a landmark can keep its switch until the cover writes to it. Bands that do
// change are uploaded once, after the switch is back on them.

/** Tells the switch of a landmark before the cover writes to piece `id` or uploads it. */
export const writes = (app, id) => { app.steadyExit?.writes?.(id); };
/** Tells the switch of every landmark before someone else reads their bands. */
export const reads = (app, id) => { app.steadyExit?.reads?.(id); };

const exact = (v) => Math.fround(v) === v;

/** list: the landmarks with a switch. told: whether the cover tells of every write. */
export function keptSwitch({ list, G, H, st, restore, told }) {
  const byPiece = new Map(), byRec = new Map(), owed = new Set();
  let inside = false, holding = 0, pending = 0, sending = false;
  const clusters = G.clusters;
  if (told) G.clusters = function (at, w, ...rest) {
    if (holding && !sending) { const p = byRec.get(w); if (p) p.gpu = false; }
    return clusters.call(this, at, w, ...rest);
  };

  const send = (p, lo, hi) => {
    if (holding && H.piece(p.id) === p.P) {
      if (!owed.has(p)) { owed.add(p); p.lo = lo; p.hi = hi; } else { if (lo < p.lo) p.lo = lo; if (hi > p.hi) p.hi = hi; }
      return;
    }
    G.clusters(p.P.ca, p.P.rec, lo, hi - lo + 1);
    st.writes++;
  };
  const keep = (p) => {
    if (!holding || owed.has(p) || H.piece(p.id) !== p.P) return;
    const f = p.P.cf, n = p.P.nc, g = (p.was ??= new Float32Array(n * 2));
    for (let k = 0; k < n; k++) { g[k * 2] = f[k * 16 + 8]; g[k * 2 + 1] = f[k * 16 + 9]; }
    p.gpu = true;
  };
  const upload = () => {
    for (const p of owed) {
      let lo = p.lo, hi = p.hi;
      if (p.gpu) {
        const f = p.P.cf, g = p.was;
        while (lo <= hi && Object.is(f[lo * 16 + 8], g[lo * 2]) && Object.is(f[lo * 16 + 9], g[lo * 2 + 1])) lo++;
        while (hi >= lo && Object.is(f[hi * 16 + 8], g[hi * 2]) && Object.is(f[hi * 16 + 9], g[hi * 2 + 1])) hi--;
        p.gpu = false;
      }
      if (hi < lo || H.piece(p.id) !== p.P) continue;
      sending = true;
      try { G.clusters(p.P.ca, p.P.rec, lo, hi - lo + 1); } finally { sending = false; }
      st.writes++;
    }
    owed.clear();
  };
  const hold = () => { holding++; };
  const release = () => { if (!--holding) upload(); };
  const flush = () => { if (owed.size) upload(); };

  /** One band for every cluster of `p`. */
  function paint(p, near, far) {
    if (p.one && Object.is(p.sn, near) && Object.is(p.sf, far)) return;
    const f = p.P.cf, nc = p.P.nc;
    let lo = 0;
    while (lo < nc && f[lo * 16 + 8] === near && f[lo * 16 + 9] === far) lo++;
    if (lo < nc) {
      let hi = nc - 1;
      while (hi > lo && f[hi * 16 + 8] === near && f[hi * 16 + 9] === far) hi--;
      keep(p);
      for (let t = lo * 16; t <= hi * 16; t += 16) { f[t + 8] = near; f[t + 9] = far; }
      send(p, lo, hi);
    }
    p.one = told && exact(near) && exact(far) && !Object.is(near, -0) && !Object.is(far, -0); p.sn = near; p.sf = far;
  }

  /** Clusters of the steps before `k` take `outer` on `side`. */
  function steps(p, k, outer, side, other) {
    const f = p.P.cf, nc = p.P.nc, s = p.s;
    let lo = nc, hi = -1;
    for (let j = 0; j < nc; j++) {
      const e = s[j] < k ? outer : 0, n = side ? other : e, m = side ? e : other, t = j * 16;
      if (f[t + 8] === n && f[t + 9] === m) continue;
      if (hi < 0) { keep(p); lo = j; }
      f[t + 8] = n; f[t + 9] = m;
      hi = j;
    }
    p.one = false;
    if (hi >= 0) send(p, lo, hi);
  }

  /** Cluster k of `p` takes pick(k, 0) and pick(k, 1). */
  function each(p, pick) {
    const f = p.P.cf, nc = p.P.nc;
    let lo = nc, hi = -1;
    for (let k = 0; k < nc; k++) {
      const n = pick(k, 0), m = pick(k, 1), t = k * 16;
      if (f[t + 8] === n && f[t + 9] === m) continue;
      if (hi < 0) { keep(p); lo = k; }
      f[t + 8] = n; f[t + 9] = m;
      hi = k;
    }
    p.one = false;
    if (hi >= 0) send(p, lo, hi);
  }

  const back = (h) => {
    if (!h.kept) return;
    h.kept = null; pending--;
    restore(h);
  };
  const backAll = () => { if (pending) for (const h of list) back(h); };

  const intact = (h) => {
    for (const l of h.levels) for (const c of l.cells) for (const p of c.pieces) if (H.piece(p.id) !== p.P) return false;
    for (const c of h.shadows) for (const p of c.pieces) if (H.piece(p.id) !== p.P) return false;
    return true;
  };

  return {
    paint, steps, each, hold, release, flush, back, backAll,
    /** Lets the fading switch of `h` stay until the cover writes to it. */
    keptFadeSwitch(h) {
      if (h.kept) return true;
      if (!told || h.stale || !intact(h)) return false;
      h.kept = h;
      pending++;
      return true;
    },
    /** `h` stayed as it was. Returns whether it did. */
    stayed(h) {
      if (!h.kept) return false;
      h.kept = null; pending--;
      return true;
    },
    enter(on) { const was = inside; inside = on; return was; },
    reads(id) { if (!pending) return; if (id === undefined) backAll(); else { const p = byPiece.get(id); if (p) back(p.h); } },
    get inside() { return inside; },
    added(h, id, p) { p.id = id; p.h = h; p.one = false; byPiece.set(id, p); byRec.set(p.P.rec, p); },
    gone(p) { if (byPiece.get(p.id) === p) byPiece.delete(p.id); byRec.delete(p.P.rec); },
    /** The cover is about to write to or upload piece `id`. */
    writes(id) {
      const p = byPiece.get(id);
      if (!p) return;
      back(p.h);
      p.one = false; p.gpu = false;
      if (!inside) p.h.stale = true;
    },
    begin(lazy) {
      flush();
      inside = lazy;
      for (const h of list) {
        if (!h.sw?.ready) continue;
        if (lazy && !h.stale && intact(h)) { h.kept = h.sw; pending++; } else restore(h);
        h.stale = false;
      }
      if (lazy) hold();
    },
    /** Whether `h` may keep its switch as it is. */
    keeps(h) {
      if (!h.kept) return false;
      if (h.kept === h.sw && h.sw.ready && !h.stale) return true;
      back(h);
      return false;
    },
    /** What the cover left on `h` while its switch stayed. */
    read(h) {
      for (let i = 2; i < h.levels.length; i++) for (const c of h.levels[i].cells) for (const p of c.pieces) { p.n = p.P.cf[8]; p.f = p.P.cf[9]; }
    },
    /** `h` kept its switch. What the switch does not write gets its plain bands. */
    end(h) {
      const s = h.kept;
      h.kept = null; pending--;
      for (let i = 0; i < 2; i++) {
        const on = i ? s.coarseL : s.fineL, l = h.levels[i];
        let n = 0;
        for (const c of l.cells) n += c.pieces.length;
        if (n !== on.length) for (const c of l.cells) for (const p of c.pieces) if (!on.includes(p)) paint(p, p.n, p.f);
      }
      for (const c of h.shadows) for (const p of c.pieces) if (p.f !== s.edge) paint(p, p.n, p.f);
    },
    finish(lazy, was = false) {
      backAll();
      inside = was;
      if (lazy) release();
    },
    /** The pieces of `h` may have been written by someone the cover does not tell of. */
    lost(h) {
      for (const l of h.levels) for (const c of l.cells) for (const p of c.pieces) { p.one = false; p.gpu = false; }
      for (const c of h.shadows) for (const p of c.pieces) { p.one = false; p.gpu = false; }
    },
  };
}
