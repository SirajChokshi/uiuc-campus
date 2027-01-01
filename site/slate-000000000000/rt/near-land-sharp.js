// Sharpens the textures of the nearest landmark first (mqlod-land.js).
//
// A lean landing brings small copies of textures and sharpens them once it is over. Here the copies of the nearest
// landmark are handed back to the governor as soon as its finest level is in, colour first, and go on sharpening
// through a capped tail. The landing does not wait for them, and they do not hold back that level. They stop when
// the player leaves.

import { wallGap } from './near-walls.js';

/** Raises under way at once, and milliseconds between looks. */
export const FLYING = 8, EVERY = 100;
/** Priority of those raises, behind the coarse level and beside the nearest detail. */
const PRIO = -30;
/** Metres from its walls beyond which the player has left the landmark. */
export const LEFT = 60;
const IDLE = 0, LOADING = 1, LIVE = 2;

/** The cells of the landmark nearest to (x, z) among `set`, its finest level first. */
export function nearestLandmark(set, x, z) {
  let best = null, d = Infinity;
  for (const c of set) {
    if (c.wallsRank !== 0) continue;
    const w = wallGap(c, x, z);
    if (w < d) { d = w; best = c.walls; }
  }
  if (!best) return [];
  return [...set].filter((c) => c.walls === best && c.wallsRank >= 0 && c.wallsRank < best.levels - 1).sort((a, b) => a.wallsRank - b.wallsRank);
}

/** K: { soft, back(t), uses(), waits() }. `back` returns a copy left behind to the usual raises. `soft` holds the copies that the landing keeps small. */
export function sharpFirst(H, K) {
  let cells = [], timer = 0, flying = 0, owed = false, away = LEFT;
  const tried = new Set(), hurried = new Map(), freed = new Set();
  const copy = (t) => t.state === LIVE && t.lsoft && t.raw === undefined;
  function textures() {
    const out = new Set(), uses = K.uses();
    for (const c of cells) {
      for (const g of c.tex ?? []) out.add(H.texs[g]);
      for (const g of c.list ?? []) out.add(H.texs[g]);
      for (const r of uses?.(c) ?? []) if (r.type === 'tex') out.add(r);
    }
    return [...out].filter(copy).sort((a, b) => (b.kind === 'color') - (a.kind === 'color'));
  }
  const fineOwed = () => cells.some((c) => c.wallsRank === 0 && (c.state === LOADING || (c.state === IDLE && K.waits(c))));
  function clear() {
    clearTimeout(timer);
    timer = 0; cells = []; owed = false;
    for (const [t, was] of hurried) if (t.prio === PRIO) t.prio = was;
    for (const t of freed) if (t.kind !== 'color' && copy(t)) K.back?.(t);
    tried.clear(); hurried.clear(); freed.clear();
  }
  /** Whether the player is still beside the landmark. */
  function here() {
    if (!cells.length) return false;
    const [x, z] = H.eye();
    if (wallGap(cells[0], x, z) <= away) return true;
    clear();
    return false;
  }
  function look() {
    timer = 0;
    if (!here() || !H.gov?.refresh) return;
    const list = textures();
    if (!list.length) return;
    if (fineOwed()) {
      if (cells.some((c) => c.wallsRank === 0 && c.state === LOADING)) soon();
      return;
    }
    let now = false;
    for (const t of list) {
      if (K.soft.delete(t)) { H.opening()?.land?.low(t); freed.add(t); now = true; }
      if (t.prio > PRIO) { hurried.set(t, t.prio); t.prio = PRIO; }
    }
    if (now || owed) { owed = false; H.gov.refresh(); }
    for (const t of list) {
      if (flying >= FLYING) break;
      if (t.mp.busy || tried.has(t) || !copy(t)) continue;
      // The governor kept it at the smallest class. Its original still replaces the copy.
      if (!cells.some((c) => c.state === LIVE && c.tex?.includes(t.id))) continue;
      tried.add(t);
      t.mp.busy = true; flying++;
      H.reload(t, () => { flying--; t.mp.busy = false; if (t.state === LIVE) H.gov.settle(t); if (copy(t) && t.kind !== 'color') K.back?.(t); soon(); H.changed(); });
    }
    if (list.some((t) => !tried.has(t)) && cells.some((c) => c.state === LOADING)) soon();
  }
  function soon() {
    if (timer || !cells.length) return;
    timer = setTimeout(look, EVERY);
    timer.unref?.();
  }
  return {
    set(list, x, z) {
      clear();
      cells = list;
      if (!cells.length) return;
      away = Math.max(LEFT, wallGap(cells[0], x, z) + LEFT / 2);
      owed = true;
      soon();
    },
    clear,
    /** A copy arrived or a cell of the landing was planned. */
    soon() { if (here()) soon(); },
    /** Puts the nearest landmark's copies at the head of `later`. */
    lead(later) {
      if (!here()) return;
      for (const t of freed) if (t.kind !== 'color' && copy(t) && !t.mp.busy && !later.includes(t)) later.push(t);
      const mine = new Set(textures());
      const head = later.filter((t) => mine.has(t)), rest = later.filter((t) => !mine.has(t));
      later.splice(0, later.length, ...head, ...rest);
    },
  };
}
