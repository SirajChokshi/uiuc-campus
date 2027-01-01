// Planner side of steady-cover-split: which rects each cell is cut along when it is decoded.
//
//   coverPlan((layers, cells) => (id) => rects | { rects, ids, whole, owners, spill, minNear } | null)
// ids is handed back untouched as piece.cover.ids.
// Call coverPlan before the planner's init message, from a module the planner imports.
// The main thread can instead send cfg.coverSplit = { [id]: rects | { rects, ... } }.

let plan = null, of = null, sent = null;
const memo = new Map();
let paving = null;
export const coverStats = { cells: 0, ms: 0, maxMs: 0, failed: 0 };

export function coverPlan(fn) { plan = fn; }

export function coverBegin(layers, cells, cfg) {
  memo.clear();
  sent = cfg?.coverSplit ?? null;
  pavingBegin(layers, cells, cfg);
  try { of = plan ? plan(layers, cells, cfg) : null; } catch (e) { of = null; coverStats.failed++; coverStats.error = String(e?.message ?? e); }
}

/** What the decode worker needs for cell `c`, or null. */
export function coverJob(c) {
  if (!c || c.id === undefined || c.modelBase === undefined || (!of && !sent)) return null;
  if (memo.has(c.id)) return memo.get(c.id);
  let job = null;
  const ahead = paving?.get(c.id);
  try {
    const r = of ? of(c.id) : sent[c.id];
    const o = Array.isArray(r) ? { rects: r } : r;
    if (o && (o.rects?.length || o.owners)) job = { ...o, rects: o.rects ?? [], ...(c.tagged && { tagged: c.tagged }) };
    if (ahead) job = job ? { ...job, paving: ahead } : { paving: ahead, uncut: true };
  } catch (e) { coverStats.failed++; coverStats.error = String(e?.message ?? e); }
  memo.set(c.id, job);
  return job;
}

function pavingBegin(layers, cells, cfg) {
  paving = null;
  if (!cfg?.paving) return;
  paving = new Map();
  sent ??= {};
  let id = 0;
  (layers ?? []).forEach((L, i) => { for (const c of L.cells ?? []) if (c.len > 0) { if (cfg.paving[i] && c.tier !== 'shadow') paving.set(id, cfg.paving[i]); id++; } });
}

/** The tags cell `c` is drawn with. */
export const coverTags = (c) => c.coverTagged ?? c.tagged;

let decoded = null;
/** fn(c, parts) sees every cell decoded. */
export function coverDecoded(fn) { decoded = fn; }

export function coverDone(c, r) {
  c.coverTagged = r.cover?.tagged ?? null; c.coverSeen = r.parts;
  decoded?.(c, r.parts);
  if (r.cover) {
    coverStats.cells++; coverStats.ms += r.cover.ms;
    coverStats.maxMs = Math.max(coverStats.maxMs, r.cover.ms);
  } else if (r.coverError) { coverStats.failed++; coverStats.error = r.coverError; }
}

/** The `cover` of the clusters of `p` that `keep(f, u, o)` accepts, for a stand-in cut out of it. */
export function coverCut(p, keep) {
  const C = p.cover;
  if (!C) return null;
  const n = p.cluster.count, u = new Uint32Array(p.buf, p.cluster.off, n * 12), f = new Float32Array(p.buf, p.cluster.off, n * 12);
  const of = [], from = [];
  for (let k = 0; k < n; k++) {
    if (u[k * 12 + 5] < 3 || !keep(f, u, k * 12)) continue;
    of.push(C.of[k]); from.push(C.from[k]);
  }
  return { of: Int32Array.from(of), from: Int32Array.from(from), ofI: new Int32Array(0), ids: C.ids ?? null };
}
