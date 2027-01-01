// Brings the bytes of the neighbourhood around the player (rt/mqnear.js) early and in few reads. Shared by the
// worker that fetches ahead (boot-ahead.js) and the loader's coordinator (boot-plan.js).
//
// Of a model with several levels, those load that can show from around the player and along the way down from
// each opening camera, and always at least one. The rest follow in play.
import { WIDE, levelsOf, rankOf } from './mqnear.js';
import { bootGap, closeWalls, streetPrio } from './near-boot.js';

/** Metres the camera may stray from the player and from the way down from an opening camera. */
export const STRAY = 50;
/** Opening cameras further off than this are not followed. */
const FURTHEST = 160;
/** Share by which cross-fades widen a band, with some room. */
const FADE = 0.1;
/** Metres beyond WIDE that the other half of a split level may lie (mqnear.js). */
const SLACK = 40;
/** Floats per instance of the survey (boot-pick.js). */
const I = 7;
/** Spans the neighbourhood's reads travel in. */
export const SPANS = { gap: 192 << 10, most: 2.5e6, span: 3 << 20 };
/** Most bytes fetched ahead for the neighbourhood, and the rank its reads start from behind the opening set's. */
const MOST = 64e6, AFTER = 10;

const INF = 1e9;
const farOf = (v) => (v > 0 && v < 1e8 ? v : INF);
const gap = (cx, cz, half, x, z) => Math.hypot(Math.max(Math.abs(cx - x) - half, 0), Math.max(Math.abs(cz - z) - half, 0));

/** Order of a cell: its layer's rank in mqnear.js, then distance. Levels loaded ahead come last. */
export const orderOf = (c, d, ahead, close = false) => (close ? 20 + d : ahead ? 600 + Math.min(d, 400) : rankOf(c) * 100 + Math.min(1, d / WIDE) * 99);
const wall = (c, x, z) => bootGap(c.sc ?? c, x, z);

/** Where the camera may be: around (x, z) and on the way there from each of `eyes`. */
export function sight(x, z, eyes = [], lod = 1, fade = 0) {
  const ways = [];
  for (const e of eyes) {
    const dx = e[0] - x, dz = e[2] - z, d = Math.hypot(dx, dz);
    if (d > 1 && d <= FURTHEST) ways.push([dx, dz, d * d]);
  }
  const k = lod > 0 ? lod : 1, w = Math.max(FADE, fade || 0);
  return (px, pz, out) => {
    const ox = px - x, oz = pz - z, d = Math.hypot(ox, oz);
    let lo = d, hi = d;
    for (const [dx, dz, n] of ways) {
      const t = Math.min(1, Math.max(0, (ox * dx + oz * dz) / n));
      lo = Math.min(lo, Math.hypot(ox - dx * t, oz - dz * t));
      hi = Math.max(hi, Math.hypot(ox - dx, oz - dz));
    }
    out[0] = (Math.max(0, lo - STRAY) * k) / (1 + w); out[1] = ((hi + STRAY) * k) / (1 - w);
    return d;
  };
}

/**
 * Levels of each model that can show. `each(f)` calls f(model, x, z, near, far) for every instance. Every model
 * met keeps the level nearest to showing. Returns Map(model -> Set of level indices).
 */
export function showing(S, each, into = new Map()) {
  const s = [0, 0];
  each((m, x, z, near, far) => {
    const L = m.levels;
    let ks = into.get(m);
    if (!ks) into.set(m, (ks = new Set()));
    if (L.length < 2) { if (L.length) ks.add(0); return; }
    S(x, z, s);
    let best = 0, off = Infinity;
    for (let k = 0; k < L.length; k++) {
      const a = Math.max(near || 0, L[k].near || 0), b = Math.min(farOf(far), farOf(L[k].far));
      if (!(b > a)) continue;
      const o = s[1] < a ? a - s[1] : s[0] >= b ? s[0] - b + 1e-3 : 0;
      if (!o) ks.add(k);
      if (o < off) { off = o; best = k; }
    }
    ks.add(best);
  });
  return into;
}

/** Calls f for each surveyed instance of scene cell `c`. */
export function surveyed(scene, c, f) {
  const a = c.s?.i;
  if (a) for (let i = 0; i < a.length; i += I) if (a[i] < c.nModel) { const m = scene.models[c.modelBase + a[i]]; if (m) f(m, a[i + 1], a[i + 3], a[i + 5], a[i + 6]); }
}

/** The cells mqnear.js completes around (x, z), in order: [{ c, order, whole }]. `whole` marks building levels. */
export function around(cells, x, z, levels, due, close = null) {
  const set = new Set(), d = (c) => wall(c, x, z), edge = (c) => gap(c.x, c.z0 ?? c.z, c.half, x, z);
  for (const c of cells) {
    if (edge(c) > WIDE) continue;
    set.add(c);
    const same = levels(c);
    if (same) for (const o of same) if (edge(o) <= WIDE + SLACK) set.add(o);
  }
  if (close) for (const c of close.keys()) set.add(c);
  const out = [];
  for (const c of set) {
    const whole = !!levels(c), now = due(c, edge(c));
    if (close?.has(c)) { out.push({ c, whole, order: orderOf(c, close.get(c), false, true) }); continue; }
    if (now && close?.size && streetPrio(c.sc ?? c, x, z) !== null) { out.push({ c, whole, order: edge(c) * 0.5 }); continue; }
    if (now || whole) out.push({ c, whole, order: orderOf(c, d(c), !now) });
  }
  return out.sort((a, b) => a.order - b.order);
}

