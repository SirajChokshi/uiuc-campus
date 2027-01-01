// Feeds tiles of a streamed gi volume (gi.json version 2, gi-stream.js) to the relighter.
//
// Hooks on ctx.shared.gi.source.stream:
//   coarse, watch(fn)      texels of the outer tier; fn(i, j, texels) once tile (i, j) is uploaded.
//   hold(i, j, texels)     optional; a promise of the texels to upload in their place, or null to upload at once.
//   clip(rect)             optional; may narrow the published rectangle [x0, z0, x1, z1]. show() publishes again.
// Without `watch`, the window gi-stream publishes in gi's uniforms is followed and its tiles are fetched again.
// Without `clip`, the narrowed rectangle is written over gi-stream's own.

import { work, rangeOf, urlOf } from './plug.js';

const DIR = 'ultra/gi/';

/**
 * The largest rectangle of tiles inside [a, b, c, d) (tile indices) that holds no hidden tile, preferring one
 * around (ei, ej).
 */
export function clipTiles([a, b, c, d], hidden, ei, ej) {
  let any = false;
  for (let j = b; j < d && !any; j++) for (let i = a; i < c; i++) if (hidden(i, j)) { any = true; break; }
  if (!any) return null;
  let best = null, top = -1;
  const W = c - a, run = new Int32Array(W);
  for (let j = b; j < d; j++) {
    for (let i = 0; i < W; i++) run[i] = hidden(a + i, j) ? 0 : run[i] + 1;
    for (let i = 0; i < W; i++) {
      let h = run[i];
      for (let k = i; k < W && h > 0; k++) {
        h = Math.min(h, run[k]);
        if (!h) break;
        const r = [a + i, j + 1 - h, a + k + 1, j + 1];
        const dx = Math.max(r[0] - ei, 0, ei - r[2]), dz = Math.max(r[1] - ej, 0, ej - r[3]);
        const score = (h * (k - i + 1)) / (1 + 4 * Math.hypot(dx, dz)) + (dx + dz === 0 ? 1e4 : 0);
        if (score > top) { top = score; best = r; }
      }
    }
  }
  return best ?? [a, b, a, b];
}

/**
 * Returns { coarse(), kind, poll(), busy(), corner(), clip(fn), holds } or null when tiles cannot be seen.
 * `tile(i, j, texels)` hears each uploaded tile; `drop(i, j)` one that left the window; `hold(i, j, texels)`
 * may delay an upload.
 */
