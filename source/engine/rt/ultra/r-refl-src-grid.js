





export const GRID = {
  rev: 2,
  tile: 128, cell: 8, m: 0.25,
  low: 10, mid: 26, high: 66, foot: 1,
  cols: 4,
  chunk: 256,
  ground: 1,
  range: 1.5,
  reach: 3,
};
export const N = GRID.tile / GRID.cell;
export const SW = GRID.cell / GRID.m;
export const CPX = SW / GRID.cols;
export const LOW = GRID.low / GRID.m;
export const MID = LOW + (GRID.mid - GRID.low) / (GRID.m * 2);
export const ROWS = MID + (GRID.high - GRID.mid) / (GRID.m * 4);
export const GN = GRID.tile / GRID.ground;
export const PER = 8;

export const AUX = 4, AUXA = 2;

export const rowOf = (h) => {
  const y = h + GRID.foot, { m, low, mid } = GRID;
  return y < low ? y / m : y < mid ? LOW + (y - low) / (m * 2) : MID + (y - mid) / (m * 4);
};
export const heightOf = (r) => (r < LOW ? r * GRID.m : r < MID ? GRID.low + (r - LOW) * GRID.m * 2 : GRID.mid + (r - MID) * GRID.m * 4) - GRID.foot;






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



export const EMIT_DIV = 2;
