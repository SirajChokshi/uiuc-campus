// Cells that failed are tried again while the player stays near them. Runs in the coordinator worker beside the
// roaming governor.
//
// The governor starts only idle cells. A cell whose read or decode failed, or that the renderer found no room for,
// stayed as it was until the player had left. One such cell of the Armory kept all four cells of its near level
// from showing. Here it goes back to idle after a wait that grows with each try, and the governor decides whether
// it fits. After TRIES it stays as it is until the player has left, or, where it was refused, until room has returned.

import * as cover from './mqlod-cover.js';
import { coverOf, coverOnRefused, coverReady, coverRefused } from './steady-cover-plan.js';

const IDLE = 0, LOADING = 1, LIVE = 2, FAILED = 3;
/** Milliseconds before the first retry and the longest wait, retries of one cell, and retries under way at once. */
export const FIRST = 2000, LONGEST = 60000, TRIES = 5, FLYING = 4;
/** Milliseconds between looks at retries under way, and how long one holds its place. */
const LOOK = 250, PLACE = 15000;
/** Milliseconds after which a cell that held counts as recovered. */
export const RECOVERED = 120000;
/** Metres beyond its reach that count as having left a cell, and the longest wait for a landing to end. */
const LEFT = 8, SETTLE = 15000;
/** Retries a refused cell gets once room has returned, and the first and longest wait before it may. */
export const MORE = 2, ROOM_WAIT = 4000, ROOM_LONGEST = 60000;

/** Metres from (x, z) to cell `c`. Every distance here goes through it. */
export const retryGap = (c, x, z) => (cover.nearGap ?? cover.gap)(c, x, z);

export const retryWait = (n) => Math.min(LONGEST, FIRST * 2 ** n);

const bytesOf = (c) => (c.g ? c.g[0] * 32 + c.g[1] * 4 + c.g[2] * 64 + c.g[3] * 64 : c.size ?? 0);
const roomOf = (s, geo, took) => ({ geo, space: s.space ?? 0, reach: s.reach ?? 1, lod: s.lod ?? 1, held: s.held ?? 0, took });

/** Whether the governor has more room now than in `was`, enough for a cell of `bytes`. */
export function roomReturned(was, now, bytes) {
  const need = Math.max(bytes, was.geo * 0.02, 1);
  return was.geo - now.geo >= need || now.space - was.space >= need || now.reach > was.reach || now.lod < was.lod || (was.held > 0 && !now.held) || now.took > was.took;
}

