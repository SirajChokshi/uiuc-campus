// Planner side of the close buildings of the opening load. They load first, stay, and are waited for. After the
// opening load they keep that lead until they are in or the player has left them.
import { CLOSE, bootGap, closePrio, closeWalls, streetPrio } from './near-boot.js';

/** Metres beyond CLOSE that a close building keeps its lead. */
const LEAVE = 10;
const IDLE = 0, LOADING = 1, FAILED = 3;
/** Milliseconds between looks for close cells not started, and looks without progress before those are left to play. */
const LOOK = 250, TRIES = 8;

export function closeBoot(H, lod = 1) {
  let units = [], close = new Map(), street = new Map(), at = null, tries = 0, timer = 0, over = false;
  const st = { cells: 0, ids: [], left: 0, failed: 0, refused: 0 };
  const owed = (c) => c.state === IDLE || c.state === LOADING;

  function choose(x, z) {
    at = [x, z]; tries = 0; over = false;
    close = new Map();
    for (const [c, d] of closeWalls(units, x, z, lod)) if (c.real) close.set(c.real, d);
    street = new Map();
    for (const c of H.cells) { const p = c.sc && streetPrio(c.sc, x, z); if (p !== null) street.set(c, p); }
    st.cells = close.size;
    st.ids = [...close.keys()].map((c) => c.id);
  }
  function follow(x, z) {
    if (!at) return;
    for (const c of close.keys()) if (bootGap(c, x, z) > CLOSE + LEAVE) close.delete(c);
    if (!units.length && ![...close.keys()].some(owed)) close.clear();
    if (!close.size) street.clear();
    st.ids = [...close.keys()].map((c) => c.id);
  }
  const idle = () => {
    let n = 0;
    for (const c of close.keys()) if (c.state === IDLE) n++;
    return n;
  };
  function again() {
    timer = 0;
    const n = idle();
    if (!n) { tries = 0; return; }
    H.plan();
    const left = idle();
    if (left && left >= n) tries++; else tries = 0;
    if (tries >= TRIES) { over = true; st.refused = left; H.changed(); return; }
    if (left) watch();
  }
  function watch() {
    if (timer || over) return;
    timer = setTimeout(again, LOOK);
    timer.unref?.();
  }
  return {
    st,
    init(scene) { units = scene.wallUnits ?? []; },
    choose, follow,
    /** Restores the lead of close cells that the governor ranked again. */
    lift() {
      for (const [c, d] of close) {
        if (c.state !== LOADING || !(c.prio > closePrio(d))) continue;
        c.prio = closePrio(d);
        for (const i of c.tex ?? []) { const t = H.texs[i]; if (t && t.prio > c.prio) t.prio = c.prio; }
      }
    },
    get map() { return close; },
    has: (c) => close.has(c),
    prio(c) {
      if (close.has(c)) return closePrio(close.get(c));
      return street.get(c) ?? null;
    },
    /** Close cells still on their way. */
    left() {
      let n = 0, f = 0;
      for (const c of close.keys()) { if (c.state === LOADING || (c.state === IDLE && !over)) n++; else if (c.state === FAILED) f++; }
      if (idle()) watch();
      st.left = n; st.failed = f;
      return n;
    },
    /** Close cells that will not come before play. */
    gone() { return [...close].filter(([c]) => c.state === FAILED || (over && c.state === IDLE)).map(([c]) => c.id); },
    release() { street = new Map(); },
    /** Rank of each texture of a close building in the fill. */
    textures() {
      const out = new Map();
      for (const [c, d] of close) for (const t of c.tex?.length ? c.tex : c.list ?? []) {
        const r = H.texs[t], k = 100 + d;
        if (r && !(out.get(r) <= k)) out.set(r, k);
      }
      return out;
    },
    end() { units = []; },
  };
}
