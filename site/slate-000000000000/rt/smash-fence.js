// Cuts single fence panels out of the ground geometry they were baked into, for scenery that gives them no keys.
// `globalThis.__slateFences`, set before the engine starts, is a promise of [[key, ax, az, cx, cz, y, top], ...]:
// panels between the posts (ax, az) and (cx, cz), standing on y and `top` metres tall. A trailing 1 marks the timber
// fences and bin pens beside back alleys, which the world's own solids draw (world/build-alleys.ts).
// Each panel's triangles become clusters of their own under `key`, so `hide` and `move` reach them. Keys the data
// already names are left alone. The rule for which triangles belong is that of world/loose-fence.ts.
import { readPiece, writePiece } from './format.js';

/** Materials of the fences built into the ground: their frames and their wire mesh. */
const FENCE = /^(trails\.solid|mesh\.)/, TIMBER = /^solid\.wood/;
const TRAIL = 1, ALLEY = 2;
const CELL = 16, PAD = 0.3, BELOW = 1.5, ABOVE = 0.5;
/** How far alley boards reach behind and before their line, and past their posts. */
const BACK = 0.04, FRONT = 0.14, SLACK = 0.04;
const cellOf = (i, j) => (i + 4096) * 8192 + j + 4096;

/** Per layer, by its first material: which materials fences are drawn with. */
export function fenceMaterials(layers) {
  const out = new Map();
  let base = 0;
  for (const L of layers ?? []) {
    const M = L.materials ?? [];
    if (L.ground || /(^|-)road$/.test(L.name ?? '')) {
      const named = M.some((m) => FENCE.test(m?.name ?? '') || TIMBER.test(m?.name ?? ''));
      // Without names, anything that is not ground may be fence.
      const ok = Uint8Array.from(M, (m) => (named ? (FENCE.test(m?.name ?? '') ? TRAIL : TIMBER.test(m?.name ?? '') ? ALLEY : 0) : m?.family === undefined || m?.family === 'standard' || m?.family === 0 ? TRAIL | ALLEY : 0));
      if (ok.some(Boolean)) out.set(base, ok);
    }
    base += M.length;
  }
  return out;
}

export function panelOf([key, ax, az, cx, cz, y, top = 2.5, alley = 0]) {
  const l = Math.hypot(cx - ax, cz - az);
  if (!(l > 0.3)) return null;
  return { key, of: alley ? ALLEY : TRAIL, ax, az, l, ux: (cx - ax) / l, uz: (cz - az) / l, lo: y - BELOW, hi: y + top + ABOVE,
    x0: Math.min(ax, cx) - PAD, x1: Math.max(ax, cx) + PAD, z0: Math.min(az, cz) - PAD, z1: Math.max(az, cz) + PAD };
}

/**
 * Alley boards run from post to post just right of the line. Taking only triangles wholly inside that slab leaves
 * the posts and the boards of a pen's other sides.
 */
function boards(P, V, A, B, C) {
  for (let k = 0; k < 3; k++) {
    const o = k === 0 ? A : k === 1 ? B : C, x = V[o] - P.ax, z = V[o + 2] - P.az, t = x * P.ux + z * P.uz, d = z * P.ux - x * P.uz;
    if (t < -SLACK || t > P.l + SLACK || d < -BACK || d > FRONT || V[o + 1] < P.lo || V[o + 1] > P.hi) return false;
  }
  return true;
}

/** Whether the triangle at vertex offsets A, B, C of `V` belongs to panel P. */
export function within(P, V, A, B, C) {
  if (P.of === ALLEY) return boards(P, V, A, B, C);
  const x = (V[A] + V[B] + V[C]) / 3 - P.ax, z = (V[A + 2] + V[B + 2] + V[C + 2]) / 3 - P.az, t = x * P.ux + z * P.uz;
  if (t < 0.1 || t > P.l - 0.1 || Math.abs(z * P.ux - x * P.uz) > 0.25) return false;
  const y = (V[A + 1] + V[B + 1] + V[C + 1]) / 3;
  if (y < P.lo || y > P.hi) return false;
  return Math.hypot(V[A] - V[B], V[A + 2] - V[B + 2]) <= P.l + 0.3 && Math.hypot(V[A] - V[C], V[A + 2] - V[C + 2]) <= P.l + 0.3;
}

export function index(list) {
  const grid = new Map();
  for (const P of list) for (let i = Math.floor(P.x0 / CELL); i <= Math.floor(P.x1 / CELL); i++) for (let j = Math.floor(P.z0 / CELL); j <= Math.floor(P.z1 / CELL); j++) {
    const k = cellOf(i, j); let l = grid.get(k); if (!l) grid.set(k, (l = [])); l.push(P);
  }
  return grid;
}

/**
 * Splits the panels' triangles off into clusters of their own, right after the cluster they came from.
 * Returns { piece, tagged } with `tagged.objects` counted from this piece's first cluster, or null.
 */
