// Spatial indexes for the roaming planner (roam-plan.js), so that a plan looks only at what lies near the eye.

const IDLE = 0;
/** Furthest the planner looks ahead, and how far the eye may move before the candidates are gathered again. */
const AHEAD = 400, DRIFT = 128;
/** Below this many cells a plain scan is as good. */
const FEW = 2048;

/**
 * Returns (x, z, opening) => the cells a plan at (x, z) must look at, in their original order: every cell that
 * may come into reach, every cell not idle, and every cell an opening load may want.
 */
export function nearby(cells, active, margin) {
  if (cells.length < FEW) return () => cells;
  const n = cells.length, X = new Float64Array(n), Z = new Float64Array(n), E = new Float64Array(n);
  cells.forEach((c, i) => { X[i] = c.x; Z[i] = c.z0; E[i] = c.half + c.reach + margin + AHEAD + DRIFT + 1; c.slot = i; });
  const mark = new Uint8Array(n), ids = new Int32Array(n);
  const extra = [];
  let ax = NaN, az = NaN, base = [], list = [], held = null;

  function gather(x, z) {
    for (let k = 0; k < base.length; k++) mark[base[k]] = 0;
    base = []; ax = x; az = z;
    for (let i = 0; i < n; i++) if (Math.abs(x - X[i]) < E[i] && Math.abs(z - Z[i]) < E[i]) { base.push(i); mark[i] = 1; }
    list = base.map((i) => cells[i]); held = null;
  }
  return (x, z, O) => {
    if (!(Math.abs(x - ax) < DRIFT && Math.abs(z - az) < DRIFT)) gather(x, z);
    extra.length = 0;
    for (const c of active) if (c.slot !== undefined && !mark[c.slot] && c.state !== IDLE) extra.push(c.slot);
    // Only a holding opening load wants cells beyond their reach.
    if (O?.holding) for (let i = 0; i < n; i++) if (!mark[i] && cells[i].state === IDLE && O.wants?.(cells[i])) extra.push(i);
    if (!extra.length) return list;
    const key = extra.join();
    if (held?.key === key) return held.list;
    ids.set(base); ids.set(extra, base.length);
    const all = ids.subarray(0, base.length + extra.length).sort();
    held = { key, list: Array.from(all, (i) => cells[i]) };
    return held.list;
  };
}

/**
 * The models and textures that may be held, so that counting skips the rest of the map. `note(r)` must hear of
 * every resource before it is acquired. Without `on` every resource is visited.
 */
export function heldSet(models, texs, on) {
  if (!on) return { note() {}, mark() {}, models: () => models, texs: () => texs };
  const M = [], T = [];
  const add = (list, r) => { if (!r.noted) { r.noted = true; list.push(r); } };
  const prune = (list, keep) => {
    let w = 0;
    for (let i = 0; i < list.length; i++) { const r = list[i]; if (keep(r)) list[w++] = r; else r.noted = false; }
    list.length = w;
    return list;
  };
  return {
    note(r) { add(r.type === 'tex' ? T : M, r); },
    mark(m) { add(M, m); },
    // A model let go is visited once more, which clears `m.in`.
    models: () => prune(M, (m) => m.refs > 0 || m.in),
    texs: () => prune(T, (t) => t.refs > 0 || t.state === 1),
  };
}
