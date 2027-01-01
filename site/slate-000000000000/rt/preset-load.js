// What a preset changes in the loader's planner. Runs in the coordinator worker (load-plan.js).
// P: { tex, atlas }, the largest texture class allowed. The fixed scale on level distances is `B.base`
// (app.roam.base), by which roam-plan.js already divides each cell's `ends`.
import { OPEN, SPOT } from './roam-demand.js';

/** Geometry over budget may draw levels in further, but never past this scale in all. */
const MOST = 3;

/** Calls `mark(i)` for each texture of layer L that holds many pictures in one: leaves and shop signs. */
export function atlases(L, mark) {
  (L.textures ?? []).forEach((t, i) => { if ((t.kind ?? 'color') === 'color' && /atlas|^signs\//i.test(t.name ?? '')) mark(i); });
  for (const m of L.materials ?? []) {
    const i = m.tex?.color;
    if (i >= 0 && (m.family === 'foliage' || m.family === 3)) mark(i);
  }
}

/** Lowers the largest class each texture may take. */
export function capTextures(texs, P) {
  for (const t of texs) if (t.cls >= 0) t.cls = Math.min(t.cls, t.atlas ? P.atlas : P.tex);
}

/** Steps the governor may take on top of the fixed scale. */
export const steps = (lods, base) => lods.filter((s) => s === 1 || s * base <= MOST + 1e-6);

/**
 * Reach of a cell under the fixed scale `base` and the governor's `s`. `c.ends` already holds `base`.
 * Before its bands are known, room is left for anchors outside the cell.
 */
export function reachAt(c, s, base) {
  if (c.ends === undefined) return Math.min(c.reach, c.reach / (base * s) + 16);
  return c.ends * base >= OPEN ? c.reach : Math.min(c.reach, c.ends / s + c.past);
}

/**
 * Fits the planner's tables to preset P before the governor is made. Levels appear sooner under `base`, so their
 * textures are wanted from nearer; far edges stay, to be safe. Returns a function that wraps the governor.
 */
export function fitPlan(P, base, texs, tell) {
  capTextures(texs, P);
  if (!(base > 1)) return (gov) => gov;
  for (const t of texs) for (const S of t.spots ?? []) for (let i = 0; i < S.length; i += SPOT) S[i + 6] /= base;
  return (gov) => {
    const { keep, ready } = gov;
    // The main thread counts late arrivals inside the guessed reach. A cell admitted later than that guess, because
    // its bands turned out to reach further, was not late.
    const known = (c) => {
      if (c.ends === undefined || c.presetTold) return;
      c.presetTold = true;
      const r = reachAt(c, 1, base);
      if (r < reachAt({ reach: c.reach }, 1, base)) tell({ op: 'reach', id: c.id, r });
    };
    gov.keep = (c) => { const k = keep(c); known(c); return k; };
    gov.ready = (c) => { ready(c); known(c); };
    return gov;
  };
}
