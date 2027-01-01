// Softens the planned switch between the levels of a landmark.
//
// The baker ends full detail of most landmarks about 90 m from their walls, and the whole building switched in
// one frame there. Here the switch happens while the landmark is out of view when it can. In view, it climbs the
// building in small steps over half a second. A gap between switching in and out keeps it from flickering.
// Only the bands of resident clusters change, so no shader or pipeline is needed.
// ?steadyexit=0 leaves the engine untouched.
import { coverIndex } from './steady-cover-index.js';
import { oddPieces, resume } from './near-switch.js';
import { STEPS, boxesOf, stepping } from './steady-exit-steps.js';
import { keptSwitch } from './steady-exit-kept.js';

/** Seconds a switch in view takes. */
export const SECS = 0.5;
/** Metres past the baked edge that the finer level may show. The loader keeps it at least 16 m past that edge. */
export const OUT = 10;
/** Metres past the edge at which the finer level gives way in view. */
export const GAP = 4;
const JUMP = 40;

export const steadyExitOn = (search = globalThis.location?.search ?? '') => new URLSearchParams(search).get('steadyexit') !== '0';

/**
 * Moves switch s on. d: scaled distance. away: metres a second outward. seen: whether the landmark is in view.
 * s.p runs 0 (coarse) to 1 (fine). Returns 'unseen' or 'seen' when a switch begins, else ''.
 */
export function advance(s, d, away, dt, seen) {
  const e = s.edge;
  let began = '';
  if (!seen) {
    const want = d < e || (s.fine ? d < e + OUT - 2 : d < e + OUT - 4 && away < -1);
    if (want !== s.fine) began = 'unseen';
    s.fine = want; s.p = want ? 1 : 0;
    return began;
  }
  if (!s.fine) {
    if (d < e && (away <= 0.5 || d < e - GAP)) { s.fine = true; began = 'seen'; }
  } else if (d > e + GAP || (away > 0.5 && d > e + GAP - Math.min(GAP * 0.75, away * SECS))) { s.fine = false; began = 'seen'; }
  const step = dt / SECS;
  if (s.fine) s.p = Math.min(1, s.p + step);
  else s.p = Math.max(0, s.p - Math.max(step, (s.p * Math.max(0, away) * dt) / Math.max(0.5, e + OUT - d)));
  if (d > e + OUT + 2) { s.fine = false; s.p = 0; }
  if (began) resume(s);
  return began;
}

/** Whether a box lies inside the side planes of a view. */
export function inView(m, b, pad = 3) {
  const cx = (b[0] + b[3]) / 2, cy = (b[1] + b[4]) / 2, cz = (b[2] + b[5]) / 2;
  const ex = (b[3] - b[0]) / 2 + pad, ey = (b[4] - b[1]) / 2 + pad, ez = (b[5] - b[2]) / 2 + pad;
  for (let k = 0; k < 4; k++) {
    const r = k >> 1, s = k & 1 ? -1 : 1;
    const x = m[3] + s * m[r], y = m[7] + s * m[4 + r], z = m[11] + s * m[8 + r], w = m[15] + s * m[12 + r];
    if (x * cx + y * cy + z * cz + w + Math.abs(x) * ex + Math.abs(y) * ey + Math.abs(z) * ez < 0) return false;
  }
  return true;
}

function landmarks(I) {
  const cells = new Map(), byName = new Map();
  for (const c of I.cells) {
    if (!c.layer.named || (c.part && !c.shade)) continue;
    let h = byName.get(c.name);
    if (!h) byName.set(c.name, (h = { name: c.name, levels: [], shadows: [], keys: new Set(), x: c.x, z: c.z, sw: null, odd: false, box: null, was: -1 }));
    const cell = { id: c.id, h, l: null, pieces: [], whole: false, failed: false };
    for (const o of c.e.objects ?? []) h.keys.add(o[0]);
    if (c.shade) { h.shadows.push(cell); cells.set(c.id, cell); continue; }
    let l = h.levels.find((q) => q.k === c.rank);
    if (!l) h.levels.push((l = { k: c.rank, cells: [], near: -1, far: -1 }));
    cell.l = l; l.cells.push(cell); cells.set(c.id, cell);
  }
  for (const h of byName.values()) h.levels.sort((a, b) => a.k - b.k);
  return { cells, list: [...byName.values()].filter((h) => h.levels.length > 1) };
}

