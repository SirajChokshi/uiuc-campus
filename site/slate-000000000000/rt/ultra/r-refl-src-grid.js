// Layout of the district reflection grid (src.json version 6), shared by the generator and the runtime.
//
// The world is cut into square tiles of `tile` metres, each N cells a side. Every cell may hold four pre-lit
// elevations ("slabs") of what stands inside it, one per direction a ray travels: 0 +x, 1 -x, 2 +z, 3 -z.
// Across a slab runs the other horizontal axis, always increasing. Depth counts from the face the ray enters.
// Only occupied columns of a slab are stored, as a strip packed into square atlas chunks.
// Trees stand apart as upright cards that turn to face each ray.
//
// src.json: { version: 6, grid, tiles: { x0, z0, n, nx, nz, file, at: { "i_j": [off, len] } }, chunks: { "i_j": count },
//   floor, sun, light, amb, relight, bounds, layers }. A tile holds four u32 lengths, then the deflated table, a WebP
//   of premultiplied colour, a WebP of coverage at half size and a WebP relight map at a quarter, PER chunks a row.

export const GRID = {
  rev: 2,
  tile: 128, cell: 8, m: 0.25,
  // Rows of a strip: up to `low` metres at full detail, up to `mid` at half, up to `high` at a quarter.
  low: 10, mid: 26, high: 66, foot: 1,
  cols: 4,          // columns across a slab, each with its own depth and top
  chunk: 256,       // texels a side of an atlas chunk
  ground: 1,        // metres per texel of the ground map, kept in the corner of chunk 0
  range: 1.5,
  reach: 3,         // metres a slab may reach past either face of its cell
};
export const N = GRID.tile / GRID.cell;
export const SW = GRID.cell / GRID.m;              // texels across a cell
export const CPX = SW / GRID.cols;                 // texels across a column
export const LOW = GRID.low / GRID.m;
export const MID = LOW + (GRID.mid - GRID.low) / (GRID.m * 2);
export const ROWS = MID + (GRID.high - GRID.mid) / (GRID.m * 4);
export const GN = GRID.tile / GRID.ground;
export const PER = 8;
// Relight map: one texel per AUX x AUX of the atlas. r share of direct sun in the baked light, g glazing,
// b ambient light over the mean sky (sqrt of v / AUXA). Sixteen of them fill one atlas chunk at run time.
export const AUX = 4, AUXA = 2;

/** Rows above the foot for a height over the ground. */
export const rowOf = (h) => {
  const y = h + GRID.foot, { m, low, mid } = GRID;
  return y < low ? y / m : y < mid ? LOW + (y - low) / (m * 2) : MID + (y - mid) / (m * 4);
};
export const heightOf = (r) => (r < LOW ? r * GRID.m : r < MID ? GRID.low + (r - LOW) * GRID.m * 2 : GRID.mid + (r - MID) * GRID.m * 4) - GRID.foot;

// Table of a tile, u32 words, CW per cell: ground (f32), then three per direction:
//   w0: chunk 8 | x/8 5 | y/8 5 | rows/8 5 | first column 2 | columns-1 2 | turn 4 | leafy 1      (0: empty)
//       turn: angle of the walls off the slab's axis, (v - 8) * TURN radians toward the axis across
//   w1: depth of the four columns, u8 each over -reach .. cell + reach
//   w2: top of the four columns over the ground, u8 each in units of TOPQ metres
// then up to three cards reaching into the cell, 1 + index in 10 bits each.
// Cards follow the cells, KW words each, at most KMAX:
//   k0: chunk 8 | x/8 5 | y/8 5 | width/8 4 | height/8 4 | coarse 1 (texels twice as large)
//   k1: x 16 | z 16 of the centre, over -KEDGE .. tile + KEDGE
//   k2: height of the card's foot (f32)
//   k3: gain for rays travelling +x, -x, +z, -z, u8 each over 0..2
export const CW = 14, TOPQ = 0.3, TURN = 0.12;
export const WORDS = N * N * CW;
export const KW = 4, KMAX = 512, KEDGE = 32, CARD = 0.25;
export const SLOT = WORDS + KW * KMAX;
export const depthOf = (v) => Math.round(((v + GRID.reach) / (GRID.cell + 2 * GRID.reach)) * 255);
export const packAt = (chunk, x, y, rows, c0, nc, turn = 0, leafy = false) => {
  const t = Math.max(0, Math.min(15, 8 + Math.round(turn / TURN)));
  return (chunk | ((x >> 3) << 8) | ((y >> 3) << 13) | ((rows >> 3) << 18) | (c0 << 23) | ((nc - 1) << 25) | (t << 27) | ((leafy ? 1 : 0) << 31)) >>> 0;
};
export const packCard = (chunk, x, y, w, h, coarse) => (chunk | ((x >> 3) << 8) | ((y >> 3) << 13) | ((w >> 3) << 18) | ((h >> 3) << 22) | ((coarse ? 1 : 0) << 26)) >>> 0;
export const packXZ = (x, z) => { const q = (v) => Math.max(0, Math.min(65535, Math.round(((v + KEDGE) / (GRID.tile + 2 * KEDGE)) * 65535))); return (q(x) | (q(z) << 16)) >>> 0; };

// Night emission, optional and kept apart so that it loads only after dark. src.json then names its index in `emit`.
// src-emit.json: { version: 1, range, div, meta, tiles: { x0, z0, file, at: { "i_j": [off, len] } }, pages: { "i_j": count } }
// with the keys of src.json. A tile holds a u32 count, that many u32 chunk indices and a WebP of those chunks at
// 1/EMIT_DIV of their size, PER a row, holding sRGB of radiance / range.
export const EMIT_DIV = 2;
