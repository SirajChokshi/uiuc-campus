



import { wallGap } from './near-walls.js';

export const FLYING = 8, EVERY = 100;
const PRIO = -30;
export const LEFT = 60;
const IDLE = 0, LOADING = 1, LIVE = 2;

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
    soon() { if (here()) soon(); },
    lead(later) {
      if (!here()) return;
      for (const t of freed) if (t.kind !== 'color' && copy(t) && !t.mp.busy && !later.includes(t)) later.push(t);
      const mine = new Set(textures());
      const head = later.filter((t) => mine.has(t)), rest = later.filter((t) => !mine.has(t));
      later.splice(0, later.length, ...head, ...rest);
    },
  };
}