/** Wraps the loader's `apply` and the renderer's frame. */
export function softLandmarks(app, R, apply, handles) {
  const H = R.hide;
  if (!H?.extend || !H.piece || !steadyExitOn()) return apply;
  const { cells, list } = landmarks(app.cover?.index ?? coverIndex(app.layers));
  if (!cells.size) return apply;
  const G = H.extend((_, inner) => inner.G);
  const st = { seen: 0, unseen: 0, writes: 0, ms: 0, frames: 0, maxMs: 0, worst: 0, prepMs: 0, log: [] };
  const lodOf = () => R.shade?.engine?.tune?.lod || 1;
  const dist = (h, f) => Math.hypot(h.x - f.eye[0], h.z - f.eye[2]) * lodOf();

  const baked = new Map(), odds = oddPieces();
  const add = R.addPiece;
  R.addPiece = function (piece, o, ...rest) {
    const id = add.call(this, piece, o, ...rest);
    if (id != null && cells.has(o?.cell)) {
      const P = H.piece(id);
      if (P?.nc) {
        const near = P.cf[8], far = P.cf[9];
        let odd = false;
        for (let k = 1; k < P.nc && !odd; k++) odd = P.cf[k * 16 + 8] !== near || P.cf[k * 16 + 9] !== far;
        baked.set(id, odd ? null : { P, near, far, n: near, f: far, box: null, s: null });
        if (odd) odds.add(cells.get(o.cell), id);
      }
    }
    return id;
  };
  const unbuilt = app.cover ? (id) => !app.cover.ready(id) : null;
  const whole = (l) => l.cells.every((c) => c.whole && !c.failed && !unbuilt?.(c.id));
  const piecesOf = (l) => l.cells.flatMap((c) => c.pieces);

  const told = !!app.coverInner?.tellsWrites;
  const kept = keptSwitch({ list, G, H, st, restore, told });
  const paint = kept.paint;

  function* prepare(h) {
    const s = h.sw, fine = s.fineL, coarse = s.coarseL;
    const cat = (l) => {
      const o = new Float32Array(l.reduce((n, p) => n + p.P.nc * 6, 0));
      let k = 0;
      for (const p of l) { p.box ??= boxesOf(p.P); o.set(p.box, k); k += p.box.length; }
      return o;
    };
    const fb = cat(fine), cb = cat(coarse);
    yield;
    const { fs, cs } = yield* stepping(fb, cb);
    let k = 0;
    for (const p of fine) { p.s = fs.subarray(k, k + p.P.nc); k += p.P.nc; }
    k = 0;
    for (const p of coarse) { p.s = cs.subarray(k, k + p.P.nc); k += p.P.nc; }
    s.cut = true; s.job = null;
  }
  function work(h, ms) {
    const s = h.sw, t0 = performance.now();
    s.job ??= prepare(h);
    while (!s.cut && performance.now() - t0 < ms) s.job.next();
    st.prepMs = Math.max(st.prepMs, performance.now() - t0);
  }

  /** Shows the first k steps of the finer level. */
  function show(h, force) {
    const s = h.sw, k = Math.round(s.p * STEPS);
    if (!force && k === s.k) return;
    if (h.kept) {
      kept.end(h);
      if (k === s.k && s.edge === s.keptEdge) return;
    }
    if (k > 0 && k < STEPS && !s.cut) work(h, Infinity);
    const outer = Math.fround(s.edge + OUT + 4);
    for (const p of s.fineL) {
      if (k === 0 || k === STEPS) paint(p, 0, k ? outer : 0);
      else kept.steps(p, k, outer, 1, 0);
    }
    for (const p of s.coarseL) {
      const far = Math.max(p.f, outer);
      if (k === 0 || k === STEPS) paint(p, k ? outer : 0, far);
      else kept.steps(p, k, outer, 0, far);
    }
    for (const c of h.shadows) for (const p of c.pieces) if (p.f === s.edge) paint(p, p.n, k > 0 ? outer : p.f);
    s.keptEdge = s.edge;
    if (s.k >= 0 && k !== s.k && s.seen) st.worst = Math.max(st.worst, Math.abs(k - s.k) / STEPS);
    if ((k === 0 || k === STEPS) && s.k !== k && s.k >= 0) G.redraw(h.box.slice(0, 3), h.box.slice(3));
    s.k = k;
  }

  function restore(h) {
    for (const l of h.levels.slice(0, 2)) for (const c of l.cells) for (const p of c.pieces) paint(p, p.n, p.f);
    for (const c of h.shadows) for (const p of c.pieces) paint(p, p.n, p.f);
  }

  function settle(h) {
    const [a, b] = h.levels;
    h.odd = odds.left(h, (id) => !!H.piece(id));
    if (h.kept && (h.odd || !b || !whole(a) || !whole(b) || !kept.keeps(h))) kept.back(h);
    if (!b) return;
    if (h.odd || !whole(a) || !whole(b)) {
      h.sw = null;
      const part = a.cells.some((c) => c.pieces.some((p) => p.n < p.f));
      h.was = !h.odd && whole(b) && !whole(a) && !part ? dist(h, app.frame) : -1;
      return;
    }
    if (!h.sw?.ready) {
      const d = dist(h, app.frame);
      const s = (h.sw = { edge: a.far, fine: false, p: 0, ready: true, k: -1, fineL: piecesOf(a), coarseL: piecesOf(b), d, away: 0, late: false, seen: false, cut: false, job: null });
      h.box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      for (const p of [...s.fineL, ...s.coarseL]) for (let j = 0; j < 3; j++) { h.box[j] = Math.min(h.box[j], p.P.lo[j]); h.box[j + 3] = Math.max(h.box[j + 3], p.P.hi[j]); }
      // Full detail that came late climbs in from the coarser level.
      s.late = h.was >= 0 && d < s.edge && app.loadMs !== undefined;
      s.fine = !s.late && d < s.edge; s.p = s.fine ? 1 : 0;
    }
    h.was = -1;
    show(h, true);
  }

  let lx = NaN, lz = NaN, lt = NaN, idle = 0;
  function frame(f) {
    const moved = Math.hypot(f.eye[0] - lx, f.eye[2] - lz), jump = !(moved < JUMP);
    let dt = jump ? 0 : Math.min(0.1, Math.max(0, f.t - lt) || 0);
    // A clock that stands still must not leave a switch half done.
    idle = dt > 0 ? 0 : idle + 1;
    if (idle > 30) dt = SECS;
    lx = f.eye[0]; lz = f.eye[2]; lt = f.t;
    let spare = true;
    for (const h of list) {
      const s = h.sw;
      if (!s) { if (h.was >= 0) h.was = dist(h, f); continue; }
      resume(s);
      const d = dist(h, f);
      if (spare && !s.cut && Math.abs(d - s.edge) < 60) { work(h, 0.4); spare = false; }
      if (jump) { s.fine = d < s.edge; s.p = s.fine ? 1 : 0; s.away = 0; s.seen = false; s.d = d; s.late = false; show(h, false); continue; }
      if (dt > 0 && idle === 0) s.away += ((d - s.d) / dt - s.away) * Math.min(1, dt * 5);
      s.d = d;
      const busy = s.p !== 0 && s.p !== 1;
      if (!busy && (d < s.edge ? s.fine : d > s.edge + OUT + 2 && !s.fine)) continue;
      let hidden = true;
      for (const k of h.keys) if (!H.isHidden(k)) { hidden = false; break; }
      const seen = !hidden && !app.solo && inView(f.viewProj, h.box);
      const began = advance(s, d, s.away, dt, seen);
      if (began) {
        st[began]++;
        if (st.log.length < 200) st.log.push([h.name, began, Math.round(d), s.edge, s.fine ? 1 : 0, s.late ? 1 : 0]);
        s.late = false;
      }
      s.seen = seen;
      show(h, false);
    }
  }

  const draw = R.frame;
  R.frame = function (enc, f, ...rest) {
    app.coverInner?.flush();
    const t0 = performance.now();
    frame(f);
    const ms = performance.now() - t0;
    st.ms += ms; st.frames++; if (ms > st.maxMs) st.maxMs = ms;
    return draw.call(this, enc, f, ...rest);
  };

  const read = (h) => {
    for (const l of h.levels) for (const o of l.cells) for (const p of o.pieces) { p.n = p.P.cf[8]; p.f = p.P.cf[9]; }
    for (const o of h.shadows) for (const p of o.pieces) { p.n = p.P.cf[8]; p.f = p.P.cf[9]; }
  };
  const around = (go, lazy) => {
    const keep = told && (lazy === true || go.tells === true) && !kept.inside;
    if (!keep && kept.inside) kept.backAll();
    const was = kept.inside;
    kept.begin(keep);
    let out;
    try {
      out = go();
      if (!keep && told) for (const h of list) kept.lost(h);
      for (const h of list) {
        if (kept.keeps(h)) kept.read(h); else read(h);
        if (h.sw && (!whole(h.levels[0]) || !whole(h.levels[1]))) { kept.back(h); h.sw = null; }
        settle(h);
      }
    } finally { kept.finish(keep, was); }
    return out;
  };
  app.steadyExit = {
    stats: () => ({ seen: st.seen, unseen: st.unseen, switchWrites: st.writes, switchMs: +(st.ms / Math.max(1, st.frames)).toFixed(4), switchMaxMs: +st.maxMs.toFixed(2), prepMs: +st.prepMs.toFixed(2), worst: st.worst, log: st.log }),
    around,
    writes: kept.writes,
    reads: kept.reads,
    state: (name) => list.find((h) => h.name === name)?.sw ?? null,
  };

  const run = (c, ...rest) => {
    const cell = c.op === 'cell' || c.op === 'uncell' ? cells.get(c.id) : null;
    if (!cell) return apply(c, ...rest);
    const h = cell.h;
    // An inner wrapper reads and writes the bands of the whole landmark.
    if (kept.inside) kept.backAll();
    if (told) kept.hold();
    try { return move(c, cell, h, rest); } finally { if (told) kept.release(); }
  };
  function move(c, cell, h, rest) {
    const had = handles[c.id]?.length ?? 0;
    let out;
    if (h.sw?.ready) restore(h);
    h.stale = true;
    if (c.op === 'uncell') {
      out = apply(c, ...rest);
      for (const p of cell.pieces) kept.gone(p);
      cell.pieces = []; cell.whole = cell.failed = false;
      if (cell.l && h.levels.indexOf(cell.l) < 2) h.sw = null;
    } else {
      out = apply(c, ...rest);
      const hs = handles[c.id] ?? [];
      if (hs.length > had) {
        const id = hs[hs.length - 1], p = baked.get(id);
        baked.delete(id);
        if (p) { kept.added(h, id, p); cell.pieces.push(p); if (cell.l) { cell.l.near = p.near; cell.l.far = p.far; } }
        else if (p === null) h.odd = true;
        else if (!unbuilt || !H.piece(hs[hs.length - 1])) cell.failed = true;
      } else cell.failed = true;
      if (!c.more) cell.whole = true;
    }
    kept.lost(h);
    read(h);
    settle(h);
    h.stale = false;
    return out;
  }
  run.failed = apply.failed;
  return run;
}
