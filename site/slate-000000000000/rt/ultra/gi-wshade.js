// Streams the tiled 2.5D light map (gi-wshade-codec.js) through one window around the eye.
// The window is an ordinary map of its own: its origin and size go into shU.gi and shU.giSize, so every reader
// works unchanged. It reaches past the 160 m over which the light fades, plus the 12 m edge fade, and stops at the
// edges of the whole map, where that fade belongs. The window moves only once all its tiles are in.
// ?wshade=0 leaves the map off. ?wshadeside=<metres> resizes the window, for testing on small maps.
import { plugOf, work, urlOf } from './plug.js';
import { LIVE } from './merge-pack.js';
import { LAYERS, SIDE, SLACK, first, extent } from './gi-wshade-codec.js';

const GAP = 16 << 10;   // bytes between wanted tiles worth reading through
const MOST = 4;         // reads in flight
const RETRY = 3000;     // ms before failed tiles are asked for again

const blank = (r) => new Uint32Array(r[2] * r[3] * LAYERS * 2);

/** Fetches the index. Returns null when the map is switched off. */
export async function open(app, g) {
  if (app.Q?.get('wshade') === '0') return null;
  const M = await (await app.get(g.index)).json();
  if (M.version !== 1 || !M.tiles?.at) throw new Error(`wshade: unknown index in ${g.index}`);
  const dir = g.index.slice(0, g.index.lastIndexOf('/') + 1), T = M.tiles, n = T.n, cell = M.cell;
  const ox = first(M.x0, cell) - M.i0 * n, oy = first(M.z0, cell) - M.j0 * n;
  const side = +(app.Q?.get('wshadeside') ?? 0) || SIDE, slack = (SLACK * side) / SIDE / cell;
  const W = Math.min(M.w, Math.ceil(side / cell)), H = Math.min(M.h, Math.ceil(side / cell));
  const P = plugOf(app), cache = new Map();
  let tex = null, U = null, AT = null, stage = null;
  let shown = null, want = null, flying = 0, moves = 0, loaded = 0, waiters = [], retry = 0;

  const fit = (v, size, all) => Math.max(0, Math.min(all - size, Math.round(v - size / 2)));
  const span = (a, size, o) => [Math.floor((a + o) / n), Math.floor((a + size - 1 + o) / n)];
  const each = (p, f) => {
    const [i0, i1] = span(p[0], W, ox), [j0, j1] = span(p[1], H, oy);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) f(`${i}_${j}`, i, j);
  };

  /** Lays the wanted window into the texture once every tile of it is here. */
  function fill() {
    if (!want || !tex) return;
    let ready = true;
    each(want, (k) => { if (!cache.get(k)?.v) ready = false; });
    if (!ready) return;
    const [a, b] = want, keep = new Set();
    each(want, (k) => {
      keep.add(k);
      const { r, v } = cache.get(k), x = Math.max(a, r[0]), y = Math.max(b, r[1]), w = Math.min(a + W, r[0] + r[2]) - x, h = Math.min(b + H, r[1] + r[3]) - y;
      for (let l = 0; l < LAYERS; l++) for (let q = 0; q < h; q++) {
        const s = ((l * r[3] + y - r[1] + q) * r[2] + x - r[0]) * 2;
        stage.set(v.subarray(s, s + w * 2), ((l * H + y - b + q) * W + x - a) * 2);
      }
    });
    for (const k of cache.keys()) if (!keep.has(k)) cache.delete(k);
    tex.d.queue.writeTexture({ texture: tex.t }, stage, { bytesPerRow: W * 8, rowsPerImage: H }, [W, H, LAYERS]);
    U.set([M.x0 + a * cell, M.z0 + b * cell, 1 / (W * cell), 1 / (H * cell)], AT.gi);
    shown = want; want = null; moves++;
  }

  function fetchAll() {
    const need = [];
    each(want, (k, i, j) => {
      if (cache.has(k)) return;
      const r = extent(M, i, j), e = T.at[k];
      if (!e) { cache.set(k, { r, v: blank(r) }); return; }
      const t = { r, v: null }; cache.set(k, t);
      need.push({ k, t, file: e[2] ?? T.file, off: e[0], len: e[1] });
    });
    need.sort((p, q) => (p.file < q.file ? -1 : p.file > q.file ? 1 : p.off - q.off));
    const runs = [];
    for (const e of need) {
      const l = runs.at(-1);
      if (l && l.file === e.file && e.off - l.end <= GAP) { l.list.push(e); l.end = Math.max(l.end, e.off + e.len); }
      else runs.push({ file: e.file, off: e.off, end: e.off + e.len, list: [e] });
    }
    flying += runs.length;
    const next = async () => {
      for (let run; (run = runs.shift());) {
        try {
          const { tiles } = await work(app, 'wshade', { r: { url: urlOf(app, dir, run.file), off: run.off, len: run.end - run.off }, list: run.list.map((e) => [e.off - run.off, e.len, e.t.r[2], e.t.r[3]]) });
          run.list.forEach((e, k) => { e.t.v = new Uint32Array(tiles[k].buffer, tiles[k].byteOffset, tiles[k].length / 2); });
          loaded += run.list.length;
        } catch (err) {
          P.st.failed++; console.warn('wshade:', err?.message ?? err);
          for (const e of run.list) cache.delete(e.k);
          retry = performance.now() + RETRY;
        }
        flying--; fill();
        if (!flying) for (const f of waiters.splice(0)) f();
      }
    };
    for (let k = 0; k < MOST && runs.length; k++) next();
    fill();
  }

  const far = (p, x, y) => (W < M.w && Math.abs(fit(x, W, M.w) - p[0]) > slack) || (H < M.h && Math.abs(fit(y, H, M.h) - p[1]) > slack);
  function update(x, z) {
    const u = (x - M.x0) / cell, v = (z - M.z0) / cell, p = want ?? shown;
    if (!p || far(p, u, v)) { want = [fit(u, W, M.w), fit(v, H, M.h)]; retry = 0; fetchAll(); }
    else if (retry && !flying && performance.now() >= retry) { retry = 0; if (want) fetchAll(); }
    return flying ? new Promise((f) => waiters.push(f)) : Promise.resolve();
  }
  P.add({ name: 'wshade', update, pending: () => flying, stats: () => ({ at: shown && [M.x0 + shown[0] * cell, M.z0 + shown[1] * cell], size: [W, H], moves, loaded, mb: +((W * H * 40) / 1e6).toFixed(2) }) });
  // Start on the tiles while the plugins load.
  if (app.frame?.eye) update(app.frame.eye[0], app.frame.eye[2]);

  return {
    /** Makes the texture and takes over the uniforms. */
    attach(G, u, at) {
      const o = G.tex('gi', W, H, 'rgba16float', { layers: LAYERS, usage: 6, keep: true });
      LIVE.add(o.view); tex = { t: o.t, d: G.d }; U = u; AT = at; stage = new Uint32Array(W * H * LAYERS * 2);
      U.set([M.x0, M.z0, 1 / (W * cell), 1 / (H * cell)], AT.gi); U.set([W, H, 0], AT.giSize);
      fill();
      return o;
    },
    /** Called each frame before the uniforms go up. Returns whether a window is in place. */
    follow(x, z) { update(x, z); return !!shown; },
  };
}
