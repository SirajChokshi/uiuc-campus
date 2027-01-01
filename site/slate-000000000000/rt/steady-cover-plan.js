// Planner side of the rule that nothing is hidden until its replacement is ready.
// It knows which cells are ready, cuts coarse cells along finer ones and keeps the last ready level of every place
// when the engine evicts.
import { coverIndex, lastReady } from './steady-cover-index.js';
import { coverPlan } from './steady-cover-split-plan.js';

const LIVE = 2;
let I = null, ready = null, gen = null;
const st = { kept: 0 };

export function coverBegin(layers, on) {
  I = on ? coverIndex(layers) : null;
  ready = I && new Uint8Array(I.cells.length);
  gen = I && new Uint32Array(I.cells.length);
  st.kept = 0;
  coverPlan(I ? () => (id) => I.split(id) : null);
}

export const coverOf = () => I;
export const coverStats = () => ({ kept: st.kept });

/** The number of the load of cell `id` the planner sends now. */
export const coverGen = (id) => gen[id];

/**
 * m: { ready: [id, gen, ...], gone: [id, gen, ...] } from the main thread.
 * Only the main thread knows what is on the GPU. An answer about an earlier load of the cell is ignored.
 */
export function coverTold(m) {
  if (!ready) return;
  const r = m.ready ?? [], g = m.gone ?? [];
  for (let i = 0; i < r.length; i += 2) if (gen[r[i]] === r[i + 1]) ready[r[i]] = 1;
  for (let i = 0; i < g.length; i += 2) if (gen[g[i]] === g[i + 1]) ready[g[i]] = 0;
}

export function coverGone(id) { if (ready) { ready[id] = 0; gen[id]++; } }

/** Whether cell `id` is ready to draw. */
export const coverReady = (id) => !!ready?.[id];

/**
 * Whether evicting `id` would leave a place in reach with no ready level.
 * live(id): whether the planner holds it. inReach(id): whether it would be drawn.
 */
export function coverLast(id, live, inReach) {
  return !!I && lastReady(I, id, (k) => live(k) && ready[k] === 1, inReach);
}

/** Wraps the eviction of the governor. `eye` gives [x, z], `reach` the reach of a cell. */
export function coverGuard(cells, stop, eye, reach) {
  if (!I) return stop;
  const live = (k) => cells[k]?.state === LIVE;
  const inReach = (k) => {
    const c = cells[k], e = eye();
    const dx = Math.max(Math.abs(e[0] - c.x) - c.half, 0), dz = Math.max(Math.abs(e[1] - c.z0) - c.half, 0);
    return Math.hypot(dx, dz) < reach(c);
  };
  const guard = (c) => {
    if (c.state === LIVE && coverLast(c.id, live, inReach)) {
      st.kept++;
      return false;
    }
    stop(c);
    return true;
  };
  return guard;
}
