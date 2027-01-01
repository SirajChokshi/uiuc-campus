// Once a landing is over, the generated buildings beside the player get their finest level before farther scenery.
// The governor ranks them by distance over reach, so a full level just beyond the landing's reach came last.
//   - Nothing is done while a landing waits or the opening load holds.
//   - The nearest walls go first, a few cells at a time. All pieces of a split level go together.
//   - Nearby trees, props and road keep their place ahead. Where near-arrive.js hurries buildings too, these follow
//     its choices and share the reads as it does.
//   - The governor admits and evicts every cell.

import { landMids } from './near-land-mid.js';
import { coverOf, coverReady } from './steady-cover-plan.js';

/** Metres from the walls within which the finest level is hurried. */
export const BESIDE = 75;
/** Cells hurried at once, and in all after one landing. */
export const FLYING = 3, SHARED_FLYING = 2, MOST = 6;
/** Seconds after the landing, and metres from it, after which the governor goes on alone. */
export const LONGEST = 15, LEAVE = 60;
/** Behind landmarks with nothing drawn, and ahead of the governor's own order. */
export const FIRST = -20.39, LAST = -20.34;
/** The same behind the choices of near-arrive.js, inside its shared band. */
export const SHARED = -20.43, SHARED_LAST = -20.405;
/** Metres within which trees, props and road are hurried too, and how many of their cells go first. */
const STREET = 60, AHEAD = 6, IDLE = 0, LOADING = 1, LIVE = 2, FAILED = 3;
const SCENERY = /trees|furn|detail|signs|prop|veg|shrub|plant/;

const square = (c, x, z) => Math.hypot(Math.max(Math.abs(c.x - x) - c.half, 0), Math.max(Math.abs(c.z0 - z) - c.half, 0));

