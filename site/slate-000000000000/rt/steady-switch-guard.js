// Ends level switches of buildings that stopped moving on, so that a coarser level never stays over a finer one
// that is ready.

/** Seconds a handover may take: the wait for a pipeline, the wait for a fade and the fade itself, with room. */
export const MOST = 11;
/** Seconds without a step of the handover clock before it counts as stopped. */
export const STALL = 1.5;
/** Seconds between looks at the buildings around. */
export const LOOK = 0.5;
/** Metres around the eye that are looked at. */
export const AROUND = 400;
/** Seconds a landmark may stay on its coarser level inside the edge of a ready finer one. */
export const CLIMB = 1.5;
/** Buildings looked at in one turn. */
export const TURN = 40;
/** Seconds left to another fix that ends lost handovers of buildings. */
const LEAVE = 4;
const CRAWL = 1 / 240;

/** Time of a frame for the guard. A clock that stands or crawls still counts. */
export const guardStep = (dt) => (dt > CRAWL ? Math.min(dt, 0.1) : CRAWL);

/** Whether level a is finer than level b. */
export function finer(a, b) {
  if (!a || a === b) return false;
  if (!b) return true;
  if (!!a.stand !== !!b.stand) return !a.stand;
  if (a.rank >= 0 && b.rank >= 0 && a.rank !== b.rank) return a.rank < b.rank;
  return a.near < b.near - 0.5 || (Math.abs(a.near - b.near) <= 0.5 && a.far < b.far - 0.5);
}

export const building = (u) => u.kind === 'owner' || u.owner?.kind === 'owner';

/** 'wait' before handover id runs, 'run' while it fades, '' once it ended, null where that is not known. */
export const phaseOf = (F, id) => F?.guardPhase?.(id) ?? null;

/**
 * Watches the handovers of steady-cover.js. Only those in `hands` are its own.
 * K: { fade(), hands, end(u, id), due(u), dist(u), safe(u), restore(u, id) }
 */
export function handoverGuard(K) {
  const live = new Map(), st = { lost: 0, stalled: 0, long: 0, passed: 0, jumped: 0, drawn: 0, given: 0, faults: 0, kept: 0 };
  let clock = -1, still = 0;
  const busy = (F, l) => {
    if (!l) return false;
    for (const p of l.parts) if (F.busy(p.P.id)) return true;
    return false;
  };
  const stop = (u, id, why, left = false) => {
    if (u.fade.held && K.alone) {
      if (!K.alone(u)) { st.kept++; return false; }
      live.delete(u);
      st[why]++;
      K.leave(u, id);
      return false;
    }
    // The level drawn stays while ending would leave a building without walls.
    if (K.safe && !K.safe(u, id)) { st.kept++; return false; }
    if (left) return false;
    for (const v of K.hands.get(u.fade.id) ?? []) live.delete(v);
    live.delete(u);
    st[why]++;
    K.end(u, id, why === 'stalled' || why === 'long');
    return true;
  };
  return {
    st,
    saw(u, f) {
      if (building(u) && live.get(u)?.f !== f && K.hands.has(f.id)) live.set(u, { f, t: 0, lost: 0 });
    },
    /** Handover of u ended. */
    ended(u) {
      const w = live.get(u);
      if (!w || u.fade) return;
      u.fade = w.f;
      if (K.drawnKept(u, w.f)) { K.restore(u, w.f.id, true); w.f.held = true; } else u.fade = null;
    },
    /** Puts back handovers that ended while their due level could not draw. */
    keepDrawn() {
      for (const [u, w] of live) {
        if (u.fade === w.f && w.f.held) {
          if (!K.hands.get(w.f.id)?.includes(u)) K.restore(u, w.f.id);
          continue;
        }
        if (u.fade) continue;
        u.fade = w.f;
        if (K.drawnKept(u, w.f)) { K.restore(u, w.f.id); w.f.held = true; } else u.fade = null;
      }
    },
    /** Puts back a lost handover that another fix ended while its finer level could not draw. */
    keep() {
      this.keepDrawn();
      for (const [u, w] of live) {
        if (u.fade || !w.kept) continue;
        const f = w.f;
        if (!u.levels.includes(f.to) || !u.levels.includes(f.from) || !f.from.ready || !f.to.ready || f.to.band === null) continue;
        u.fade = f;
        if (K.safe(u, w.id)) { u.fade = null; continue; }
        K.restore(u, w.id);
        st.kept++;
      }
    },
    frame(dt, jump) {
      const hands = K.hands;
      this.keepDrawn();
      if (!hands.size) { live.clear(); still = 0; clock = -1; return; }
      const F = K.fade(), s = guardStep(dt), now = F?.stats?.().frames;
      if (typeof now === 'number') {
        if (now !== clock) { clock = now; still = 0; } else still += s;
      }
      for (const [id, us] of hands) {
        let any = false;
        for (const u of us) {
          const f = u.fade;
          if (!f || f.id !== id) continue;
          any = true;
          if (!building(u)) continue;
          let w = live.get(u);
          if (!w || w.f !== f) live.set(u, (w = { f, t: 0, lost: 0 }));
          else w.t += s;
          const phase = phaseOf(F, id);
          if (phase === 'run') f.ran = true;
          if (phase === 'run' && K.follow) K.follow(u);
          const lost = !!f.held || (phase !== null ? !phase : F?.has ? !F.has(id) : !!F?.busy && !busy(F, f.to) && !busy(F, f.from));
          if (f.held) { stop(u, id, 'lost'); if (u.fade === f) any = true; continue; }
          if (!lost && K.hold?.(u, id)) continue;
          if (lost) {
            w.lost += s;
            w.kept = !K.safe(u, id);
            w.id = id;
            if (stop(u, id, 'lost', !f.held && !!F?.has && u.kind === 'owner' && w.lost <= LEAVE)) break;
            continue;
          }
          w.lost = 0;
          w.kept = false;
          if (jump && f.to.ready && stop(u, id, 'jumped')) break;
          if (still > STALL) { if (stop(u, id, 'stalled')) break; continue; }
          if (w.t > MOST) { if (stop(u, id, 'long')) break; continue; }
          if (phase === 'run') continue;
          const d = K.dist(u), due = K.due(u, d);
          if (!due || due === f.to) continue;
          // Another fix ends waiting handovers that were walked past.
          if (F?.waits && due !== f.from) continue;
          const b = f.to.band;
          if ((finer(due, f.to) || (phase === 'wait' && (!b || d < b[0] || d >= b[1]))) && stop(u, id, 'passed')) break;
        }
        if (!any) hands.delete(id);
      }
      for (const [u, w] of live) if (u.fade !== w.f) live.delete(u);
    },
  };
}