/** K: { plan(), emit }. `opening` gives the staged first load. */
export function steadyRetry(G, H, K, cfg = {}, opening = () => null, clock = () => performance.now()) {
  const st = { failed: 0, refused: 0, retried: 0, recovered: 0, waiting: 0, gaveUp: 0, resumed: 0, timer: false };
  const due = new Map(), tries = new Map(), flying = new Map();
  const margin = cfg.margin ?? 16;
  let timer = 0, timerAt = Infinity, x = 0, z = 0, vx = 0, vz = 0, queued = false, stopped = false, marked = false, settling = -1, took = 0;

  const near = (c) => {
    const edge = c.reach + margin;
    if (retryGap(c, x, z) < edge || opening()?.wants?.(c) || G.landmarkWants?.(c)) return true;
    return (vx !== 0 || vz !== 0) && retryGap(c, x + vx * 3, z + vz * 3) < edge;
  };
  const left = (c) => retryGap(c, x, z) >= c.reach + margin + LEFT && !near(c);
  /** A settle that is under way does not wait for retries. */
  const settles = (now) => {
    if (!H.booting?.()) { settling = -1; return false; }
    if (settling < 0) settling = now;
    return now - settling < SETTLE;
  };
  const broken = (c) => c.state === FAILED || (c.state === LIVE && coverRefused(c.id));
  const whole = (c) => c.state === LIVE && !coverRefused(c.id);
  const stop = () => { clearTimeout(timer); timer = 0; timerAt = Infinity; st.timer = false; };
  const arm = (ms) => {
    if (stopped) return;
    const at = clock() + ms;
    if (timer && timerAt <= at) return;
    clearTimeout(timer);
    timerAt = at; st.timer = true;
    timer = setTimeout(look, Math.max(0, ms));
    timer.unref?.();
  };

  /** Gives back what a refused cell holds. The coarser level is drawn in its place. */
  function drop(c) {
    if (H.stop(c) === false) return;
    c.state = FAILED;
    H.active.add(c);
    K.emit?.({ op: 'cover-fail', id: c.id });
  }
  function started(t) {
    if (!t.sent) return;
    t.sent = false;
    t.n++;
    st.retried++;
  }
  function held(c, t, now) {
    started(t);
    t.cut = false;
    if (!t.ok) { t.ok = now; st.recovered++; }
    if (c.retrying && (!coverOf() || coverReady(c.id))) { c.retrying = false; if (t.refused) took++; }
  }

  /** Retries under way do not count, so that one refused again is not taken for room. */
  function room() {
    let geo = 0;
    for (const c of H.active) {
      if (c.state !== LOADING && c.state !== LIVE) continue;
      const t = tries.get(c);
      if (!t?.refused || t.ok) geo += bytesOf(c);
    }
    return roomOf(G.stats, geo, took);
  }

  function note(c) {
    if (stopped || due.get(c)?.gen === c.gen || !broken(c)) return;
  due.delete(c);
    const refused = c.state === LIVE, now = clock();
    if (!marked && cover.nearGap && K.layers) { marked = true; cover.landingIndex(K.layers, H.cells); }
    flying.delete(c);
    let t = tries.get(c);
    if (t?.ok && now - t.ok > RECOVERED) t = null;
    if (!t) tries.set(c, (t = { n: 0, ok: 0, most: TRIES, rounds: 0, was: null, refused: false, out: false, sent: false, counted: 0, seen: false, cut: false }));
    else if (t.ok) {
      // It was in and was refused after all.
      if (refused) st.recovered--;
      t.ok = 0;
    }
    started(t);
    t.cut = false;
    if (refused) {
      if (!(t.counted & 2)) st.refused++;
      t.counted |= 2;
      if (coverOf()) { drop(c); t.dropped = c.gen; }
    } else {
      if (!(t.counted & 1)) st.failed++;
      t.counted |= 1;
    }
    t.refused = refused;
    if (t.n >= t.most) {
      if (!t.out) { t.out = true; st.gaveUp++; }
      if (refused) {
        t.seen ||= near(c);
        t.was = room();
        t.until = now + Math.min(ROOM_LONGEST, ROOM_WAIT * 2 ** t.rounds);
      }
      return;
    }
    const ms = retryWait(t.rounds ? t.n - t.most + MORE : t.n);
    due.set(c, { at: now + ms, gen: c.gen });
    st.waiting = due.size;
    if (near(c)) { t.seen = true; arm(ms); }
  }

  function look() {
    stop();
    const now = clock();
    let alone = false, next = Infinity;
    for (const [c, at] of flying) {
      const t = tries.get(c);
      if (c.state === LOADING && now - at < PLACE) { alone ||= t.refused; continue; }
      flying.delete(c);
      if (broken(c)) note(c);
      else if (whole(c)) held(c, t, now);
      else t.cut = true;
    }
    const list = [], wait = settles(now);
    for (const [c, d] of due) {
      if (!broken(c) || d.gen !== c.gen) { due.delete(c); continue; }
      if (!near(c)) continue;
      if (d.at <= now && !wait) list.push(c);
    }
    list.sort((a, b) => retryGap(a, x, z) - retryGap(b, x, z) || b.reach - a.reach);
    const sent = [];
    for (const c of list) {
      if (flying.size >= FLYING) break;
      const t = tries.get(c);
      // Refused again, they go one by one.
      if (t.refused && t.n > 0 && alone) continue;
      if (H.stop(c) === false) { due.set(c, { at: now + FIRST, gen: c.gen }); continue; }
      due.delete(c);
      alone ||= t.refused;
      c.retrying = t.sent = t.seen = true;
      flying.set(c, now);
      sent.push(c);
    }
    if (sent.length) {
      K.plan?.();
      for (const c of sent) {
        const t = tries.get(c);
        if (!t || !flying.has(c)) continue;
        // The governor found no room. It starts the cell when it has some.
        if (c.state === IDLE) { flying.delete(c); continue; }
        started(t);
        if (broken(c)) note(c);
        else if (whole(c)) { flying.delete(c); held(c, t, now); }
      }
    }
    st.waiting = due.size;
    if (flying.size) next = LOOK;
    for (const [c, d] of due) if (near(c) && (d.at > now || !flying.size)) next = Math.min(next, Math.max(wait ? LOOK : 0, d.at - now));
    if (next < Infinity) arm(next);
    H.changed?.();
  }

  /** A refused cell whose tries were used up gets a few more once room has returned. */
  function resume(c, t, now) {
    const is = room();
    t.was.geo = Math.max(t.was.geo, is.geo);
    t.was.space = Math.min(t.was.space, is.space);
    t.was.reach = Math.min(t.was.reach, is.reach);
    t.was.lod = Math.max(t.was.lod, is.lod);
    t.was.held = Math.max(t.was.held, is.held);
    if (now < t.until || !near(c) || !roomReturned(t.was, is, bytesOf(c))) return;
    t.was = null; t.out = false; t.rounds++;
    t.most = t.n + MORE;
    st.resumed++;
    due.set(c, { at: now, gen: c.gen });
  }

  /** Forgets what the player left, and wakes what came into reach. */
  function sweep() {
    if (!tries.size) return;
    const now = clock();
    let awake = flying.size > 0;
    for (const [c, t] of tries) {
      if (flying.has(c)) continue;
      if (c.state === IDLE && !near(c)) { tries.delete(c); due.delete(c); c.retrying = false; continue; }
      if (t.seen && broken(c) && left(c)) {
        // Kept by the governor beyond its reach. The next visit starts over.
        t.n = t.rounds = 0; t.most = TRIES; t.was = null; t.out = t.seen = t.sent = false;
        due.set(c, { at: now, gen: c.gen });
      }
      if (whole(c)) {
        if (t.sent || t.cut) held(c, t, now);
        if (c.retrying && (!coverOf() || coverReady(c.id))) { c.retrying = false; if (t.refused) took++; }
        if (t.ok && now - t.ok > RECOVERED) { tries.delete(c); c.retrying = false; }
        continue;
      }
      if (c.state === LOADING) { started(t); continue; }
      if (t.out && t.was && broken(c)) resume(c, t, now);
      if (broken(c) && due.get(c)?.gen !== c.gen && !t.out) note(c);
      const d = due.get(c);
      if (!d) continue;
      if (!broken(c) || d.gen !== c.gen) { due.delete(c); continue; }
      if (near(c)) { awake = t.seen = true; arm(Math.max(0, d.at - now)); }
    }
    st.waiting = due.size;
    if (!awake) stop();
  }

  const { plan, gone } = G;
  G.plan = (px, py, pz, ux, uz, ...rest) => {
    x = px; z = pz; vx = ux ?? 0; vz = uz ?? 0;
    const r = plan(px, py, pz, ux, uz, ...rest);
    sweep();
    return r;
  };
  if (gone) G.gone = (c) => {
    gone(c);
    const gen = c.gen;
    // The loader marks the cell failed right after this.
    queueMicrotask(() => { if (c.gen === gen && c.state === FAILED && tries.get(c)?.dropped !== gen) note(c); });
  };
  coverOnRefused((ids) => {
    let any = false;
    for (const id of ids) {
      const c = H.cells[id];
      if (c?.state !== LIVE || !coverRefused(id)) continue;
      note(c);
      any = true;
    }
    if (any && !queued) { queued = true; queueMicrotask(() => { queued = false; K.plan?.(); H.changed?.(); }); }
  });
  G.stats.retry = st;
  return { stats: st, look, note, stop() { stopped = true; stop(); due.clear(); tries.clear(); flying.clear(); } };
}