/** `landing()` is the landing of mqlod-land.js. */
export const landAfter = (govern, landing, clock = () => performance.now() / 1000) => (H, B, cfg, opening = () => null) => {
  const I = coverOf();
  if (H.mqkeep || !I || !cfg.homehop?.layers) return govern(H, B, cfg, opening);
  const { cells, texs } = H, prio = new Map(), done = new Set(), got = new Set(), st = { hurried: 0, ready: 0, flying: 0, ids: [], ahead: [], ms: 0 };
  const street = I.cells.filter((c) => !c.shade && !c.layer.owns && (c.layer.ground || SCENERY.test(c.layer.name ?? ''))).map((c) => cells[c.id]).filter(Boolean);
  const X = landMids(I, cells);
  let n = 0, at = null, since = 0, timer = 0, planned = 0, lifted = new Map(), owedAny = false;

  const ready = (c) => c.state === LIVE && coverReady(c.id);
  const live = () => !!at && !H.booting() && !landing()?.on && !opening()?.holding;
  const lift = (c) => {
    const p = prio.get(c);
    if (p !== undefined && p < c.prio && live()) c.prio = p;
  };
  const marked = new Set();
  const mark = (c) => {
    if (G.stats.arrive) return;
    for (const o of [c, ...(c.list ?? []).map((i) => texs[i]), ...(c.tex ?? []).map((i) => texs[i])]) if (o) { o.afterLand = true; marked.add(o); if (o.earlyBy) { o.earlyBy.afterLand = true; marked.add(o.earlyBy); } }
  };
  const views = new WeakMap(), NONE = {};
  function view() {
    const O = opening();
    if (!prio.size || !live()) return O;
    const k = O ?? NONE;
    let v = views.get(k);
    if (!v) {
      v = Object.create(k);
      v.prio = (c) => {
        const a = O?.prio?.(c) ?? null, b = live() ? prio.get(c) : undefined;
        return b === undefined ? a : a === null ? b : Math.min(a, b);
      };
      views.set(k, v);
    }
    return v;
  }
  const again = () => {
    if (timer || !cfg.homehop.plan) return;
    timer = setTimeout(() => { timer = 0; if (!at) return; if (clock() - planned > 0.25) cfg.homehop.plan(); else again(); }, 300);
    timer.unref?.();
  };

  const G = govern({
    ...H,
    start(c) { lift(c); if (prio.has(c)) mark(c); const r = H.start(c); if (prio.has(c)) { lift(c); H.hurry(c); mark(c); } return r; },
    hurry(c) { lift(c); return H.hurry(c); },
  }, B, cfg, view);
  G.stats.after = st;
  const inner = G.nearPrio;
  G.nearPrio = (c) => {
    const a = inner?.(c), b = live() ? prio.get(c) : undefined;
    return a === undefined ? b : b === undefined ? a : Math.min(a, b);
  };
  const { plan, ready: landed } = G;
  G.ready = (c) => { landed(c); if (prio.has(c)) again(); };

  function settle() {
    const now = new Map();
    const mark = (o, p) => { if (o && (o.state === LOADING || o.state === undefined) && !(now.get(o) <= p)) now.set(o, p); };
    for (const [c, p] of prio) {
      if (c.state !== LOADING) continue;
      const q = Math.min(p, c.prio);
      for (const i of c.list ?? []) { mark(texs[i], q); mark(texs[i]?.earlyBy, q); }
      for (const i of c.tex ?? []) mark(texs[i], q);
    }
    for (const o of marked) if (!now.has(o) && !prio.has(o)) { o.afterLand = false; marked.delete(o); }
    for (const [o, p] of lifted) if (o.state !== LIVE && Math.abs(o.prio - p) < 1e-6) {
      const q = now.get(o) ?? -20;
      if (q > o.prio) o.prio = q;
    }
    for (const [o, p] of now) if (o.prio > p) o.prio = p;
    for (const c of prio.keys()) mark(c);
    lifted = now;
  }
  function letGo() {
    for (const [c, p] of prio) if (c.state === LOADING && Math.abs(c.prio - p) < 1e-6) c.prio = -20;
    prio.clear();
    settle();
    at = null;
    st.flying = 0;
    st.ids = [];
    st.ahead = [];
  }

  function choose(x, z) {
    const O = opening(), shared = !!G.stats.arrive, from = shared ? SHARED : FIRST, to = shared ? SHARED_LAST : LAST;
    const list = X.around(x, z).filter(([, d]) => d <= BESIDE).sort((a, b) => a[1] - b[1]);
    prio.clear();
    let flying = 0;
    owedAny = false;
    for (const [b, d] of list) {
      if (b.fine.every(ready)) {
        for (const c of b.fine) if (done.has(c) && !got.has(c)) { got.add(c); st.ready++; }
        continue;
      }
      if (b.fine.some((c) => c.state === FAILED || G.nearYields?.(c) || O?.holds?.(c))) continue;
      if (!b.fine.every((c) => c.state !== IDLE || G.wants(c, x, z))) continue;
      const owed = b.fine.filter((c) => !ready(c) && !prio.has(c));
      if (!owed.length) continue;
      const fresh = owed.filter((c) => !done.has(c));
      if (flying >= (shared ? SHARED_FLYING : FLYING) || (fresh.length && done.size + fresh.length > MOST)) continue;
      const p = from + ((to - from) * d) / BESIDE;
      for (const c of owed) {
        if (!done.has(c)) { done.add(c); st.hurried++; }
        prio.set(c, p);
        if (c.state !== LIVE) flying++;
        owedAny = true;
      }
    }
    st.flying = flying;
    const ids = [...prio.keys()].map((c) => c.id);
    st.ids = ids;
    if (!owedAny || shared) return;
    const near = [];
    for (const c of street) {
      if (c.state === LIVE || c.state === FAILED) continue;
      const d = square(c, x, z);
      if (d <= STREET && G.wants(c, x, z)) near.push([c, d]);
    }
    near.sort((a, b) => a[1] - b[1]);
    const ahead = [];
    near.forEach(([c, d], i) => {
      prio.set(c, (i < AHEAD ? FIRST - 0.03 : LAST + 0.01) + (0.02 * d) / STREET);
      if (i < AHEAD) ahead.push(c.id); else st.ids.push(c.id);
    });
    st.ids = ahead.concat(st.ids);
  }

  G.plan = (px, py, pz, vx, vz, t, o) => {
    const L = landing();
    if (L?.on || H.booting()) { if (at) letGo(); return plan(px, py, pz, vx, vz, t, o); }
    const now = clock();
    if ((L?.st.landings ?? 0) > n) { n = L.st.landings; at = [px, pz]; since = now; done.clear(); got.clear(); }
    if (!at) return plan(px, py, pz, vx, vz, t, o);
    if (now - since > LONGEST || Math.hypot(px - at[0], pz - at[1]) > LEAVE) { letGo(); return plan(px, py, pz, vx, vz, t, o); }
    const t0 = performance.now();
    planned = now;
    const was = new Map(prio);
    choose(px, pz);
    for (const [c, p] of was) if (!prio.has(c) && c.state === LOADING && Math.abs(c.prio - p) < 1e-6) c.prio = -20;
    const t1 = performance.now();
    const r = plan(px, py, pz, vx, vz, t, o);
    const t2 = performance.now();
    for (const c of prio.keys()) if (c.state === LOADING) { lift(c); H.hurry(c); }
    const ahead = [];
    for (const c of H.active) if (c.state !== IDLE && !prio.has(c) && !ready(c) && (c.prio < SHARED || (c.prio < FIRST && !G.stats.arrive) || (c.prio <= -19.97 && G.stats.arrive))) ahead.push(c.id);
    st.ahead = ahead;
    settle();
    if (owedAny) opening()?.escape?.();
    if (owedAny) again(); else letGo();
    st.ms += t1 - t0 + performance.now() - t2;
    return r;
  };
  return G;
};

/** Wraps the governor that `wrap` makes. */
export const afterLandings = (wrap, landing) => (make, ...rest) => wrap(landAfter(make, landing), ...rest);
