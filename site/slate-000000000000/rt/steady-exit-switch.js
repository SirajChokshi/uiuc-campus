// Softens the switch between the levels of a named landmark.
//
// The baker ends full detail of most landmarks about 90 m from their walls, and the whole building switched in
// one frame there. Here the switch happens while the landmark is out of view when it can. A gap between switching
// in and out keeps it from flickering.
// steady-cover.js leaves the fade of named landmarks to this file, because both write the same bands. Every switch
// in view, far to mid as well as mid to near, late or planned, cross-fades with steady-cover-fade.js. The level
// drawn stays until its replacement is ready, and both cover the walls throughout. Where no fade can run, the
// switch climbs the building in small steps over half a second.
// Only the bands of resident clusters change, so no shader or pipeline is needed.
// ?steadyexit=0 leaves the engine untouched.
import { OFF } from './steady-cover-bands.js';
import { inSight } from './steady-cover-fade.js';
import { landmarkBlend } from './steady-exit-blend.js';
import { steps } from './steady-exit-steps.js';
import { oddPieces as fadeOddPieces, resume as fadeResume } from './near-switch.js';
import { coverIndex } from './steady-cover-index.js';
import { oddPieces, resume } from './near-switch.js';
import { forgetting, retrying } from './steady-exit-retry.js';
import { STEPS, boxesOf, stepping } from './steady-exit-steps.js';
import { keptSwitch } from './steady-exit-kept.js';

/** Seconds a switch in view takes. */
export const SECS = 0.5;
/** Metres past the baked edge that the finer level may show. The loader keeps it at least 16 m past that edge. */
export const OUT = 10;
/** Metres past the edge at which the finer level gives way in view. */
export const GAP = 4;
const JUMP = 40, REACH = 900;
/** Most steps a landmark takes in one frame, so that slow frames do not stretch its switch. */
const MOST = 3;
/** Metres past the edge that the keeper may hold the finer level. */
const HELD = 12;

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
export function inView(m, b, pad = 3, wide = 1) {
  const cx = (b[0] + b[3]) / 2, cy = (b[1] + b[4]) / 2, cz = (b[2] + b[5]) / 2;
  const ex = (b[3] - b[0]) / 2 + pad, ey = (b[4] - b[1]) / 2 + pad, ez = (b[5] - b[2]) / 2 + pad;
  for (let k = 0; k < 4; k++) {
    const r = k >> 1, s = k & 1 ? -1 : 1;
    const x = m[3] * wide + s * m[r], y = m[7] * wide + s * m[4 + r], z = m[11] * wide + s * m[8 + r], w = m[15] * wide + s * m[12 + r];
    if (x * cx + y * cy + z * cz + w + Math.abs(x) * ex + Math.abs(y) * ey + Math.abs(z) * ez < 0) return false;
  }
  return true;
}

function landmarks(I) {
  const cells = new Map(), byName = new Map();
  for (const c of I.cells) {
    if (!c.layer.named || (c.part && !c.shade)) continue;
    let h = byName.get(c.name);
    if (!h) byName.set(c.name, (h = { name: c.name, levels: [], shadows: [], keys: new Set(), x: c.x, z: c.z, sw: null, odd: false, box: null, was: -1, now: null, fade: null, owed: false, dirty: false, top: 0 }));
    const cell = { id: c.id, h, l: null, pieces: [], whole: false, failed: false };
    for (const o of c.e.objects ?? []) h.keys.add(o[0]);
    if (c.shade) { h.shadows.push(cell); cells.set(c.id, cell); continue; }
    let l = h.levels.find((q) => q.k === c.rank);
    if (!l) h.levels.push((l = { k: c.rank, tier: c.tier, cells: [], near: -1, far: -1, n: OFF, f: OFF }));
    cell.l = l; l.cells.push(cell); cells.set(c.id, cell);
  }
  for (const h of byName.values()) h.levels.sort((a, b) => a.k - b.k);
  return { cells, list: [...byName.values()].filter((h) => h.levels.length > 1), byName };
}

/**
 * The renderer lets the engine advance the fades before steady-cover.js steps them, so each frame counted twice.
 * Holds the engine's advance back until the cover has stepped, and lets it run only where the cover did not.
 */
function oncePerFrame(app) {
  const S = app.coverFadeSetup, F = app.coverFade, A = S?.api;
  const none = { begin() {}, end() {} };
  if (!A?.auto || !A.frame || !F?.step) return none;
  const auto = A.auto, frame = A.frame, step = F.step;
  let inside = false, stepped = false, held = null, last = false;
  A.auto = function (f) {
    if (!inside) return auto.call(this, f);
    if (!stepped) held = f;
  };
  F.step = function (dt) {
    if (!inside) return step.call(this, dt);
    if (stepped) return last;
    stepped = true; held = null;
    return (last = step.call(this, dt));
  };
  A.frame = function (f) {
    if (inside && held) { const g = held; held = null; stepped = true; auto.call(this, g); }
    return frame.call(this, f);
  };
  return { begin() { inside = true; stepped = false; held = null; }, end() { inside = false; held = null; } };
}

/**
 * steady-cover.js sets onEnd again with every batch of its fades. This hears the ends of `hands` beside it. Others
 * who read or wrap onEnd see only their own handlers, so that none of them wraps this one or calls in a circle.
 */
function hearEnds(F, S, hands, ended) {
  const was = Object.getOwnPropertyDescriptor(F, 'onEnd');
  let kept = F.onEnd, depth = 0;
  const theirs = () => (was?.get ? was.get.call(F) : kept);
  const both = (a, b, e) => {
    const h = hands.get(e.id), d = depth;
    depth = 0;
    try {
      if (h) { hands.delete(e.id); ended(h, e.why); } else theirs()?.(a, b, e);
    } finally { depth = d; }
  };
  const get = () => (depth ? both : theirs());
  Object.defineProperty(F, 'onEnd', { configurable: true, enumerable: true, get, set: (f) => { if (f === both) return; if (was?.set) was.set.call(F, f); else kept = f; } });
  const within = (o, k) => {
    const f = o?.[k];
    if (typeof f !== 'function') return;
    o[k] = function (...a) { depth++; try { return f.apply(this, a); } finally { depth--; } };
  };
  for (const k of ['hand', 'end', 'cancel', 'step']) within(F, k);
  for (const k of Object.keys(S?.api ?? {})) within(S.api, k);
  return { intact: () => Object.getOwnPropertyDescriptor(F, 'onEnd')?.get === get };
}