export function split(p, ok, grid, tagged, first = 0) {
  const nc = p.cluster.count;
  if (!nc || !p.index.count) return null;
  const C = new Uint32Array(p.buf, p.cluster.off, nc * 12), F = new Float32Array(p.buf, p.cluster.off, nc * 12);
  const I = new Uint32Array(p.buf, p.index.off, p.index.count), V = new Float32Array(p.buf, p.vert.off, p.vert.count * 8), U = new Uint32Array(p.buf, p.vert.off, p.vert.count * 8);
  const owner = new Map();
  for (const [key, a, n] of tagged?.objects ?? []) for (let c = Math.max(a - first, 0); c < Math.min(a + n - first, nc); c++) owner.set(c, key);
  const cuts = new Map();
  for (let c = 0, o = 0; c < nc; c++, o += 12) {
    const f = C[o + 4], n = C[o + 5] - (C[o + 5] % 3), base = C[o + 6];
    if (!n || owner.has(c)) continue;
    const x = F[o], z = F[o + 2], r = F[o + 3], near = [];
    for (let i = Math.floor((x - r) / CELL); i <= Math.floor((x + r) / CELL); i++) for (let j = Math.floor((z - r) / CELL); j <= Math.floor((z + r) / CELL); j++) {
      for (const P of grid.get(cellOf(i, j)) ?? []) if (P.x1 >= x - r && P.x0 <= x + r && P.z1 >= z - r && P.z0 <= z + r && !near.includes(P)) near.push(P);
    }
    if (!near.length) continue;
    let rest = null, by = null;
    for (let t = f; t < f + n; t += 3) {
      const A = (base + I[t]) * 8, of = ok[U[A + 7] & 0xffff];
      let hit = null;
      if (of) {
        const B = (base + I[t + 1]) * 8, D = (base + I[t + 2]) * 8;
        for (const P of near) if (P.of & of && within(P, V, A, B, D)) { hit = P; break; }
      }
      if (hit && !by) { by = new Map(); rest = Array.from(I.subarray(f, t)); }
      if (!by) continue;
      let l = rest;
      if (hit && !(l = by.get(hit.key))) by.set(hit.key, (l = []));
      l.push(I[t], I[t + 1], I[t + 2]);
    }
    if (by) cuts.set(c, { rest, by, f });
  }
  if (!cuts.size) return null;
  let more = 0;
  for (const { rest, by } of cuts.values()) more += by.size - (rest.length ? 0 : 1);
  // The triangles are regrouped inside the range they had.
  const oi = I.slice(), oc = new Uint32Array((nc + more) * 12), rows = [], orig = p.cover ? new Int32Array(nc + more) : null;
  let at = 0, k = 0;
  const put = (c, list, key) => {
    oc.set(C.subarray(c * 12, c * 12 + 12), k * 12);
    if (orig) orig[k] = c;
    if (list) { oi.set(list, at); oc[k * 12 + 4] = at; oc[k * 12 + 5] = list.length; at += list.length; }
    if (key) { const l = rows[rows.length - 1]; if (l && l[0] === key && l[1] + l[2] === k) l[2]++; else rows.push([key, k, 1]); }
    k++;
  };
  for (let c = 0; c < nc; c++) {
    const s = cuts.get(c);
    if (!s) { put(c, null, owner.get(c)); continue; }
    at = s.f;
    if (s.rest.length) put(c, s.rest, null);
    for (const [key, l] of s.by) put(c, l, key);
  }
  const sec = (s) => new Uint8Array(p.buf, s.off, s.bytes);
  const piece = readPiece(writePiece({ vert: sec(p.vert), index: oi, cluster: oc, inst: sec(p.inst) }));
  if (orig) piece.cover = { of: orig.map((c) => p.cover.of[c]), ofI: p.cover.ofI, ids: p.cover.ids };
  return { piece, tagged: { ...tagged, objects: rows } };
}

/** Wraps the renderer's `addPiece` so that arriving ground geometry is split. */
export function cutFences(app, R = app.renderer) {
  const H = R?.hide;
  if (!H || H.fences) return;
  const mats = fenceMaterials(app.layers);
  if (!mats.size) return;
  const add = R.addPiece, drop = R.dropPiece, early = new Map(), swapped = new Map();
  let grid = null;
  H.stats.fences = 0; H.stats.cut = 0;
  let waiting = false;
  const cut = (piece, o) => {
    const ok = mats.get(o?.matBase ?? 0);
    if (!ok) return null;
    try { return split(piece instanceof ArrayBuffer ? readPiece(piece) : piece, ok, grid, o?.tagged, o?.first ?? 0); } catch (e) { app.fail?.(e); return null; }
  };
  const place = (self, s, o) => { H.stats.cut++; return add.call(self, s.piece, { ...o, tagged: s.tagged, first: 0 }); };
  R.addPiece = function (piece, o) {
    if (grid) { const s = cut(piece, o); return s ? place(this, s, o) : add.call(this, piece, o); }
    const h = add.call(this, piece, o);
    if (h != null && waiting && mats.has(o?.matBase ?? 0)) early.set(h, [piece, o]);
    return h;
  };
  R.dropPiece = function (h) {
    early.delete(h);
    const to = swapped.get(h);
    if (to === undefined) return drop.call(this, h);
    swapped.delete(h);
    return drop.call(this, to);
  };
  H.fences = (list) => {
    waiting = false;
    const P = (list ?? []).filter((r) => !H.has(r[0])).map(panelOf).filter(Boolean);
    H.stats.fences = P.length;
    grid = index(P);
    for (const q of P) H.declare(q.key);
    // Geometry that arrived before the list is laid out again.
    for (const [h, [piece, o]] of early) {
      const s = cut(piece, o);
      if (!s) continue;
      const to = place(R, s, o);
      if (to != null) { drop.call(R, h); swapped.set(h, to); }
    }
    early.clear();
    return P.length;
  };
  const given = globalThis.__slateFences;
  waiting = !!given;
  // Should the list never come, the geometry kept for it is let go.
  if (given) setTimeout(() => { waiting = false; early.clear(); }, 30000).unref?.();
  if (given) Promise.resolve(typeof given === 'function' ? given() : given).then((l) => H.fences(l), (e) => { waiting = false; early.clear(); console.warn('[smash] no fence panels', e); });
}
