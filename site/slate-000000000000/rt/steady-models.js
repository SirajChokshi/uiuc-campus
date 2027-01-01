// Models that failed to load or that the renderer refused are asked for again while the player is near them, also
// where only some of their levels are missing. Runs in the coordinator worker beside the roaming governor.
// Only the missing levels are read. The governor decides whether they fit, and nothing that is drawn is let go.

import * as cover from './mqlod-cover.js';
import { INST } from './roam-demand.js';

const LIVE = 2;
/** Milliseconds before the first try and the longest wait, tries of one model, and models tried at once. */
export const FIRST = 2000, LONGEST = 30000, TRIES = 5, FLYING = 6;
/** Tries of a level the host does not have. */
const FINAL = 1;
/** Metres beyond which a missing level waits for the player to come nearer. */
export const NEAR = 250;
/** Milliseconds a model must have been whole before its tries are forgotten, and between looks at waiting models. */
const CALM = 20000, LOOK = 1000;
/** Milliseconds a model must have been away before its tries are forgotten. */
export const ABSENT = 60000;
/** Longest wait between looks at waiting models while the player stands still. */
export const STILL = 4000;
const HOPELESS = /: 4(?!08|29)\d\d$|empty range/, GONE = 'no longer wanted';

export const waitFor = (n) => Math.min(LONGEST, FIRST * 2 ** n);

/** Metres from (x, z) to cell c. The one place that measures it. */
export const cellGap = (c, x, z) => (cover.nearGap ?? cover.gap)(c, x, z);

/** Metres from (x, z) to the nearest use of model m in cell c. */
function useGap(c, m, x, z) {
  const I = c.inst, k = m.id - c.modelBase;
  let d = Infinity;
  if (I) for (let i = 0; i < I.length; i += INST) if (I[i + 4] === k) d = Math.min(d, Math.hypot(I[i] - x, I[i + 2] - z));
  return d < Infinity ? d : cellGap(c, x, z);
}

/**
 * H: { models, texs, active, gov, guess(level), load(level, m, done), texOf(m, mats, into), acquire, release,
 *      emit, eye(), changed(), frozen(), held(), owes(m, k), now?() }
 */