/**
 * Reads the neighbourhood around `at` ([x, z, lod?]) will make, in the order it loads: [{ f, off, len, rank }].
 * `piece(p)` gives { url, off }; `tex(L, i, add)` calls add(url, off, len) for what texture i is read from.
 */
export function readsAround(scene, view, at, piece, tex) {
  const [x, z, lod = view.lod] = at, S = sight(x, z, view.eyes, lod, view.fade), margin = view.margin ?? 16;
  const list = new Map();
  let rank = 0;
  const add = (f, off, len) => {
    const k = `${f}:${off}`;
    if (len > 0 && !list.has(k)) list.set(k, { f, off, len, rank });
  };
  const mats = (L, m) => { for (const i of m ?? []) { const t = L.materials[i]?.tex; if (t) for (const k in t) tex(L, t[k], add); } };
  const put = (p) => { const q = piece(p); add(q.url, q.off, p.len); };
  const found = closeWalls(scene.wallUnits ?? [], x, z, lod);
  const near = scene.cells.filter((c) => found.has(c) || gap(c.x, c.z, c.half, x, z) <= WIDE + SLACK).map((c) => ({ x: c.x, z: c.z, half: c.half, sc: c }));
  const close = new Map(near.filter((c) => found.has(c.sc)).map((c) => [c, found.get(c.sc)]));
  const base = lod > 1 ? lod : 1;
  for (const { c: { sc: c }, whole, order } of around(near, x, z, levelsOf(near), (o, d) => d < o.sc.reach / base + margin + (base > 1 ? 16 : 0), close)) {
    rank = order;
    put(c); mats(c.L, c.s?.m);
    for (const i of c.e?.tex ?? []) tex(c.L, i, add);
    const ks = showing(S, (f) => surveyed(scene, c, f));
    for (const [m, set] of ks) m.levels.forEach((l, k) => { if (whole || set.has(k)) { put(l); mats(m.L, l.s?.[8]); } });
  }
  let total = 0;
  return [...list.values()].filter((e) => (total += e.len) <= MOST);
}

/**
 * Spans for the opening set `first` and the neighbourhood `more` together, so that gaps bridged between the
 * opening set's reads carry the neighbourhood's. Spans holding any of the opening set go first.
 */
export function spansWith(first, more, spansOf, how) {
  const had = new Set(first.map((e) => `${e.f}:${e.off}`));
  const rest = more.filter((e) => !had.has(`${e.f}:${e.off}`)).map((e) => ({ ...e, rank: AFTER + e.rank }));
  return spansOf(first.concat(rest), how).sort((a, b) => a.rank - b.rank);
}

/**
 * Planner side of the above, for nearPlan. H: { cells, models, texs, texOf, due }.
 * K: { scene(), eyes(), view, partial, reads(list, o) }.
 */
export function nearReads(H, K) {
  let S = null;
  const look = (x, z) => (S = sight(x, z, K.eyes(), K.view.lod, K.view.fade));
  /** Levels of cell `c`'s models that can show, or null where unknown. */
  const levels = (c) => {
    const u = c.binst;
    if (u) {
      const f = new Float32Array(u.buffer, u.byteOffset, u.length);
      return showing(S, (g) => { for (let i = 0; i < u.length; i += 16) if (u[i + 12] < c.nModel) g(H.models[c.modelBase + u[i + 12]], f[i + 3], f[i + 11], f[i + 14], f[i + 15]); });
    }
    return c.sc?.s && !c.allModels ? showing(S, (g) => surveyed(K.scene(), c.sc, (m, ...a) => m.real && g(m.real, ...a))) : null;
  };
  return {
    look, levels,
    /** Fetches what the neighbourhood around (x, z) will read, behind reads ranked below `after`. */
    foresee(x, z, groups, after = 0, close = null) {
      look(x, z);
      const list = [], seen = new Set();
      const add = (src, rank) => { if (!seen.has(src)) { seen.add(src); list.push({ src, rank: rank + after }); } };
      const tex = (g, r) => { const t = H.texs[g]; if (t && t.state === 0) add(t.blow ?? t.bsame ?? t, r); };
      const mats = (o, m, r) => { if (m) for (const g of H.texOf(o, m, new Set())) tex(g, r); };
      const [ex, ez] = H.eye(), moved = Math.hypot(ex - x, ez - z) > 1;
      for (const { c, whole, order } of around(H.cells, x, z, groups, (c, d) => (moved ? d < c.reach + (K.view.margin ?? 16) : H.due(c)), close)) {
        if (c.state > 2) continue;
        if (c.state === 0) { add(c, order); mats(c, c.sc?.s?.m, order); }
        for (const g of c.list) tex(g, order);
        for (const [m, ks] of levels(c) ?? []) {
          if (m.state !== 0 && !K.partial.has(m)) continue;
          m.levels.forEach((l, k) => { if ((whole || ks.has(k)) && !m.bgot?.has(k)) { add(l, order); mats(m, m.sc?.levels[k]?.s?.[8], order); } });
        }
      }
      if (list.length) K.reads(list, SPANS);
    },
  };
}