/** Wraps the loader's `apply` and the renderer's frame. */
export function softLandmarks(app, R, apply, handles) {
  const H = R.hide;
  if (!H?.extend || !H.piece || !steadyExitOn()) return apply;
  const { cells, list, byName } = landmarks(app.cover?.index ?? coverIndex(app.layers));
  if (!cells.size) return apply;
  apply = forgetting(apply);
  const G = H.extend((_, inner) => inner.G);
  const st = { seen: 0, unseen: 0, writes: 0, ms: 0, frames: 0, maxMs: 0, worst: 0, prepMs: 0, freed: 0, log: [] };
  const lodOf = () => R.shade?.engine?.tune?.lod || 1;
  if (app.cover?.of && app.coverInner) return fadeLandmarks(app, R, apply, handles, { cells, list, byName, G });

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
    if (!s.broken) {
      try {
        s.job ??= prepare(h);
        while (!s.cut && performance.now() - t0 < ms) s.job.next();
      } catch { s.broken = true; s.cut = false; s.job = null; }
    }
    if (s.broken && ms === Infinity) {
      // Without steps the switch ends on one whole level.
      s.fine = s.fine && walled(h);
      s.p = s.fine ? 1 : 0;
      for (const p of s.fineL) p.s = new Uint8Array(p.P.nc).fill(s.fine ? 0 : STEPS);
      for (const p of s.coarseL) p.s = new Uint8Array(p.P.nc).fill(s.fine ? 0 : STEPS);
      st.freed++;
    }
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

  const climbLate = app.cover?.climbLate ?? (() => false);
  const same = (a, b) => a.length === b.length && a.every((p, i) => p === b[i]);
  let curtain = null;
  const covered = () => {
    if (app.bootSide?.holding) return true;
    if (!curtain?.isConnected) curtain = globalThis.document?.querySelector?.('.gc-fade') ?? null;
    if (app.landing?.on && (!curtain || curtain.ownerDocument?.querySelector?.('.gct-covering'))) return true;
    return !!curtain && !curtain.hidden && +curtain.style.opacity >= 0.99;
  };
  /** Whether the finer level can draw its walls now. */
  const walled = (h) => {
    const a = h.levels[0], s = h.sw;
    if (!s || !whole(a) || !s.fineL.length) return false;
    if (app.cover && !s.fineL.some((p) => p.f > p.n)) return false;
    let seen = false;
    for (const p of s.fineL) {
      if (H.piece(p.id) !== p.P) return false;
      if (!p.all) {
        p.all = Array.from({ length: p.P.nc }, (_, k) => k);
        p.seen = p.all.some((k) => (p.P.info[k] & 3) !== 3 && p.P.count[k] > 0);
      }
      seen ||= p.seen;
      if (app.cover?.solid && !app.cover.solid(p.id, p.all)) return false;
    }
    return seen && !hides(h, true);
  };
  /** Whether the level that is due is hidden while the other one is drawn. */
  const hides = (h, fine) => {
    const s = h.sw;
    if (!s || !H.kept) return false;
    const v = H.version ?? 0;
    if (s.hidV !== v || s.hidF !== s.fineL || s.hidC !== s.coarseL) {
      s.hidV = v; s.hidF = s.fineL; s.hidC = s.coarseL;
      s.hid = [hiddenLevel(s.fineL), hiddenLevel(s.coarseL)];
    }
    return fine ? s.hid[0] && !s.hid[1] : s.hid[1] && !s.hid[0];
  };
  const hiddenLevel = (ps) => {
    let any = false;
    for (const { P } of ps) for (let k = 0; k < P.nc; k++) {
      if ((P.info[k] & 3) === 3 || !(P.count[k] > 0)) continue;
      if (!P.isC?.[k] && P.rec[k * 16 + 5]) return false;
      any = true;
    }
    return any;
  };
  function boxOf(s) {
    const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (const p of [...s.fineL, ...s.coarseL]) for (let j = 0; j < 3; j++) { box[j] = Math.min(box[j], p.P.lo[j]); box[j + 3] = Math.max(box[j + 3], p.P.hi[j]); }
    return box;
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
    if (h.sw?.ready) {
      const s = h.sw, baked = s.bakedEdge ?? s.edge;
      if (baked !== a.far) {
        // An edge stretched past the baked one stays.
        s.edge = s.edge > baked ? Math.max(s.edge, a.far) : a.far;
        if (s.bakedEdge !== undefined) s.bakedEdge = a.far;
      }
      if (!same(s.fineL, piecesOf(a)) || !same(s.coarseL, piecesOf(b))) {
        kept.back(h);
        Object.assign(s, { fineL: piecesOf(a), coarseL: piecesOf(b), cut: false, job: null, broken: false, k: -1 });
        h.box = boxOf(s);
      }
    }
    if (!h.sw?.ready) {
      const d = dist(h, app.frame);
      const s = (h.sw = { edge: a.far, fine: false, p: 0, ready: true, k: -1, fineL: piecesOf(a), coarseL: piecesOf(b), d, away: 0, late: false, seen: false, cut: false, job: null });
      h.box = boxOf(s);
      // Full detail that came late climbs in from the coarser level.
      s.late = h.was >= 0 && d < s.edge && app.loadMs !== undefined;
      s.fine = !s.late && d < s.edge; s.p = s.fine ? 1 : 0;
      if (s.late && Math.hypot(app.frame.eye[0] - lx, app.frame.eye[2] - lz) >= JUMP && walled(h)) { s.fine = true; s.p = 1; s.late = false; }
      if (s.fine && hides(h, true)) { s.fine = false; s.p = 0; }
    }
    if (h.sw.p < 1 && covered() && dist(h, app.frame) < h.sw.edge && walled(h)) { h.sw.fine = true; h.sw.p = 1; h.sw.late = false; }
    h.was = -1;
    show(h, true);
  }

  let lx = NaN, lz = NaN, lt = NaN, idle = 0, ticked = false, missed = 0;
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
      if (jump) { const fine = d < s.edge; if (fine === s.fine || !hides(h, fine)) { s.fine = fine; s.p = fine ? 1 : 0; } s.away = 0; s.seen = false; s.d = d; s.late = false; show(h, false); continue; }
      if (dt > 0 && idle === 0) s.away += ((d - s.d) / dt - s.away) * Math.min(1, dt * 5);
      s.d = d;
      if (s.p < 1 && d < s.edge && (covered() || climbLate(s, d, dt, GAP)) && walled(h)) {
        if (!covered()) st.freed++;
        s.fine = true; s.p = 1; s.late = false; s.held = 0;
        show(h, true);
        continue;
      }
      if (s.p >= 1) s.held = 0;
      const busy = s.p !== 0 && s.p !== 1;
      if (!busy && (d < s.edge ? s.fine : d > s.edge + OUT + 2 && !s.fine)) {
        if (s.fine && d < s.edge) {
          const p = s.fineL[0], q = s.coarseL[0];
          if ((s.p < 1 || (p && !(p.P.cf[9] > d)) || (q && q.P.cf[8] <= d && q.P.cf[9] > d)) && walled(h)) { s.p = 1; st.freed++; kept.lost(h); show(h, true); }
        }
        continue;
      }
      let hidden = true;
      for (const k of h.keys) if (!H.isHidden(k)) { hidden = false; break; }
      const seen = !hidden && !app.solo && inView(f.viewProj, h.box);
      const was = s.fine, wasP = s.p, began = advance(s, d, s.away, dt, seen);
      if (began && hides(h, s.fine)) { s.fine = was; s.p = wasP; show(h, false); continue; }
      if (!began && busy && hides(h, s.fine)) { s.fine = !s.fine; s.p = s.fine ? 1 : 0; show(h, false); continue; }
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
    ticked = true; missed = 0;
    const t0 = performance.now();
    try { frame(f); } catch (e) {
      if (st.freed++ < 3) console.warn(`steady-exit: ${e?.message ?? e}`);
      for (const h of list) if (h.sw) {
        try { kept.lost(h); restore(h); h.sw = null; } catch (err) { console.warn(`steady-exit: ${err?.message ?? err}`); }
      }
    }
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
      try { out = go(); } finally {
        if (!keep && told) for (const h of list) kept.lost(h);
        for (const h of list) {
          if (kept.keeps(h)) kept.read(h); else read(h);
          if (h.sw && (!whole(h.levels[0]) || !whole(h.levels[1]))) { kept.back(h); h.sw = null; }
          settle(h);
        }
      }
    } finally { kept.finish(keep, was); }
    return out;
  };
  /** From steady-cover.js: goes on where the wrapper of the frame was lost. */
  const tick = (f) => {
    if (ticked) { ticked = false; return; }
    if (++missed > 2) { app.coverInner?.flush(); frame(f); }
  };
  app.steadyExit = {
    stats: () => ({ seen: st.seen, unseen: st.unseen, switchWrites: st.writes, switchMs: +(st.ms / Math.max(1, st.frames)).toFixed(4), switchMaxMs: +st.maxMs.toFixed(2), prepMs: +st.prepMs.toFixed(2), worst: st.worst, freed: st.freed, log: st.log }),
    around,
    writes: kept.writes,
    reads: kept.reads,
    tick,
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
      if (cell.l) { cell.l.far = -1; for (const c of cell.l.cells) for (const p of c.pieces) cell.l.far = Math.max(cell.l.far, p.far); }
      if (cell.l && h.levels.indexOf(cell.l) < 2) h.sw = null;
    } else {
      out = apply(c, ...rest);
      const hs = handles[c.id] ?? [];
      if (hs.length > had) {
        const id = hs[hs.length - 1], p = baked.get(id);
        baked.delete(id);
        if (p) { kept.added(h, id, p); cell.pieces.push(p); if (cell.l) { cell.l.near = p.near; cell.l.far = Math.max(p.far, cell.l.far); } }
        else if (p === null && cell.l && h.levels.indexOf(cell.l) < 2) h.odd = true;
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
  const again = retrying(cells, run);
  again.failed = run.failed;
  return again;
}

/** Every level of every named landmark cross-fades. */
function fadeLandmarks(app, R, apply, handles, { cells, list, byName, G }) {
  const H = R.hide, C = app.cover, inner = app.coverInner, F = app.coverFade ?? null;
  const st = { seen: 0, unseen: 0, faded: 0, stepped: 0, covered: 0, lost: 0, held: 0, arounds: 0, restored: 0, keptFades: 0, aroundMs: 0, writes: 0, ms: 0, frames: 0, maxMs: 0, worst: 0, log: [] };
  const live = new Set(), hands = new Map(), fresh = new Map(), changed = new Set(), ofPiece = new Map();
  let joined = null, lazy = false;
  const lodOf = () => R.shade?.engine?.tune?.lod || 1;
  const dist = (h, f) => Math.hypot(h.x - f.eye[0], h.z - f.eye[2]) * lodOf();
  const keeper = () => app.keep ?? null;
  const once = oncePerFrame(app);
  let lx = NaN, lz = NaN, lt = NaN, idle = 0, started = false, curtain = null, ticked = false, missed = 0, clock = -1, still = 0;
  const climbLate = C.climbLate ?? (() => false);
  const mine = new Set(), odds = fadeOddPieces();
  const oddLeft = (h) => odds.left(h, (id) => ofPiece.get(id) === h && !!H.piece(id));
  landmarkBlend(app, (id) => mine.has(id));
  const walled = (l) => {
    if (!ready(l)) return false;
    for (const c of l.cells) for (const p of c.pieces) {
      p.all ??= Array.from({ length: p.P.nc }, (_, k) => k);
      if (!(C.solid ? C.solid(p.id, p.all) : F?.solid?.(p.id) ?? true)) return false;
    }
    return true;
  };

  const add = R.addPiece;
  R.addPiece = function (piece, o, ...rest) {
    const id = add.call(this, piece, o, ...rest);
    if (id == null || !cells.has(o?.cell)) return id;
    const P = H.piece(id);
    if (!P?.nc) return id;
    const near = P.cf[8], far = P.cf[9];
    let odd = false, lo = near, hi = far;
    for (let k = 1; k < P.nc; k++) {
      const a = P.cf[k * 16 + 8], b = P.cf[k * 16 + 9];
      if (a !== near || b !== far) odd = true;
      if (a > lo) lo = a;
      if (b > hi) hi = b;
    }
    const p = { id, P, near: lo, far: hi, n: near, f: far, odd, b: null, c: null, s: null, box: null, all: null, fresh: true };
    if (odd) { odds.add(cells.get(o.cell), id); p.b = new Float32Array(P.nc * 2); p.c = new Float32Array(P.nc * 2); for (let k = 0; k < P.nc; k++) { p.b[k * 2] = P.cf[k * 16 + 8]; p.b[k * 2 + 1] = P.cf[k * 16 + 9]; } }
    fresh.set(id, p);
    mine.add(id);
    ofPiece.set(id, cells.get(o.cell).h);
    saved.added(cells.get(o.cell).h, id, p);
    return id;
  };

  /** Takes back the edges that a dropped piece of unlike bands had widened. */
  const edgesLeft = (l) => {
    l.near = l.far = -1;
    for (const c of l.cells) for (const p of c.pieces) { l.near = Math.max(l.near, p.near); l.far = Math.max(l.far, p.far); }
    l.oddGone = false;
  };
  const whole = (l) => l.cells.every((c) => c.whole && !c.failed && C.ready(c.id));
  const drawable = (l) => l.cells.every((c) => c.whole && !c.failed && c.pieces.every((p) => H.piece(p.id) === p.P) && (inner.R?.whole?.(c.id) ?? true));
  const alive = (l) => !!l && drawable(l) && l.cells.every((c) => C.why?.(c.id) !== 'pipelines');
  const ready = (l) => alive(l) && l.f > l.n;
  const covered = () => {
    if (!started || app.loadMs === undefined || app.bootSide?.holding) return true;
    if (!(Math.hypot(app.frame.eye[0] - lx, app.frame.eye[2] - lz) < JUMP)) return true;
    if (!curtain?.isConnected) curtain = globalThis.document?.querySelector?.('.gc-fade') ?? null;
    // A settle in place or a step through a door also lands, with nothing over the view.
    if (app.landing?.on && (!curtain || curtain.ownerDocument?.querySelector?.('.gct-covering'))) return true;
    return !!curtain && !curtain.hidden && +curtain.style.opacity >= 0.99;
  };
  const seen = (h, wide = 1.3) => {
    if (app.solo?.covered?.() || !h.box) return false;
    if (h.keys.size) { let hidden = true; for (const k of h.keys) if (!H.isHidden(k)) { hidden = false; break; } if (hidden) return false; }
    return inView(app.frame.viewProj, h.box, 3, wide);
  };
  const note = (h, how, a, b, d) => {
    st[how]++;
    if (st.log.length < 200) st.log.push([h.name, how, a?.tier ?? '', b?.tier ?? '', Math.round(d)]);
  };

  const told = !!inner.tellsWrites;
  const saved = keptSwitch({ list, G, H, st, restore, told });
  const paint = (p, near, far, pick) => (pick ? saved.each(p, pick) : saved.paint(p, near, far));
  /** Uploads what is owed before the fade engine looks. */
  const uploaded = () => saved.flush();
  const restorePiece = (p) => (p.c ? paint(p, 0, 0, (k, side) => p.c[k * 2 + side]) : paint(p, p.n, p.f));
  function restore(h) {
    for (const l of h.levels) for (const c of l.cells) for (const p of c.pieces) restorePiece(p);
    for (const c of h.shadows) for (const p of c.pieces) restorePiece(p);
  }
  const readPiece = (p) => {
    const f = p.P.cf;
    p.n = f[8]; p.f = f[9];
    if (p.c) {
      let n = Infinity, e = -Infinity;
      for (let k = 0; k < p.P.nc; k++) {
        const a = f[k * 16 + 8], b = f[k * 16 + 9];
        p.c[k * 2] = a; p.c[k * 2 + 1] = b;
        if (b > a) { if (a < n) n = a; if (b > e) e = b; }
      }
      p.n = e > n ? n : OFF; p.f = e > n ? e : OFF;
    }
  };
  /** `plain`: the switch stayed on h, so the plain bands it read before still hold. */
  function read(h, plain = false) {
    const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    h.top = 0;
    for (const l of h.levels) {
      l.n = OFF; l.f = OFF;
      let n = Infinity, e = -Infinity;
      for (const c of l.cells) for (const p of c.pieces) {
        if (!plain) readPiece(p);
        h.x = p.P.cf[10]; h.z = p.P.cf[11];
        if (p.f > p.n) { if (p.n < n) n = p.n; if (p.f > e) e = p.f; }
        for (let j = 0; j < 3; j++) { b[j] = Math.min(b[j], p.P.lo[j]); b[j + 3] = Math.max(b[j + 3], p.P.hi[j]); }
      }
      if (e > n) { l.n = n; l.f = e; if (e > h.top) h.top = e; }
    }
    if (!plain) for (const c of h.shadows) for (const p of c.pieces) readPiece(p);
    h.box = b[0] <= b[3] ? b : null;
  }

  /** Draws level l over [a, b], keeping the shorter bands of its own clusters. */
  function draw(l, a, b, on) {
    for (const c of l.cells) for (const p of c.pieces) {
      if (p.fresh) { paint(p, OFF, OFF); continue; }
      if (!p.c && !on) { paint(p, a, b); continue; }
      paint(p, 0, 0, (k, side) => {
        if (on && !on(p, k)) return OFF;
        let v = a, w = b;
        if (p.b) {
          if (p.b[k * 2] < l.near - 0.5) v = Math.min(p.b[k * 2], a);
          if (p.b[k * 2 + 1] < l.far - 0.5) w = Math.min(p.b[k * 2 + 1], b);
          if (l.pushed) {
            if (p.b[k * 2] >= l.near - 0.5 && l.near > 0.5) v = Math.max(v, l.pushed);
            if (p.b[k * 2 + 1] >= l.far - 0.5) w = Math.max(w, l.pushed);
          }
        }
        return w > v ? (side ? w : v) : OFF;
      });
    }
  }
  const off = (l) => { for (const c of l.cells) for (const p of c.pieces) paint(p, OFF, OFF); };
  const coverPiece = (p) => (p.fresh ? paint(p, OFF, OFF) : restorePiece(p));
  const coverAt = (h, d) => { for (const l of h.levels) if (d >= l.n && d < l.f) return l; return null; };
  /** The edge of full detail, with what steady-cover.js stretched it by. */
  const edgeOf = (h) => {
    const a = h.levels[0];
    if (!(a.f > a.far + 0.5)) return a.far;
    for (let i = 1; i < h.levels.length; i++) if (h.levels[i].f > h.levels[i].n) return Math.abs(h.levels[i].n - a.f) < 0.5 ? a.f : a.far;
    return a.far;
  };
  const edgeNow = (h) => (h.sw.heldEdge ? Math.max(h.sw.heldEdge.baked, h.sw.heldEdge.kept) : h.sw.edge);
  const stretched = (h) => !!h.sw && edgeNow(h) > h.levels[0].far + 0.5;

  /** The level steady-cover.js and the gap between near and mid ask for. */
  function wanted(h, d) {
    const l = coverAt(h, d), s = h.sw;
    if (!l || !s || (l !== h.levels[0] && l !== h.levels[1])) return l;
    if (s.fine) return h.levels[0];
    return h.levels[1].f > h.levels[1].n ? h.levels[1] : l;
  }
  /** The band steady-cover.js and the gap give l. */
  function settled(h, l) {
    const s = h.sw;
    if (!s) return [l.n, l.f];
    const outer = Math.fround(edgeNow(h) + OUT + 4);
    if (l === h.levels[0]) return s.fine ? [0, outer] : [OFF, OFF];
    if (l === h.levels[1]) return l.f > l.n || !stretched(h) ? [s.fine ? outer : 0, Math.max(l.f, outer)] : [OFF, OFF];
    if (stretched(h) && l.f > l.n && l.n < outer) return l.f > outer ? [outer, l.f] : [OFF, OFF];
    return [l.n, l.f];
  }
  const mayLower = (from, to, d, edge0 = 0) => {
    const K = keeper();
    if (!K?.mayLower || to.k <= from.k) return true;
    const edge = from.far;
    if (d > Math.max(edge, edge0) + HELD) return true;
    for (const c of from.cells) if (K.mayLower(c.id, 'view', to.k) === false) return false;
    return true;
  };
  const redraw = (h) => { if (h.box) G.redraw(h.box.slice(0, 3), h.box.slice(3)); };

  /** While full detail is drawn past its edge, its shadow cell goes along. */
  function shade(h, fine, reach = 0) {
    const s = h.sw, edge = h.levels[0].far;
    for (const c of h.shadows) for (const p of c.pieces) {
      if (fine && (p.f === edge || (stretched(h) && p.f >= edge && p.f <= edgeNow(h) + 0.5)) && !p.c) paint(p, p.n, Math.max(p.f, reach, s ? Math.fround(edgeNow(h) + OUT + 4) : 0));
      else restorePiece(p);
    }
  }

  function show(h) {
    if (!told) { showNow(h); return; }
    saved.hold();
    try { showNow(h); } finally { saved.release(); }
  }
  function showNow(h) {
    for (const l of h.levels) l.pushed = stretched(h) ? edgeNow(h) : 0;
    const w = h.fade;
    if (w) {
      const top = Math.max(h.top, w.top);
      for (const l of h.levels) if (l !== w.from && l !== w.to) off(l);
      if (!w.steps) { draw(w.from, 0, top); draw(w.to, 0, top); } else {
        const k = w.up ? w.k : STEPS - w.k, fine = w.up ? w.to : w.from, coarse = w.up ? w.from : w.to;
        draw(fine, 0, top, (p, j) => p.s[j] < k);
        draw(coarse, 0, top, (p, j) => p.s[j] >= k);
      }
      shade(h, w.to === h.levels[0] || w.from === h.levels[0], top);
      return;
    }
    const s = h.sw, now = h.now;
    for (const l of h.levels) {
      if (s && (l === h.levels[0] || l === h.levels[1] || (stretched(h) && l.f > l.n && l.n < edgeNow(h) + OUT + 4))) { const [a, b] = settled(h, l); draw(l, a, b); } else for (const c of l.cells) for (const p of c.pieces) coverPiece(p);
    }
    shade(h, !!s && s.fine);
    if (!h.owed || !now) return;
    // The level drawn stays until the next fade begins.
    const top = Math.max(h.top, now.far, h.owedTop ?? 0);
    for (const l of h.levels) if (l !== now) off(l);
    draw(now, 0, top);
    shade(h, now === h.levels[0], top);
  }

  const listOf = (l) => {
    const out = [];
    for (const c of l.cells) for (const p of c.pieces) out.push({ piece: p.id, clusters: (p.all ??= Array.from({ length: p.P.nc }, (_, k) => k)), insts: [] });
    return out;
  };
  const fadeOn = () => !!F && !!(app.coverFadeSetup?.st ?? F.stats?.())?.on;

  function stepped(w) {
    const cat = (l) => {
      const ps = l.cells.flatMap((c) => c.pieces), o = new Float32Array(ps.reduce((n, p) => n + p.P.nc * 6, 0));
      let k = 0;
      for (const p of ps) { p.box ??= boxesOf(p.P); o.set(p.box, k); k += p.box.length; }
      return { ps, o };
    };
    w.up = w.to.k < w.from.k;
    const fine = cat(w.up ? w.to : w.from), coarse = cat(w.up ? w.from : w.to);
    const { fs, cs } = steps(fine.o, coarse.o);
    const split = (ps, a) => { let k = 0; for (const p of ps) { p.s = a.subarray(k, k + p.P.nc); k += p.P.nc; } };
    split(fine.ps, fs); split(coarse.ps, cs);
    w.steps = true; w.k = 0; w.t = 0;
  }
  /** Sends a stepped switch back from where it is. */
  function turnBack(h, d) {
    const w = h.fade;
    [w.from, w.to] = [w.to, w.from];
    w.up = !w.up; w.k = STEPS - w.k; w.t = (w.k / STEPS) * SECS; w.age = 0;
    h.now = w.from;
    h.owed = false;
    st.seen++;
    note(h, 'stepped', w.from, w.to, d);
    if (w.k >= STEPS) finish(h, w.to);
  }

  function stop(h) {
    const w = h.fade;
    if (!w) return;
    h.fade = null;
    if (w.id && hands.delete(w.id)) {
      const id = w.id;
      w.id = 0;
      uploaded();
      F.end?.(id);
      for (const e of w.list) if (F.busy(e)) F.cancel(e);
    }
  }
  function finish(h, l) {
    stop(h);
    h.now = l;
    h.owed = false;
    const d = dist(h, app.frame), want = wanted(h, d);
    if (l && want && want !== l && alive(l)) { h.owed = true; h.owedTop = h.top; }
    if (h.sw) h.sw.p = l === h.levels[0] ? 1 : 0;
    if (l && keeper()?.shown) for (const c of l.cells) keeper().shown(c.id);
    show(h);
    redraw(h);
  }
  /** Whether a cluster of l is in sight, as the fade judges it. */
  const sighted = (l) => {
    const m = app.frame.viewProj;
    for (const c of l.cells) for (const p of c.pieces) {
      const { P } = p, f = P.cf;
      for (let k = 0; k < P.nc; k++) {
        const t = k * 16;
        if (!P.rec[t + 5] || (P.rec[t + 13] & 3) === 3 || P.isC?.[k]) continue;
        const r = f[t + 3] / 255, w = P.rec[t + 14];
        if (inSight(m, f[t], f[t + 1], f[t + 2], Math.hypot((w & 255) * r, ((w >> 8) & 255) * r, ((w >> 16) & 255) * r))) return true;
      }
    }
    return false;
  };
  function ended(h, why) {
    const w = h.fade;
    if (!w) return;
    saved.back(h);
    w.id = 0;
    if (why === 'lost' && alive(w.from)) {
      st.lost++;
      if (walled(w.to) && (h.losses = (h.losses ?? 0) + 1) > 2) { h.losses = 0; finish(h, w.to); return; }
      finish(h, w.from);
      return;
    }
    h.losses = 0;
    const blind = why === 'swap' && !w.ran && !sighted(w.to) && !sighted(w.from);
    if (blind) { st.faded--; st.unseen++; }
    if (why === 'swap' && !blind && !w.ran && !covered() && seen(h, 1) && alive(w.from) && alive(w.to)) {
      st.faded--; st.stepped++;
      stepped(w);
      show(h);
      return;
    }
    if (why === 'swap' && w.ran && !covered() && seen(h, 1) && alive(w.from) && alive(w.to) && (w.age ?? 0) < 0.2) {
      st.faded--; st.stepped++;
      stepped(w);
      show(h);
      return;
    }
    finish(h, ready(w.to) ? w.to : alive(w.from) ? w.from : null);
  }
  let heard = F ? hearEnds(F, app.coverFadeSetup, hands, ended) : null;
  const hear = () => { if (!F) return; if (!heard.intact()) heard = hearEnds(F, app.coverFadeSetup, hands, ended); };

  function begin(h, from, to, d) {
    const w = (h.fade = { from, to, id: 0, top: Math.max(h.top, from.far, to.far), steps: false, up: true, k: 0, t: 0, ran: false, parts: parts(from) + parts(to), list: [] });
    h.owed = false;
    st.seen++;
    if (h.sw) { h.sw.p = from === h.levels[0] ? 1 : 0; fadeResume(h.sw); }
    if (fadeOn()) {
      const a = listOf(to), b = listOf(from);
      w.list = [...a, ...b].map((e) => e.piece);
      show(h);
      hear();
      uploaded();
      w.id = F.hand(a, b);
      hands.set(w.id, h);
      note(h, 'faded', from, to, d);
    } else { stepped(w); note(h, 'stepped', from, to, d); }
    show(h);
  }
  const parts = (l) => l.cells.reduce((n, c) => n + c.pieces.length, 0);

  /** Brings the level drawn in line with the one wanted. */
  function follow(h, d, late) {
    const want = wanted(h, d), now = h.now;
    if (h.fade) {
      const w = h.fade;
      if (!ready(w.to) || !alive(w.from) || w.parts !== parts(w.from) + parts(w.to)) {
        st.lost++;
        finish(h, ready(w.to) ? w.to : alive(w.from) ? w.from : null);
      } else if (covered()) { finish(h, w.to); return; }
      else if (!w.ran && want && want.k < w.to.k && walled(want)) finish(h, want);
      else { show(h); return; }
      return follow(h, d, late);
    }
    if (!want || !now || want === now || !alive(now)) {
      h.now = want; h.owed = false;
      if (want && want !== now && keeper()?.shown) for (const c of want.cells) keeper().shown(c.id);
      if (h.sw) h.sw.p = want === h.levels[0] ? 1 : 0;
      show(h);
      return;
    }
    if (covered()) { note(h, 'covered', now, want, d); h.now = want; h.owed = false; if (h.sw) h.sw.p = want === h.levels[0] ? 1 : 0; show(h); return; }
    if (!mayLower(now, want, d, now === h.levels[0] && h.sw ? edgeNow(h) : 0) && ready(now)) {
      if (!h.owed) st.held++;
      h.owed = true; h.owedTop = h.top;
      show(h);
      return;
    }
    if (d > REACH || !seen(h, late ? 1.3 : 1) || !ready(want)) {
      note(h, 'unseen', now, want, d);
      h.now = want; h.owed = false;
      if (h.sw) h.sw.p = want === h.levels[0] ? 1 : 0;
      show(h);
      redraw(h);
      return;
    }
    begin(h, now, want, d);
  }

  function settle(h) {
    const [a, b] = h.levels, d = dist(h, app.frame);
    h.odd = oddLeft(h);
    if (h.odd || !whole(a) || !whole(b)) h.sw = null;
    else if (!h.sw) {
      const edge = edgeOf(h), fine = h.now === a ? d < edge + OUT : h.now === b ? false : d < edge;
      h.sw = { edge: a.far, fine, p: fine ? 1 : 0, ready: true, d, away: 0, late: h.now === b && d < edge };
      if (h.sw.late && covered()) { h.sw.fine = true; h.sw.p = 1; h.sw.late = false; }
    }
    if (h.sw) {
      const held = h.sw.heldEdge, baked = held ? held.baked : h.sw.bakedEdge ?? h.sw.edge;
      if (held) {
        held.baked = a.far;
        held.check = false;
      } else if (baked !== a.far) {
        h.sw.edge = h.sw.edge > baked ? Math.max(h.sw.edge, a.far) : a.far;
        if (h.sw.bakedEdge !== undefined) h.sw.bakedEdge = a.far;
      }
    }
    if (h.sw && covered()) { h.sw.fine = d < edgeNow(h); h.sw.p = h.sw.fine ? 1 : 0; h.sw.late = false; }
    // A kept finest level that can no longer draw gives way at once.
    if (h.sw?.heldEdge?.lost) {
      h.sw.heldEdge.lost = false;
      const to = coverAt(h, d);
      if (d >= edgeNow(h) && to && to !== a && ready(to)) {
        stop(h);
        h.now = to; h.owed = false;
        h.sw.fine = false; h.sw.p = 0; h.sw.late = false;
        redraw(h);
      }
    }
    follow(h, d, true);
    h.edgeWas = h.sw ? edgeNow(h) : 0;
  }

  /** Whether a stepped switch between the two finest levels is under way. */
  const turnable = (h, w) => w.steps && ((w.from === h.levels[0] && w.to === h.levels[1]) || (w.from === h.levels[1] && w.to === h.levels[0]));
  function advanceGap(h, d, dt) {
    const s = h.sw;
    if (dt > 0 && idle === 0) s.away += ((d - s.d) / dt - s.away) * Math.min(1, dt * 5);
    s.d = d;
    if (h.fade && !(turnable(h, h.fade) && ready(h.fade.from) && ready(h.fade.to) && h.fade.parts === parts(h.fade.from) + parts(h.fade.to))) return false;
    const was = s.fine;
    if (d < s.edge ? was : d > s.edge + OUT + 2 && !was) return false;
    if (!was && h.now !== h.levels[1] && h.now !== h.levels[0] && h.levels[1].f > h.levels[1].n) { s.fine = false; return false; }
    const q = { edge: s.edge, fine: was, p: was ? 1 : 0 };
    advance(q, d, s.away, dt, seen(h, 1));
    if (q.fine === was) return false;
    if (was && !mayLower(h.levels[0], h.levels[1], d, s.edge)) return false;
    s.fine = q.fine; s.late = false;
    return true;
  }

  function frame(f) {
    const moved = Math.hypot(f.eye[0] - lx, f.eye[2] - lz), jump = !(moved < JUMP);
    let dt = jump ? 0 : Math.min(0.1, Math.max(0, f.t - lt) || 0);
    // A clock that stands still must not leave a switch half done.
    idle = dt > 0 ? 0 : idle + 1;
    if (idle > 30) dt = SECS;
    lx = f.eye[0]; lz = f.eye[2]; lt = f.t;
    const now = F?.stats?.().frames, g = Math.max(dt, 1 / 240);
    if (hands.size && typeof now === 'number' && now === clock) still += g; else { still = 0; clock = now; }
    for (const h of live) {
      const d = dist(h, f);
      if (jump || (h.fade && covered())) {
        if (h.fade) stop(h);
        if (h.sw) { h.sw.fine = d < h.sw.edge; h.sw.p = h.sw.fine ? 1 : 0; h.sw.away = 0; h.sw.d = d; h.sw.late = false; }
        h.now = wanted(h, d); h.owed = false;
        show(h);
        continue;
      }
      const w = h.fade;
      if (w) {
        w.age = (w.age ?? 0) + g;
        if ((w.age > 11 || (!w.steps && still > 1.5) || (w.steps && w.age > 1.5)) && walled(w.to)) {
          st.lost++;
          finish(h, ready(w.to) ? w.to : alive(w.from) ? w.from : null);
          continue;
        }
        if (h.sw) {
          fadeResume(h.sw);
          const fine = h.sw.fine;
          if (advanceGap(h, d, dt)) {
            if (wanted(h, d) === w.from) {
              turnBack(h, d);
              if (!h.fade) continue;
            } else if (wanted(h, d) !== w.to) h.sw.fine = fine;
          }
        }
        if (w.steps) {
          if (!seen(h)) { finish(h, w.to); continue; }
          w.t += dt;
          const k = Math.max(w.k, Math.min(w.k + MOST, Math.ceil((w.t / SECS) * STEPS - 1e-6)));
          if (w.t > ((k + 1) / STEPS) * SECS) w.t = ((k + 1) / STEPS) * SECS;
          if (k >= STEPS) { finish(h, w.to); continue; }
          if (h.sw && k > 0 && (w.to === h.levels[0] || w.from === h.levels[0])) h.sw.p = (w.to === h.levels[0] ? k : STEPS - k) / STEPS;
          if (k !== w.k) { st.worst = Math.max(st.worst, (k - w.k) / STEPS); w.k = k; show(h); }
        } else if (!F.busy(w.list[0])) { hands.delete(w.id); ended(h, 'done'); }
        continue;
      }
      if (h.sw && h.now === h.levels[1] && climbLate(h.sw, d, dt, GAP) && whole(h.levels[0]) && walled(h.levels[0])) { h.sw.fine = true; h.sw.late = false; h.now = h.levels[0]; h.owed = false; h.sw.p = 1; show(h); continue; }
      if (h.sw) h.sw.p = h.now === h.levels[0] ? 1 : 0;
      const moved2 = h.sw ? advanceGap(h, d, dt) : false;
      if (h.sw) fadeResume(h.sw);
      if (moved2 || h.owed || wanted(h, d) !== h.now) follow(h, d, h.owed);
      else if (h.sw) h.sw.p = h.now === h.levels[0] ? 1 : 0;
    }
    if (dt > 0 && !app.bootSide?.holding) started = true;
  }

  const draw0 = R.frame;
  R.frame = function (enc, f, ...rest) {
    hear();
    ticked = true; missed = 0;
    inner.flush();
    if (changed.size) app.steadyExit.around(idle0, []);
    const t0 = performance.now();
    frame(f);
    const ms = performance.now() - t0;
    st.ms += ms; st.frames++; if (ms > st.maxMs) st.maxMs = ms;
    once.begin();
    let out;
    try { out = draw0.call(this, enc, f, ...rest); } finally { once.end(); }
    if (hands.size) {
      const waiting = F.stats?.().waiting ?? 0;
      if (!waiting) for (const h of hands.values()) h.fade.ran = true;
    }
    return out;
  };

  const idle0 = () => false;
  idle0.tells = true;
  /** Whether settle() would change h although steady-cover.js left it alone. */
  const due = (h, shut) => {
    const s = h.sw, [a, b] = h.levels, whole2 = !oddLeft(h) && whole(a) && whole(b);
    if (!s) return whole2;
    if (!whole2 || edgeNow(h) !== h.edgeWas) return true;
    return shut && s.fine !== dist(h, app.frame) < edgeNow(h);
  };
  const join = (h) => {
    if (joined.has(h) || !live.has(h)) return;
    joined.add(h);
    if (!(lazy && !h.dirty && saved.keptFadeSwitch(h))) restore(h);
    st.restored++;
  };
  /** steady-cover.js is about to draw u. */
  const joining = (u) => {
    if (!joined) return;
    const t0 = performance.now();
    for (const l of u.levels) for (const p of l.parts) { const h = ofPiece.get(p.P.id); if (h) join(h); }
    st.aroundMs += performance.now() - t0;
  };
  const flushing = () => {
    if (!C.settlingLandmarks) return null;
    const names = C.landmarksToSettle();
    if (names.length) C.settlingLandmarks = names;
    return C.settlingLandmarks;
  };
  /** names: the landmarks steady-cover.js will draw. Outside a settle of steady-cover.js and without names, all of them. */
  const around = (go, names = flushing() ?? go.landmarksToSettle?.() ?? null) => {
    hear();
    const t0 = performance.now(), outer = joined, some = (joined = new Set()), outerLazy = lazy;
    const keep = told && go.tells === true && !outer;
    if (!keep) saved.backAll();
    lazy = keep;
    const was = saved.enter(keep);
    if (told) saved.hold();
    st.arounds++;
    try {
      if (!names) for (const h of live) join(h);
      else {
        for (const n of names) { const h = byName.get(n); if (h) join(h); }
        for (const h of changed) join(h);
        const shut = covered();
        for (const h of live) if (!some.has(h) && due(h, shut)) join(h);
      }
      st.aroundMs += performance.now() - t0;
      let out;
      let failed = null;
      try { out = go(); } catch (e) { failed = { e }; } finally { joined = outer; lazy = outerLazy; }
      const t1 = performance.now();
      if (!keep && told) for (const h of some) saved.lost(h);
      for (const h of some) {
        changed.delete(h);
        for (const l of h.levels) for (const c of l.cells) for (const p of c.pieces) p.fresh = false;
        for (const c of h.shadows) for (const p of c.pieces) p.fresh = false;
        const plain = saved.stayed(h);
        if (plain) st.keptFades++;
        read(h, plain);
        h.dirty = false;
        h.stale = false;
        settle(h);
        if (!h.box) live.delete(h);
      }
      st.aroundMs += performance.now() - t1;
      if (failed) throw failed.e;
      return out;
    } finally {
      if (keep) saved.backAll();
      saved.enter(was);
      if (told) saved.release();
    }
  };
  app.steadyExit = {
    stats: () => ({ seen: st.seen, unseen: st.unseen, faded: st.faded, stepped: st.stepped, covered: st.covered, lost: st.lost, held: st.held, arounds: st.arounds, restored: st.restored, keptFades: st.keptFades, aroundMs: +st.aroundMs.toFixed(2), switchWrites: st.writes, switchMs: +(st.ms / Math.max(1, st.frames)).toFixed(4), switchMaxMs: +st.maxMs.toFixed(2), prepMs: 0, worst: st.worst, log: st.log }),
    around,
    joining,
    writes: saved.writes,
    reads: saved.reads,
    tick: (f) => { if (ticked) { ticked = false; return; } if (++missed > 2) { if (changed.size) app.steadyExit.around(idle0, []); frame(f); } },
    state: (name) => byName.get(name)?.sw ?? null,
    drawn: (name) => { const h = byName.get(name); return h ? { now: h.now?.tier ?? null, fading: h.fade ? [h.fade.from.tier, h.fade.to.tier] : null } : null; },
  };

  const run = (c, ...rest) => {
    const cell = c.op === 'cell' || c.op === 'uncell' ? cells.get(c.id) : null;
    if (!cell || cell.h.levels.length < 2) return apply(c, ...rest);
    saved.backAll();
    if (!told) return move(c, cell, rest);
    saved.hold();
    try { return move(c, cell, rest); } finally { saved.release(); }
  };
  function move(c, cell, rest) {
    const h = cell.h, l = cell.l, had = handles[c.id]?.length ?? 0;
    if (l && h.fade && (h.fade.from === l || h.fade.to === l) && c.op === 'uncell') {
      st.lost++;
      finish(h, h.fade.to === l ? h.fade.from : h.fade.to);
    }
    restore(h);
    h.stale = true;
    if (c.op === 'uncell') {
      const out = apply(c, ...rest);
      const odd = cell.pieces.some((p) => p.odd);
      for (const p of cell.pieces) { mine.delete(p.id); ofPiece.delete(p.id); saved.gone(p); }
      saved.lost(h);
      cell.pieces = []; cell.whole = cell.failed = false;
      if (l) {
        if (odd) { l.oddGone = true; if (l.cells.some((c) => c.pieces.length)) edgesLeft(l); }
        if (h.now === l) { h.now = null; h.owed = false; }
        if (h.levels.indexOf(l) < 2) h.sw = null;
      }
      h.dirty = true;
      changed.add(h);
      inner.flush();
      if (h.dirty) {
        h.dirty = false;
        changed.delete(h);
        for (const v of h.levels) for (const e of v.cells) for (const p of e.pieces) p.fresh = false;
        read(h);
        settle(h);
        if (!h.box) live.delete(h);
      }
      h.stale = false;
      return out;
    }
    const out = apply(c, ...rest);
    const hs = handles[c.id] ?? [];
    if (hs.length > had) {
      const id = hs[hs.length - 1], p = fresh.get(id);
      fresh.delete(id);
      if (p) {
        readPiece(p);
        cell.pieces.push(p);
        if (l) { l.near = Math.max(l.near, p.near); l.far = Math.max(l.far, p.far); if (l.oddGone) edgesLeft(l); }
        if (p.odd && l && h.levels.indexOf(l) < 2) h.odd = true;
      } else if (!H.piece(id)) cell.failed = true;
    } else cell.failed = true;
    if (!c.more) cell.whole = true;
    live.add(h);
    changed.add(h);
    // Nothing new is drawn before steady-cover.js has settled it.
    if (!l) for (const p of cell.pieces) p.fresh = false;
    saved.lost(h);
    show(h);
    return out;
  }
  run.failed = apply.failed;
  const again = retrying(cells, run);
  again.failed = run.failed;
  return again;
}