export function modelMend(H) {
  const now = H.now ?? (() => performance.now());
  const owner = new Map(), pieceOf = new WeakMap(), broke = new Map(), live = new Map(), tries = new WeakMap();
  const st = { failed: 0, refused: 0, asked: 0, mended: 0, gaveUp: 0, renewed: 0, waited: 0, owed: 0, timer: 0 };
  let queued = false, timer = 0, due = Infinity, flying = 0, gen = 0, looked = -1e9, still = LOOK, owedGeo = [0, 0, 0, 0];
  const gave = new Set();
  for (const m of H.models) m.levels.forEach((l, k) => owner.set(l, [m, k]));

  function arm(at) {
    if (timer && due <= at) return;
    clearTimeout(timer);
    due = at;
    timer = setTimeout(run, Math.max(0, at - now()));
    timer.unref?.();
    st.timer = 1;
  }
  function disarm() { clearTimeout(timer); timer = 0; due = Infinity; st.timer = 0; }
  const count = () => { st.owed = 0; for (const e of live.values()) if (e.lost.size) st.owed++; };

  const triesOf = (m) => {
    const t = tries.get(m);
    if (t && ((t.whole !== null && now() - t.whole > CALM) || (t.away !== null && now() - t.away >= ABSENT))) {
      tries.delete(m);
      if (t.away !== null) st.renewed++;
      return { n: 0, whole: null, away: null };
    }
    return t ?? { n: 0, whole: null, away: null };
  };
  const leave = (m) => { const t = tries.get(m); if (t) t.away ??= now(); };
  const bound = (e) => ([...e.lost.values()].every((w) => HOPELESS.test(w)) ? FINAL : TRIES);
  const reachOf = (m) => Math.min(NEAR, Math.max(...m.levels.map((l) => l.far)));
  const inUse = (m) => m.state === LIVE && !m.parked && m.refs > 0;

  /** Models that wait look again by themselves, since nothing may be planned while the player stands still. */
  function again() {
    if (H.frozen()) return;
    for (const [m, e] of live) if (e.waiting && inUse(m)) { arm(now() + still); return; }
  }

  function schedule(m, e) {
    const t = triesOf(m);
    if (!e.lost.size) { e.at = 0; e.waiting = false; e.gave = false; gave.delete(m); if (t.n) t.whole ??= now(); count(); return; }
    t.whole = null;
    if (t.n >= bound(e)) {
      if (!e.gave) { e.gave = true; st.gaveUp++; }
      gave.add(m);
      e.at = 0; e.waiting = false; count();
      return;
    }
    e.gave = false; gave.delete(m);
    e.at = now() + waitFor(t.n);
    e.waiting = false;
    count();
    if (!H.frozen()) arm(e.at);
  }

  function drop(m) {
    const e = live.get(m);
    if (!e) return;
    live.delete(m);
    gave.delete(m);
    leave(m);
    if (e.job) cancel(e);
    count();
    if (![...live.values()].some((o) => o.at && !o.waiting)) { disarm(); queued = false; again(); }
  }

  /** Follows models that gave up and stayed loaded, and gives their tries back after a long absence. */
  function follow() {
    if (!gave.size) return;
    const near = nearest(new Set([...gave].map((m) => m.id)));
    for (const m of [...gave]) {
      const e = live.get(m);
      if (!inUse(m) || !(near.get(m.id)?.d <= reachOf(m))) { leave(m); continue; }
      const t = triesOf(m);
      t.away = null;
      if (t.n < bound(e)) schedule(m, e);
    }
  }
  function cancel(e) {
    const j = e.job;
    e.job = null;
    j.dead = true;
    for (const r of j.reads) if (r) r.dead = true;
    for (const t of j.tex) H.release(H.texs[t]);
    j.tex = [];
    flying--;
    owedGeo = owedGeo.map((v, i) => Math.max(0, v - j.geo[i]));
    if (queued) arm(now());
  }

  function nearest(ids) {
    const [x, z] = H.eye(), out = new Map();
    for (const c of H.active) {
      const uses = c.allModels ?? c.models;
      if (c.state !== LIVE || !uses?.length) continue;
      for (const id of uses) {
        if (!ids.has(id)) continue;
        const d = useGap(c, H.models[id], x, z);
        if (!(out.get(id)?.d <= d)) out.set(id, { d, c });
      }
    }
    return out;
  }

  function run() {
    disarm();
    queued = false;
    if (H.frozen()) return;
    const t = now(), list = [], ids = new Set();
    for (const [m, e] of live) {
      if (!e.at || e.job) continue;
      if (e.at > t) { arm(e.at); continue; }
      if (!inUse(m) || H.held() || [...e.lost.keys()].some((k) => H.owes(m, k))) { e.waiting = true; continue; }
      ids.add(m.id);
    }
    const near = ids.size ? nearest(ids) : null;
    for (const id of ids) {
      const m = H.models[id], e = live.get(m), n = near.get(id);
      if (!n || n.d > reachOf(m)) { leave(m); e.waiting = true; continue; }
      triesOf(m).away = null;
      list.push({ m, e, ...n });
    }
    list.sort((a, b) => a.d - b.d);
    let counted = false, began = false;
    for (const { m, e, c } of list) {
      if (flying >= FLYING) { queued = true; break; }
      const ks = [...e.lost.keys()].sort((a, b) => a - b), geo = [0, 0, 0, 0];
      for (const k of ks) (m.levels[k].g ?? H.guess(m.levels[k])).forEach((v, i) => { geo[i] += v; });
      if (!H.gov.modelRoom(c, geo.map((v, i) => v + owedGeo[i]), counted)) {
        counted = true;
        if (!e.waiting) st.waited++;
        e.waiting = true;
        continue;
      }
      counted = began = true;
      e.waiting = false;
      start(m, e, ks, geo);
    }
    again();
    still = began ? LOOK : Math.min(STILL, still * 2);
  }

  function start(m, e, ks, geo) {
    const t = triesOf(m);
    tries.set(m, { n: t.n + 1, whole: null, away: null });
    st.asked++;
    const j = (e.job = { dead: false, reads: [], tex: [], geo });
    flying++;
    owedGeo = owedGeo.map((v, i) => v + geo[i]);
    e.at = 0;
    const got = [];
    let left = ks.length;
    const end = () => {
      if (j.dead) return;
      e.job = null;
      flying--;
      owedGeo = owedGeo.map((v, i) => Math.max(0, v - geo[i]));
      if (got.length) {
        got.sort((a, b) => a[0] - b[0]);
        m.tex = m.tex.concat(j.tex);
        j.tex = [];
        for (const [k, r] of got) { H.gov.modelMend(m, k, r); e.lost.delete(k); e.have.add(k); }
        st.mended += got.length;
        const levels = got.map(([k, r]) => ({ piece: r.parts[0], near: m.levels[k].near, far: m.levels[k].far, k }));
        H.emit({ op: 'boot-levels', id: m.id, matBase: m.matBase, levels, size: levels.reduce((s, l) => s + l.piece.buf.byteLength, 0), tex: m.tex.slice(), mgen: e.gen }, ...levels.map((l) => l.piece.buf));
      }
      schedule(m, e);
      if (queued) arm(now());
      H.changed();
    };
    const landed = () => {
      const have = new Set(m.tex), more = new Set();
      for (const [, r] of got) H.texOf(m, r.mats, more);
      j.tex = [...more].filter((x) => !have.has(x));
      let n = j.tex.length + 1;
      const one = () => { if (!--n) end(); };
      for (const x of j.tex) H.acquire(H.texs[x], -19, one);
      one();
    };
    for (const k of ks) {
      const r = H.load(m.levels[k], m, (r, err) => {
        if (j.dead) return;
        if (r) got.push([k, r]); else e.lost.set(k, String(err ?? 'failed'));
        broke.get(m)?.delete(k);
        if (!--left) landed();
      });
      j.reads.push(r);
    }
  }

  return {
    stats: st,
    /** What a read of a level gave. */
    read(src, r, err, by) {
      const o = owner.get(src);
      if (!o) return;
      const [m, k] = o;
      if (r) {
        pieceOf.set(r.parts[0], k);
        if (r.g) src.g = r.g;
        broke.get(m)?.delete(k);
      } else if (err !== GONE && !by?.ghost && m.refs > 0) {
        if (!broke.has(m)) broke.set(m, new Map());
        broke.get(m).set(k, String(err ?? 'failed'));
      }
    },
    /** Watches what goes to the renderer. */
    sent(cmd) {
      if (cmd.op === 'cell' && !cmd.more && st.owed) { this.planned(); return; }
      if (cmd.op === 'boot-done' && st.owed) { this.planned(true); return; }
      if (cmd.op === 'unmodel') { const m = H.models[cmd.id]; drop(m); broke.delete(m); return; }
      if (cmd.op !== 'model' && cmd.op !== 'boot-levels') return;
      const m = H.models[cmd.id];
      if (cmd.op === 'model') { drop(m); triesOf(m).away = null; live.set(m, { gen: ++gen, have: new Set(), lost: new Map(), at: 0, waiting: false, job: null, gave: false }); }
      const e = live.get(m);
      if (!e) return;
      cmd.mgen = e.gen;
      for (const l of cmd.levels) {
        l.k ??= pieceOf.get(l.piece);
        if (l.k === undefined) continue;
        e.have.add(l.k);
        e.lost.delete(l.k);
      }
      const b = broke.get(m);
      if (b) {
        for (const [k, why] of b) if (!e.have.has(k) && !e.lost.has(k)) { e.lost.set(k, why); st.failed++; }
        broke.delete(m);
        if (!e.job) schedule(m, e);
      } else if (!e.job && !e.lost.size && (e.at || e.gave)) schedule(m, e);
      else if (!e.job && e.waiting) this.planned(true);
    },
    /** Model m is about to be loaded anew. */
    begins(m) { broke.delete(m); },
    /** The renderer refused levels ks of model id. */
    refused(id, g, ks) {
      const m = H.models[id], e = live.get(m);
      if (!e || e.gen !== g) return;
      for (const k of ks) {
        if (!e.have.delete(k)) continue;
        e.lost.set(k, 'refused');
        H.gov.modelLost(m, k);
        st.refused++;
      }
      if (!e.job) schedule(m, e);
    },
    /** Model m was let go or kept for a return. */
    left(m) { if (live.has(m) && !inUse(m)) leave(m); },
    /** Model m is in use again. */
    back(m) {
      const e = live.get(m);
      if (!e || !inUse(m)) return;
      const was = tries.get(m)?.away != null;
      if (!was && !e.waiting) return;
      if (was) {
        const t = triesOf(m);
        t.away = null;
        if (e.gave && t.n < bound(e)) schedule(m, e);
      }
      if (e.waiting && !H.frozen()) { still = LOOK; arm(Math.max(e.at, now())); }
    },
    /** The governor planned: models that waited may be due now. */
    planned(force) {
      if (H.frozen()) return;
      const t = now();
      if (!force && t - looked < LOOK) { for (const [m, e] of live) if (e.waiting && inUse(m)) { arm(looked + LOOK); break; } return; }
      looked = t;
      follow();
      for (const [m, e] of live) if (e.at && !e.job && inUse(m)) arm(Math.max(e.at, t));
    },
    frozen(on) { if (on) disarm(); else this.planned(true); },
  };
}