export function follow(ctx, source, tile, drop = () => {}, hold = null) {
  const M = source.meta, w = M.win, t0 = M.tiers[0], ny = t0.n[1], app = ctx.app, u = source.uniform, S = source.stream;
  const load = async () => (await work(app, 'vol', { r: { url: urlOf(app, DIR, M.tiers[1].vol.file) } })).data;
  const size = w.n * t0.step, at = w.at;
  const corner = () => [Math.round(u[at + 4] / w.L), Math.round(u[at + 5] / w.L)];
  const inside = (i, j) => { const [a, b] = corner(); return i >= a && i < a + w.K && j >= b && j < b + w.K; };
  const tilesOf = (r) => [Math.round((r[0] - t0.x0) / size), Math.round((r[1] - t0.z0) / size), Math.ceil((r[2] - t0.x0) / size - 1e-3), Math.ceil((r[3] - t0.z0) / size - 1e-3)];

  // ---- narrowing what is shown
  let cut = null, orig = null, mine = null, key = '';
  const narrow = (r) => {
    if (!cut || !(r[2] > r[0] && r[3] > r[1])) return null;
    const T = tilesOf(r), c = cut(T);
    if (!c) return null;
    if (c[2] <= c[0] || c[3] <= c[1]) return [r[0], r[1], r[0], r[1]];
    return [c[0] === T[0] ? r[0] : t0.x0 + c[0] * size, c[1] === T[1] ? r[1] : t0.z0 + c[1] * size,
      c[2] === T[2] ? r[2] : t0.x0 + Math.min(c[2] * w.n, t0.n[0]) * t0.step - t0.step, c[3] === T[3] ? r[3] : t0.z0 + Math.min(c[3] * w.n, t0.n[2]) * t0.step - t0.step];
  };
  const hooked = !!(S?.watch && S.show);
  /** gi-stream's own rectangle. */
  const own = () => {
    const r = [u[at], u[at + 1], u[at + 2], u[at + 3]];
    if (!mine || r.some((v, i) => v !== mine[i]) || mine[4] !== u[at + 4] || mine[5] !== u[at + 5]) { orig = r; mine = null; }
    return orig;
  };
  const apply = () => {
    if (hooked) { S.show(); return; }
    const r = own(), n = narrow(r), to = n ?? (mine ? r : null);
    if (!to) return;
    u.set(to, at);
    mine = n ? [u[at], u[at + 1], u[at + 2], u[at + 3], u[at + 4], u[at + 5]] : null;
    ctx.device.queue.writeBuffer(source.buffer, at * 4, u, at, 4);
  };
  if (hooked) S.clip = (r) => { const n = narrow(r); if (n) r.set(n); };
  /** clip(fn, key): fn(tileRect) -> narrower tileRect or null. `key` changes whenever fn's answer may. */
  const clip = (fn, k) => {
    if (!hooked && (fn || mine)) k += `|${own()}|${u[at + 4]}|${u[at + 5]}`;
    if (k === key) return;
    key = k; cut = fn; apply();
  };
  const base = { corner, inside, clip, size };

  if (S?.watch) {
    S.watch(tile);
    if (hold && 'hold' in S) S.hold = hold;
    return { ...base, kind: 'hook', holds: !!S.hold && S.hold === hold, coarse: async () => S.coarse ?? load(), poll() {}, busy: () => false };
  }
  const T = t0.tiles;
  if (!T?.at || !app?.base) return null;

  const held = new Map();
  let want = [], flying = 0, seen = '';
  const pump = () => {
    while (flying < 3 && want.length) {
      const t = want.shift();
      if (held.get(t.k) !== t) continue;
      flying++;
      work(app, 'gi', { vol: rangeOf(app, DIR, T, t.k), wall: null, relief: null, n: w.n, ny })
        .then((o) => { if (held.get(t.k) === t && inside(t.i, t.j)) { t.in = true; tile(t.i, t.j, o.data); } })
        .catch((e) => { t.lost = true; console.warn('r-tod-gi: tile', t.k, e?.message ?? e); })
        .finally(() => { flying--; pump(); });
    }
  };
  const poll = () => {
    const r = [...own(), u[at + 4], u[at + 5]], k = r.join();
    if (k === seen) return;
    seen = k;
    // Tiles that left give up their slot before gi-stream writes another there.
    for (const t of held.values()) if (!inside(t.i, t.j)) { held.delete(t.k); if (t.in) drop(t.i, t.j); }
    want = want.filter((t) => held.get(t.k) === t);
    // Every tile within the published bounds is on the GPU.
    if (!(r[2] > r[0] && r[3] > r[1])) return;
    const [i0, j0, i1, j1] = tilesOf(r);
    const [a, b] = corner(), mid = (t) => Math.hypot(t.i + 0.5 - a - w.K / 2, t.j + 0.5 - b - w.K / 2);
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
      const id = `${i}_${j}`;
      if (!T.at[id] || held.has(id) || !inside(i, j)) continue;
      const t = { i, j, k: id, in: false };
      held.set(id, t); want.push(t);
    }
    want.sort((p, q) => mid(p) - mid(q));
    pump();
  };
  return { ...base, kind: 'fetch', holds: false, coarse: load, poll, busy: () => flying > 0 || want.length > 0, lost: (i, j) => !!held.get(`${i}_${j}`)?.lost };
}

/** Writes every layer [face][y][z][x] of block B into the resident texture. */
export function upload(write, tex, M, B, b) {
  const t = M.tiers[B.tier], w = M.win, lay = { bytesPerRow: B.nx * 4, rowsPerImage: B.nz }, D = B.ny * 6;
  if (!w) { write({ texture: tex, origin: [B.x, B.z, t.slab] }, b, lay, [B.nx, B.nz, D]); return; }
  if (B.tier === 0) { write({ texture: tex, origin: [B.x % w.S, B.z % w.S, 0] }, b, lay, [B.nx, B.nz, D]); return; }
  for (let j = Math.max(0, Math.floor((B.z - 1) / w.sz)); j < w.pz && j * w.sz < B.z + B.nz; j++) for (let i = Math.max(0, Math.floor((B.x - 1) / w.sx)); i < w.px && i * w.sx < B.x + B.nx; i++) {
    const x = i * w.sx, z = j * w.sz;
    const xa = Math.max(B.x, x), xb = Math.min(B.x + B.nx, x + w.sx + 1), za = Math.max(B.z, z), zb = Math.min(B.z + B.nz, z + w.sz + 1);
    if (xb <= xa || zb <= za) continue;
    write({ texture: tex, origin: [xa - x, za - z, t.slab + (j * w.px + i) * D] }, b, { ...lay, offset: ((za - B.z) * B.nx + xa - B.x) * 4 }, [xb - xa, zb - za, D]);
  }
}
