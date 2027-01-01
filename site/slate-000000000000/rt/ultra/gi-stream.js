// The fine tier of a district-wide gi volume (gi.json version 2), held in a window of tiles around the eye.
// Tiles wrap around inside one texture; the coarse tier lies whole beneath them.
import { plugOf, reachOf, work, rangeOf, urlOf, wrap } from './plug.js';

const DIR = 'ultra/gi/';
/** Milliseconds before a failed tile is asked for again, doubling up to the second value. */
const RETRY = [3000, 30000];
/** Relief texels that leave the light as it is. */
const LEVEL = [188, 188, 188, 128];

const baseAt = (t, base, lw, lh, gx, gz) => {
  const lx = Math.min(lw - 1, Math.max(0, gx / t.lat)), lz = Math.min(lh - 1, Math.max(0, gz / t.lat));
  const i = Math.min(lw - 2, lx | 0), j = Math.min(lh - 2, lz | 0), u = lx - i, v = lz - j, k = j * lw + i;
  return (base[k] * (1 - u) + base[k + 1] * u) * (1 - v) + (base[k + lw] * (1 - u) + base[k + lw + 1] * u) * v;
};

/** Fine tile (i, j) resampled from the coarse tier, for one that could not be read. */
export function standIn(M, coarse, i, j, relief) {
  const [t, c] = M.tiers, n = M.win.n, ny = t.n[1], [cx, cy, cz] = c.n, out = new Uint8Array(n * n * ny * (relief ? 28 : 24));
  const [h0, a, b] = t.map, [g0, e, f] = c.map, N = n * n * 4;
  const h = Array.from({ length: ny }, (_, y) => h0 + a * (Math.exp(b * y) - 1));
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
    const fx = i * n + x, fz = j * n + z;
    const gx = Math.min(cx - 1.001, Math.max(0, (t.x0 + fx * t.step - c.x0) / c.step)), gz = Math.min(cz - 1.001, Math.max(0, (t.z0 + fz * t.step - c.z0) / c.step));
    const ix = gx | 0, iz = gz | 0, u = gx - ix, v = gz - iz;
    const lift = baseAt(t, M.full.base, M.full.lw, M.full.lh, fx, fz) - baseAt(c, c.base, c.lw, c.lh, gx, gz);
    for (let y = 0; y < ny; y++) {
      const gy = Math.min(cy - 1.001, Math.log(Math.max(h[y] + lift - g0, 0) / e + 1) / f), iy = gy | 0, w = gy - iy;
      const d = y * N + (z * n + x) * 4;
      for (let k = 0; k < 6; k++) {
        const s = (((k * cy + iy) * cz + iz) * cx + ix) * 4, r = cx * 4, l = cz * r, o = d + k * ny * N;
        for (let q = 0; q < 4; q++) {
          const lo = (coarse[s + q] * (1 - u) + coarse[s + 4 + q] * u) * (1 - v) + (coarse[s + r + q] * (1 - u) + coarse[s + r + 4 + q] * u) * v;
          const hi = (coarse[s + l + q] * (1 - u) + coarse[s + l + 4 + q] * u) * (1 - v) + (coarse[s + l + r + q] * (1 - u) + coarse[s + l + r + 4 + q] * u) * v;
          out[o + q] = Math.round(lo + (hi - lo) * w);
        }
      }
      if (relief) out.set(LEVEL, d + 6 * ny * N);
    }
  }
  return out;
}

