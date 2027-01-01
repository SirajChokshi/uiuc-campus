// Tiled form of the five-layer 2.5D light map (shade/gi.bin). Written by bake/wshade-tiles.mjs, streamed by gi-wshade.js.
//
// shade.json: gi = { x0, z0, w, h, cell, index } with `index` relative to the data root.
// index: { version: 1, x0, z0, w, h, cell, i0, j0, tiles: { n, nx, nz, file, at: { "i_j": [off, len, file?] } } }.
// World texel (a, b) starts at (a·cell, b·cell). Tile (i, j) covers world texels from ((i0 + i)·n, (j0 + j)·n) and
// stores only those inside the map. Each range is one deflate-raw stream: for each of the 20 channels, x fastest,
// every half-float bit pattern less the one above it (the one to its left in the first row), modulo 65536.
// All high bytes come first, then all low bytes.

export const LAYERS = 5, CHANNELS = LAYERS * 4, TILE = 32;
export const INDEX = 'ultra/gi/shade/wshade.json';

/** Texels per side of the resident window and how far the eye may stray from its middle, in metres. */
export const SIDE = 576, SLACK = 72;

/** World texel of the map's first column and row. */
export const first = (o, cell) => Math.round(o / cell);

/** The part of tile (i, j) inside the map, in map texels: [x, y, w, h]. */
export function extent(M, i, j) {
  const n = M.tiles.n, ax = (M.i0 + i) * n - first(M.x0, M.cell), ay = (M.j0 + j) * n - first(M.z0, M.cell);
  const x = Math.max(0, ax), y = Math.max(0, ay);
  return [x, y, Math.min(M.w, ax + n) - x, Math.min(M.h, ay + n) - y];
}

/** v: w × h × 5 texels of four halves, laid out as the map. */
export function encode(v, w, h) {
  const per = w * h, k = per * CHANNELS, out = new Uint8Array(k * 2);
  let q = 0;
  for (let l = 0; l < LAYERS; l++) for (let c = 0; c < 4; c++) {
    const o = l * per * 4 + c;
    for (let y = 0, t = o; y < h; y++) for (let x = 0; x < w; x++, t += 4, q++) {
      const d = (v[t] - (y ? v[t - w * 4] : x ? v[t - 4] : 0)) & 0xffff;
      out[q] = d >> 8; out[k + q] = d & 255;
    }
  }
  return out;
}

export function decode(b, w, h) {
  const per = w * h, k = per * CHANNELS;
  if (b.length !== k * 2) throw new Error(`wshade: tile holds ${b.length} bytes, not ${k * 2}`);
  const v = new Uint16Array(k);
  let q = 0;
  for (let l = 0; l < LAYERS; l++) for (let c = 0; c < 4; c++) {
    const o = l * per * 4 + c;
    for (let y = 0, t = o; y < h; y++) for (let x = 0; x < w; x++, t += 4, q++) {
      v[t] = (((b[q] << 8) | b[k + q]) + (y ? v[t - w * 4] : x ? v[t - 4] : 0)) & 0xffff;
    }
  }
  return v;
}

/** Worker side: decodes the tiles [off, len, w, h] inside one range. */
export async function unpack({ r, list }, get, inflate) {
  const b = await get(r);
  return { tiles: await Promise.all(list.map(async ([off, len, w, h]) => decode(await inflate(b.slice(off, off + len)), w, h))) };
}