/** Gives a ready finer level of a building its own band back where a coarser level was drawn over it. */
export function giveBack(ls, bands, k = 1, kept = null) {
  let n = 0;
  const order = ls.map((_, i) => i).sort((a, b) => ls[a].rank - ls[b].rank);
  for (const i of order) {
    const f = ls[i];
    if (!f.ready || f.stand || f.rank < 0 || !(f.far > f.near)) continue;
    if (kept && hiddenAt(f, f.near * k, kept, [f.near * k, f.far * k])) continue;
    const near = f.near * k, far = f.far < 1e8 ? f.far * k : f.far;
    for (let j = 0; j < ls.length; j++) {
      const c = ls[j], b = bands[j];
      if (!b || c.stand || c.rank <= f.rank || b[0] >= far - 0.5 || b[0] < near - 0.5) continue;
      const a = bands[i], from = Math.max(near, b[0]);
      bands[i] = a ? [Math.min(a[0], from), Math.max(a[1], far)] : [from, far];
      bands[j] = b[1] > far + 0.5 ? [far, b[1]] : null;
      n++;
    }
  }
  return n;
}

/** Whether a switch of a landmark has stayed coarser than due for too long. */
export function climbLate(s, d, dt, gap) {
  if (!(d < s.edge - gap) || s.p >= 1) { s.held = 0; return false; }
  s.held = (s.held ?? 0) + guardStep(dt);
  if (s.held <= CLIMB) return false;
  s.held = 0;
  return true;
}

/** Whether the pipelines of every surface of these clusters can draw. The same rule as steady-cover-fade.js. */
export function solidClusters(app, recs) {
  const S = app.coverFadeSetup, G = S?.R;
  if (!S?.st?.on || !G?.pipes) return true;
  const [opaque, cut, fade, blend] = G.pipes(), fast = S.E?.fast, seen = new Set();
  for (const [info, mat] of recs) {
    const pass = info & 3;
    if (pass === 3) continue;
    const k = mat * 128 + pass * 32 + (info >>> 24);
    if (seen.has(k)) continue;
    seen.add(k);
    if (pass === 2) { if (!blend) return false; continue; }
    if (pass === 1) {
      if ((fast?.fadeOf ? fast.fadeOf(mat, 1, cut, fade) : cut ? 2 : 1) === 1) return false;
      continue;
    }
    if (!(fast?.solidOf ? fast.solidOf(mat, (info >>> 24) - 1, opaque) : opaque)) return false;
  }
  return true;
}

