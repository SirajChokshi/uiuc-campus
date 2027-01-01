




export const LAYERS = 5, CHANNELS = LAYERS * 4, TILE = 32;
export const INDEX = 'ultra/gi/shade/wshade.json';

export const SIDE = 576, SLACK = 72;

export const first = (o, cell) => Math.round(o / cell);

export function extent(M, i, j) {
  const n = M.tiles.n, ax = (M.i0 + i) * n - first(M.x0, M.cell), ay = (M.j0 + j) * n - first(M.z0, M.cell);
  const x = Math.max(0, ax), y = Math.max(0, ay);
  return [x, y, Math.min(M.w, ax + n) - x, Math.min(M.h, ay + n) - y];
}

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

export async function unpack({ r, list }, get, inflate) {
  const b = await get(r);
  return { tiles: await Promise.all(list.map(async ([off, len, w, h]) => decode(await inflate(b.slice(off, off + len)), w, h))) };
}
