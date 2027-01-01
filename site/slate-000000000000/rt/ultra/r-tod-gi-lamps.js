// Prebaked lamp layers for r-tod-gi, read tile by tile around the block being filled.
// { grid: { x0, z0, step, n, heights }, top, tiles: { n, nx, nz, file, at } }; each tile 18 byte planes
// [face*3+c][y][z][x] holding sqrt(E / top) * 255.
import { inflate } from './r-tod-gi-mix.js';
import { sizesOf } from './r-tod-gi-read.js';

/** Decoded bytes of tiles kept. */
const KEEP = 6 << 20;

export async function lampLayer(file, get, R, sizes) {
  const L = await (await get(file)).json(), dir = file.slice(0, file.lastIndexOf('/') + 1), G = L.grid, [cx, cy, cz] = G.n, N = L.tiles.n;
  sizesOf(L.tiles, dir, sizes);
  const lut = Float32Array.from({ length: 256 }, (_, i) => L.top * (i / 255) ** 2);
  const held = new Map();
  let bytes = 0;

  const span = (g) => {
    const lo = (v, o) => Math.max(0, Math.floor((v - o) / G.step)), hi = (v, o, n) => Math.min(n - 1, Math.floor((v - o) / G.step) + 1);
    return [lo(g.x0, G.x0), lo(g.z0, G.z0), hi(g.x0 + (g.nx - 1) * g.step, G.x0, cx), hi(g.z0 + (g.nz - 1) * g.step, G.z0, cz)];
  };
  const ids = (g) => {
    const [x0, z0, x1, z1] = span(g), out = [];
    if (x1 < x0 || z1 < z0) return out;
    for (let j = Math.floor(z0 / N); j <= Math.floor(z1 / N); j++) for (let i = Math.floor(x0 / N); i <= Math.floor(x1 / N); i++) if (L.tiles.at[`${i}_${j}`]) out.push(`${i}_${j}`);
    return out;
  };
  const load = (id) => {
    let t = held.get(id);
    if (t) { held.delete(id); held.set(id, t); return t; }
    const [off, len, f = L.tiles.file] = L.tiles.at[id], [i, j] = id.split('_').map(Number);
    t = { i, j, w: Math.min(N, cx - i * N), h: Math.min(N, cz - j * N), b: null, done: false };
    t.p = R.read(dir + f, off, len).then(inflate).then((b) => { t.b = b; if (held.get(id) === t) bytes += b.length; }, (e) => console.warn('r-tod-gi: lamps', e?.message ?? e)).finally(() => { t.done = true; });
    held.set(id, t);
    return t;
  };
  const trim = (mine) => {
    for (const [id, t] of held) { if (bytes <= KEEP) break; if (t.b && !mine.has(id)) { held.delete(id); bytes -= t.b.length; } }
  };

  return {
    /** Asks for the tiles under grid g. True when they are here. */
    need(g) { let ok = true; for (const id of ids(g)) if (!load(id).done) ok = false; return ok; },
    wait: (g) => Promise.all(ids(g).map((id) => load(id).p)),
    fill(g, out) {
      const mine = new Set(ids(g)), [x0, z0, x1, z1] = span(g);
      if (!mine.size) return false;
      // The cells under this block, as floats.
      const w = x1 - x0 + 1, h = z1 - z0 + 1, d = new Float32Array(w * h * cy * 18);
      for (const id of mine) {
        const t = held.get(id);
        if (!t?.b) continue;
        const xa = Math.max(x0, t.i * N), xb = Math.min(x1 + 1, t.i * N + t.w), za = Math.max(z0, t.j * N), zb = Math.min(z1 + 1, t.j * N + t.h), pl = t.w * t.h;
        for (let c = 0; c < 18; c++) for (let y = 0; y < cy; y++) for (let z = za; z < zb; z++) {
          let s = (c * cy + y) * pl + (z - t.j * N) * t.w + xa - t.i * N, o = ((y * h + z - z0) * w + xa - x0) * 18 + c;
          for (let x = xa; x < xb; x++, s++, o += 18) d[o] = lut[t.b[s]];
        }
      }
      trim(mine);
      let any = false;
      for (let y = 0; y < g.ny; y++) for (let z = 0; z < g.nz; z++) for (let x = 0; x < g.nx; x++) {
        const wx = g.x0 + x * g.step, wz = g.z0 + z * g.step, fx = (wx - G.x0) / G.step, fz = (wz - G.z0) / G.step;
        if (fx < 0 || fz < 0 || fx > cx - 1 || fz > cz - 1) continue;
        const up = g.y(x, y, z) - g.ground(x, z); let j = 0; while (j < cy - 2 && G.heights[j + 1] <= up) j++;
        const v = Math.min(1, Math.max(0, (up - G.heights[j]) / (G.heights[j + 1] - G.heights[j])));
        const ix = Math.min(cx - 2, fx | 0), iz = Math.min(cz - 2, fz | 0), u = fx - ix, q2 = fz - iz, o = ((y * g.nz + z) * g.nx + x) * 18;
        for (let q = 0; q < 8; q++) {
          const a = q & 1, b = (q >> 1) & 1, c = q >> 2, k = (a ? u : 1 - u) * (b ? v : 1 - v) * (c ? q2 : 1 - q2), s = (((j + b) * h + iz + c - z0) * w + ix + a - x0) * 18;
          if (k > 0) for (let e = 0; e < 18; e++) if (d[s + e] > 0) { out[o + e] += d[s + e] * k; any = true; }
        }
      }
      return any;
    },
  };
}