/** Whether piece `id` can draw the clusters `ks` now. */
export function solidPiece(app, id, ks) {
  const S = app.coverFadeSetup, r = S?.recs?.get(id);
  if (!r) return true;
  const P = S.R?.kept?.(id);
  return solidClusters(app, (function* () { for (let j = 0; j < ks.length; j++) if (!P?.isC?.[ks[j]]) yield [r.info[ks[j]], r.mat[ks[j]]]; })());
}

/** Whether level l of steady-cover.js can draw now. */
export function solidLevel(app, l) {
  const S = app.coverFadeSetup, G = S?.R;
  if (!S?.st?.on || !G?.pipes) return true;
  for (const p of l.parts) {
    if (!p.inst) { if (!solidPiece(app, p.P.id, p.k)) return false; continue; }
    const M = G.models?.get(l.model);
    if (!M) return false;
    for (const m of M.levels) {
      const r = S.recs.get(m.id);
      if (!r && S.recs) return false;
      if (r && !solidClusters(app, (function* () { for (let j = 0; j < r.info.length; j++) yield [r.info[j], r.mat[j]]; })())) return false;
    }
  }
  return true;
}

const NONE = 0xffffffff;
const offC = (P, k) => !!P.isC?.[k] || (!!P.rec && (!P.rec[k * 16 + 5] || (P.rec[k * 16 + 13] & 3) === 3));
const offI = (P, k) => !!P.isI?.[k] || P.iout?.[k * 16 + 12] === NONE;

/** Whether cluster j of part p is drawn at d with level l over `band`. */
function inBand(l, p, j, d, band) {
  let a = band[0], b = band[1];
  if (!l.stand) {
    if (p.b[j * 2] < l.near - 0.5) a = Math.min(p.b[j * 2], a);
    if (p.b[j * 2 + 1] < l.far - 0.5) b = Math.min(p.b[j * 2 + 1], b);
    if (l.pushed && p.b[j * 2] >= l.pushedFrom - 0.5) a = Math.max(a, l.pushed);
    if (l.pushed && p.b[j * 2 + 1] >= l.pushedFrom - 0.5) b = Math.max(b, l.pushed);
  }
  return b > a && d >= a && d < b;
}

/** Whether the bands of level l draw a visible cluster at d. `kept(id)`: the records of a piece, to skip what is hidden. */
export function drawsAt(l, d, kept = null, band = l.band, lo = 0, hi = 1e30) {
  if (!band || d < lo || d >= hi) return false;
  for (const p of l.parts) {
    const P = kept?.(p.P.id) ?? null;
    if (p.inst) {
      if (!(d >= band[0] && d < band[1])) continue;
      if (!P) return true;
      for (let j = 0; j < p.k.length; j++) if (!offI(P, p.k[j])) return true;
      continue;
    }
    for (let j = 0; j < p.k.length; j++) {
      if (!inBand(l, p, j, d, band)) continue;
      if (P) {
        const k = p.k[j];
        if (offC(P, k) || (P.info && (P.info[k] & 3) === 3) || P.count?.[k] === 0) continue;
      }
      return true;
    }
  }
  return false;
}

/** Whether level l would draw at d and everything it would draw there is hidden. */
export function hiddenAt(l, d, kept, band = l.band) {
  if (!band || !kept) return false;
  let any = false;
  for (const p of l.parts) {
    const P = kept(p.P.id);
    if (!P) continue;
    for (let j = 0; j < p.k.length; j++) {
      const k = p.k[j];
      if (p.inst) {
        if (!(d >= band[0] && d < band[1])) break;
        if (P.iu?.[k * 16 + 12] === NONE) continue;
        if (!offI(P, k)) return false;
      } else {
        if ((P.info && (P.info[k] & 3) === 3) || P.count?.[k] === 0 || !inBand(l, p, j, d, band)) continue;
        if (!offC(P, k)) return false;
      }
      any = true;
    }
  }
  return any;
}

/** Whether level l has nothing that could be seen, as a shadow cell. */
export function shadeOnly(l, kept) {
  if (!kept) return false;
  for (const p of l.parts) {
    const P = kept(p.P.id);
    if (!P || p.inst) return false;
    for (let j = 0; j < p.k.length; j++) if ((P.info[p.k[j]] & 3) !== 3 && P.count?.[p.k[j]] !== 0) return false;
  }
  return true;
}

/** Whether a model of level l has a level of its own at d. */
export function modelAt(app, l, d) {
  if (!(l.model >= 0) || !l.parts.some((p) => p.inst)) return true;
  const M = app.coverFadeSetup?.R?.models?.get(l.model);
  if (!M?.levels) return true;
  return M.levels.some((m) => d >= m.near && d < m.far);
}
