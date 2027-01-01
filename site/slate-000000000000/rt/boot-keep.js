// What stays of the opening load in play, beside the roaming governor: reads while moving take in the
// dependencies of cells on their way and neighbouring ranges of cells about to come into reach.

const IDLE = 0, LOADING = 1, LIVE = 2, FAILED = 3;
/** Marks an index entry that holds a texture's original bytes. */
export const SAME = 4;

/** Seconds and metres looked ahead for reads that may join a batch. */
const LOOK = 10, FURTHEST = 240, AROUND = 24;
/** Ranges up to this size stay in memory after their span goes; larger ones only until read. */
const TINY = 48 * 1024, SPARE = 1024 * 1024;

/**
 * Returns soon(), the reads about to follow, and near(f, lo, hi, pressure, has): the span extended over neighbouring ranges of cells about to come into
 * reach, as far as enough of the added bytes are such ranges.
 */
export function lookahead(H, scene, I) {
  /** Live textures still showing their coarse copy: raising one reads its original. */
  const low = new Set();
  const by = new Map(), seen = new Map(), deps = new Map();
  let into = null;
  const note = (src, r) => { if (src?.len > 0) { into.push([src, r]); const e = seen.get(`${src.f}:${src.off}`); if (e) e.r = r; } };
  const add = (src, c) => {
    if (!(src?.len > 0)) return;
    const k = `${src.f}:${src.off}`;
    let e = seen.get(k);
    if (!e) { seen.set(k, (e = { off: src.off, len: src.len, cs: [] })); (by.get(src.f) ?? by.set(src.f, []).get(src.f)).push(e); }
    if (e.cs.length < 6) e.cs.push(c);
  };
  const tex = (g, c) => { const t = H.texs[g]; if (t) { add(t.bsame ?? t, c); note(t.bsame ?? t, t); } };
  for (const sc of scene.cells) {
    const c = sc.real;
    deps.set(c, (into = []));
    add(c, c);
    for (const g of c.list) tex(g, c);
    if (sc.s?.m) for (const g of H.texOf(c, sc.s.m, new Set())) tex(g, c);
    const a = sc.s?.i ?? [], ms = new Set();
    for (let i = 0; i < a.length; i += I) if (a[i] < c.nModel) ms.add(c.modelBase + a[i]);
    for (const id of ms) for (const [k, l] of H.models[id].levels.entries()) {
      add(l, c); note(l, H.models[id]);
      const m = H.models[id].sc?.levels[k]?.s?.[8];
      if (m) for (const g of H.texOf(H.models[id], m, new Set())) tex(g, c);
    }
  }
  for (const c of deps.keys()) { const e = seen.get(`${c.f}:${c.off}`); if (e) e.cell = true; }
  seen.clear();
  for (const l of by.values()) l.sort((a, b) => a.off - b.off);

  const unread = (t) => !t.early && !H.cached(t);
  /** What cells on their way and queued raises will read next. */
  const soon = () => {
    const out = [];
    for (const c of H.active) if (c.state === LOADING && deps.has(c)) for (const [src, r] of deps.get(c)) {
      if (r.state === LIVE || r.state === FAILED) continue;
      if (r.type === 'tex' ? r.state === IDLE && unread(r) : r.state === IDLE) out.push({ src, owner: c });
    }
    for (const t of H.texs) if (t.mp?.busy && t.state === LIVE && unread(t)) out.push({ src: t.bsame ?? t, owner: t });
    return out;
  };
  const near = (f, lo, hi, pressure, has) => {
    const l = by.get(f);
    if (!l) return [lo, hi];
    const [x, z] = H.eye(), reach = 128 * 1024 * (1 + pressure), dense = 0.6 - 0.2 * pressure, soon = 16 + 100;
    const wanted = (e) => !has(e.off, e.len) && e.cs.some((c) => c.state === IDLE && Math.hypot(Math.max(Math.abs(x - c.x) - c.half, 0), Math.max(Math.abs(z - c.z0) - c.half, 0)) < c.reach + soon);
    let i = 0, j = l.length;
    while (i < j) { const m = (i + j) >> 1; if (l[m].off < lo) i = m + 1; else j = m; }
    let a = lo, b = hi, use = 0;
    for (let k = i; k < l.length && l[k].off + l[k].len - hi <= reach; k++) {
      const end = l[k].off + l[k].len;
      if (l[k].off >= hi && wanted(l[k])) { use += l[k].len; if (use >= dense * (end - hi)) b = Math.max(b, end); }
    }
    use = 0;
    for (let k = i - 1; k >= 0 && lo - l[k].off <= reach; k--) if (wanted(l[k])) { use += l[k].len; if (use >= dense * (lo - l[k].off)) a = l[k].off; }
    return [a, b];
  };
  // Velocity from the eye positions the planner sees.
  let [px, pz] = H.eye(), pt = performance.now(), vx = 0, vz = 0;
  const track = (jump) => {
    const [x, z] = H.eye(), t = performance.now(), dt = (t - pt) / 1000, d = Math.hypot(x - px, z - pz);
    if (jump || d > 150) { vx = vz = 0; px = x; pz = z; pt = t; return; }
    if (dt < 0.2) return;
    const k = 1 - Math.exp(-dt / 0.6);
    vx += ((x - px) / dt - vx) * k; vz += ((z - pz) / dt - vz) * k;
    px = x; pz = z; pt = t;
  };
  const gapTo = (c, x, z) => Math.hypot(Math.max(Math.abs(x - c.x) - c.half, 0), Math.max(Math.abs(z - c.z0) - c.half, 0));
  let [x0, z0, x1, z1] = [-1e9, -1e9, 1e9, 1e9], focal = 0;
  /** The playable ground and the focal length, for `likely`. */
  const within = (box, f) => { if (box) [x0, z0, x1, z1] = box; focal = f ?? 0; };
  const ranges = (c, out) => {
    const d = deps.get(c);
    if (!d) return;
    out.push(c);
    for (const [src, r] of d) if (r.state === IDLE && (r.type !== 'tex' || unread(r))) out.push(src);
  };
  /** Whether t's spots ask for more than the smallest class somewhere along (ax, az). Spots are 7 numbers each. */
  const rises = (t, x, z, ax, az) => {
    const S = t.spots, n2 = ax * ax + az * az;
    if (!S || !focal) return false;
    for (let i = 0; i + 6 < S.length; i += 7) {
      const dx = S[i] - x, dz = S[i + 2] - z, u = n2 ? Math.min(1, Math.max(0, (dx * ax + dz * az) / n2)) : 0;
      const d = Math.max(1, Math.hypot(dx - ax * u, dz - az * u) - S[i + 3]);
      if (d <= S[i + 5] && (S[i + 4] / Math.max(S[i + 6], d)) * focal > 256) return true;
    }
    return false;
  };
  /** What cells coming into reach along the way ahead will read. */
  const likely = () => {
    const out = [];
    if (!H.room()) return out;
    const [x, z] = H.eye(), v = Math.hypot(vx, vz), far = v > 1 ? Math.min(FURTHEST, v * LOOK) : 0;
    const ux = far ? vx / v : 0, uz = far ? vz / v : 0, steps = Math.ceil(far / 24);
    for (const c of deps.keys()) {
      if (c.state !== IDLE) continue;
      const edge = c.reach + 16, d = gapTo(c, x, z);
      if (d >= edge + far + AROUND) continue;
      let hit = d < edge + AROUND;
      for (let s = 1; !hit && s <= steps; s++) { const a = (far * s) / steps; hit = gapTo(c, Math.min(x1, Math.max(x0, x + ux * a)), Math.min(z1, Math.max(z0, z + uz * a))) < edge; }
      if (hit) ranges(c, out);
    }
    for (const t of low) {
      if (t.state !== LIVE || t.had > 0) { low.delete(t); continue; }
      if (unread(t) && rises(t, x, z, ux * far, uz * far)) out.push(t);
    }
    return out;
  };
  /** What is in reach from where the eye stands. */
  const around = ([x, z] = H.eye(), only = null) => {
    const out = [];
    for (const [c, d] of deps) {
      const far = gapTo(c, x, z);
      if (far >= c.reach + 16 || (c.state !== IDLE && c.state !== LOADING) || (only && !only(c))) continue;
      const rank = Math.max(0, far - c.reach * 0.5);
      if (c.state === IDLE) out.push({ src: c, rank, of: c });
      // Textures held back until their geometry is in count as loading.
      for (const [src, r] of d) if ((r.state === IDLE || (r.state === LOADING && r.type === 'tex')) && (r.type !== 'tex' || unread(r))) out.push({ src, rank, of: c });
    }
    return out;
  };
  const moved = () => { const [x, z] = H.eye(); return Math.hypot(x - px, z - pz); };
  /** Ranges of [lo, hi) worth keeping when their span goes: [off, len, whether they stay after being read]. */
  const keep = (f, lo, hi, read) => {
    const l = by.get(f), out = [];
    if (!l) return out;
    let i = 0, j = l.length;
    while (i < j) { const m = (i + j) >> 1; if (l[m].off < lo) i = m + 1; else j = m; }
    for (; i < l.length && l[i].off < hi; i++) {
      const e = l[i];
      if (e.off + e.len > hi || e.len > SPARE) continue;
      const r = e.r, was = !!read?.has(e.off);
      if (r?.type === 'tex') {
        if (H.cached(r)) continue;
        // An original still showing its coarse copy, or one that may be raised.
        if (!was && (r.state !== LIVE || r.had < r.cls)) out.push([e.off, e.len, e.len <= TINY]);
        else if (e.len <= TINY && r.state !== LIVE) out.push([e.off, e.len, true]);
      } else if (e.len <= TINY && !(e.cell && was)) out.push([e.off, e.len, !e.cell]);
      else if (!was && (r ? r.state !== LIVE : e.cs.some((c) => c.state !== LIVE))) out.push([e.off, e.len, false]);
    }
    return out;
  };
  /** The models and textures cell `c` draws with. */
  const uses = (c) => { const d = deps.get(c); if (!d) return null; return (c.hopUses ??= [...new Set(d.map((e) => e[1]))]); };
  return { near, soon, within, likely, around, track, moved, low, keep, uses };
}