/** Lays out the resident texture and fetches the coarse tier. `relief` is the tile index of the relief field. */
export async function openWindow(app, M, relief) {
  const [t0, t1] = M.tiers, T = t0.tiles, n = T.n, ny = t0.n[1], size = n * t0.step;
  if (n % t0.lat) throw new Error('gi: tiles must hold whole lattice cells');
  const reach = reachOf(app, 200), K = Math.max(2, Math.min(Math.max(T.nx, T.nz), Math.round((2 * reach) / size)));
  const S = K * n, slabs = relief ? 7 : 6;
  const [cx, cy, cz] = t1.n;
  // The coarse tier is cut into overlapping pieces where it is wider than the window.
  const px = Math.ceil((cx - 1) / (S - 1)), pz = Math.ceil((cz - 1) / (S - 1)), sx = Math.ceil((cx - 1) / px), sz = Math.ceil((cz - 1) / pz);
  const W = S, H = S, D = ny * slabs + cy * 6 * px * pz;
  const L = n / t0.lat, LW = K * L;
  if ((2 + LW * LW + (t1.lw - 1) * (t1.lh - 1)) * 16 + 272 > 65536) throw new Error('gi: base lattice too large for one uniform block; raise `lat` of the coarse tier');
  if (D > 2048) throw new Error('gi: volume too deep');
  const coarse = (await work(app, 'vol', { r: { url: urlOf(app, DIR, t1.vol.file) } })).data;
  const win = { K, n, S, L, LW, px, pz, sx, sz, relief: relief ? ny * 6 : 0, at: 0 };
  M.win = win;
  M.vol = { size: [W, H, D] }; M.wall = { size: [S, S, ny] };
  M.full = { base: t0.base, lw: t0.lw, lh: t0.lh };
  t0.slab = 0; t1.slab = ny * slabs;
  M.gpuBytes = (W * H * D + S * S * ny) * 4;

  // Hands each uploaded tile to parts that relight the volume (r-tod-gi.js). Without this they watch the queue,
  // and lose the tiles whenever another wrapper of `writeTexture` is taken off again.
  const watchers = [], kept = new Map();
  const tell = (s, i, j, data) => {
    if (watchers.length) for (const fn of watchers) fn(i, j, data);
    else if (stream.keep) kept.set(s, [i, j, data]);
  };
  // `hold(i, j, data)` may delay a tile's upload for relit texels; `clip(rect)` may narrow what is shown.
  const stream = { coarse, keep: false, hold: null, clip: null, show: null, watch(fn) { watchers.push(fn); for (const t of kept.values()) fn(...t); kept.clear(); } };

  return {
    win, stream,
    /** Fills the coarse tier of `tex`. */
    fill(device, tex) {
      const row = cx * 4;
      for (let b = 0; b < pz; b++) for (let a = 0; a < px; a++) {
        const x = a * sx, z = b * sz;
        device.queue.writeTexture({ texture: tex, origin: [0, 0, t1.slab + (b * px + a) * cy * 6] }, coarse, { offset: z * row + x * 4, bytesPerRow: row, rowsPerImage: cz }, [Math.min(sx + 1, cx - x), Math.min(sz + 1, cz - z), cy * 6]);
      }
    },
    /** Starts following the eye. `u` is the uniform block, `buf` its buffer. */
    start(device, tex, wallTex, u, buf) {
      const P = plugOf(app), slots = new Map(), cache = new Map(), lost = new Map(), D0 = ny * slabs;
      const zero = new Uint8Array(n * n * ny * 4);
      let wi = -1e9, wj = -1e9, flying = 0, held = 0, loaded = 0, waiters = [], want = [];
      const key = (i, j) => `${i}_${j}`;
      const has = (i, j) => i < T.nx && j < T.nz;
      const inside = (i, j) => i >= wi && j >= wj && i < wi + K && j < wj + K;
      const ready = (i, j) => !has(i, j) || slots.get(wrap(i, K) + wrap(j, K) * K) === key(i, j);

      /** Publishes the largest run of settled tiles around the middle of the window. */
      const publish = () => {
        let a = wi, b = wj, c = wi + K, d = wj + K;
        const row = (j) => { for (let i = a; i < c; i++) if (!ready(i, j)) return false; return true; };
        const col = (i) => { for (let j = b; j < d; j++) if (!ready(i, j)) return false; return true; };
        for (let guard = 0; guard < 4 * K && a < c && b < d; guard++) {
          if (!row(b)) b++; else if (!row(d - 1)) d--; else if (!col(a)) a++; else if (!col(c - 1)) c--; else break;
        }
        // Where the window meets the end of the data the edge stays where the data ends.
        const x0 = t0.x0 + a * size, z0 = t0.z0 + b * size;
        const x1 = t0.x0 + Math.min(c * n, t0.n[0]) * t0.step - t0.step, z1 = t0.z0 + Math.min(d * n, t0.n[2]) * t0.step - t0.step;
        u.set([x0, z0, x1, z1], win.at);
        u.set([wi * L, wj * L, 0, 0], win.at + 4);
        const F = M.full;
        const B = (i, j) => F.base[Math.min(F.lh - 1, Math.max(0, j)) * F.lw + Math.min(F.lw - 1, Math.max(0, i))];
        for (let j = 0; j < LW; j++) for (let i = 0; i < LW; i++) {
          const gi = wi * L + i, gj = wj * L + j;
          u.set([B(gi, gj), B(gi + 1, gj), B(gi, gj + 1), B(gi + 1, gj + 1)], win.at + 8 + (j * LW + i) * 4);
        }
        stream.clip?.(u.subarray(win.at, win.at + 4));
        device.queue.writeBuffer(buf, win.at * 4, u, win.at, u.length - win.at);
      };
      stream.show = () => { if (wi > -1e8) publish(); };
      const put = (i, j, r) => {
        const o = [wrap(i, K) * n, wrap(j, K) * n, 0], lay = { bytesPerRow: n * 4, rowsPerImage: n };
        device.queue.writeTexture({ texture: tex, origin: o }, r.data, lay, [n, n, Math.min(D0, r.data.length / (n * n * 4))]);
        device.queue.writeTexture({ texture: wallTex, origin: o }, r.wall ?? zero, lay, [n, n, ny]);
        slots.set(wrap(i, K) + wrap(j, K) * K, key(i, j));
        tell(wrap(i, K) + wrap(j, K) * K, i, j, r.data);
      };
      const land = (i, j, r) => {
        const h = stream.hold && inside(i, j) && stream.hold(i, j, r.data);
        if (h) { flying--; held++; pump(); return h.then((d) => { held--; flying++; r.data = d || r.data; if (inside(i, j)) { put(i, j, r); loaded++; } }); }
        if (inside(i, j)) { put(i, j, r); loaded++; }
      };
      // A slot left alone would show black, or the light of the tile that held it before.
      const fillIn = (i, j) => (inside(i, j) && !ready(i, j) ? land(i, j, { data: standIn(M, coarse, i, j, !!relief), wall: null }) : undefined);
      const pump = () => {
        while (flying < 3 && want.length) {
          const [i, j] = want.shift(), k = key(i, j), was = lost.get(k);
          if (!inside(i, j) || (ready(i, j) && !was) || cache.has(k)) continue;
          cache.set(k, 1); flying++;
          const vol = rangeOf(app, DIR, T, k);
          (vol && !(was && was.at > performance.now()) ? work(app, 'gi', { vol, wall: rangeOf(app, DIR, t0.wall, k), relief: rangeOf(app, DIR, relief, k), n, ny }).then((r) => { lost.delete(k); return land(i, j, r); }, (e) => {
            P.st.failed++; console.warn('gi tile', k, e.message);
            const wait = was ? Math.min(RETRY[1], was.wait * 2) : RETRY[0];
            lost.set(k, { i, j, wait, at: performance.now() + wait });
            return fillIn(i, j);
          }) : Promise.resolve().then(() => fillIn(i, j))).catch((e) => { P.st.failed++; console.warn('gi tile', k, e.message); }).finally(() => { cache.delete(k); flying--; if (!flying || flying % 2 === 0) publish(); pump(); });
        }
        if (!flying && !held && !want.length) { publish(); for (const f of waiters.splice(0)) f(); }
      };
      P.add({
        name: 'gi',
        update(x, z) {
          const fit = (v, o, N) => Math.max(0, Math.min(Math.max(0, N - K), Math.round((v - o) / size - K / 2)));
          let i = fit(x, t0.x0, T.nx), j = fit(z, t0.z0, T.nz);
          // Hold still until the eye is well past the middle.
          const off = (v, o, w) => Math.abs((v - o) / size - (w + K / 2));
          if (wi > -1e8) { if (off(x, t0.x0, wi) < 0.75) i = wi; if (off(z, t0.z0, wj) < 0.75) j = wj; }
          if (i !== wi || j !== wj) {
            wi = i; wj = j; want = [];
            for (let b = wj; b < wj + K; b++) for (let a = wi; a < wi + K; a++) if (!ready(a, b)) want.push([a, b]);
            const mid = (t) => Math.hypot(t[0] + 0.5 - wi - K / 2, t[1] + 0.5 - wj - K / 2);
            want.sort((p, q) => mid(p) - mid(q));
            publish(); pump();
          }
          if (lost.size) {
            const now = performance.now(); let more = false;
            for (const [k, l] of lost) if (now >= l.at && !cache.has(k) && inside(l.i, l.j) && !want.some(([a, b]) => a === l.i && b === l.j)) { want.push([l.i, l.j]); more = true; }
            if (more) pump();
          }
          return flying || held ? new Promise((f) => waiters.push(f)) : Promise.resolve();
        },
        pending: () => flying + held + want.length,
        stats: () => ({ tiles: K * K, loaded, metres: S * t0.step, ...(lost.size && { lost: lost.size }) }),
      });
    },
  };
}
