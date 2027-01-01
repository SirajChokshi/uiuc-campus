// Turns one page of the reflection atlas into a mip chain, BC7-compressed where asked. Runs in a worker.
import { encodeBC7 } from '../load-tex.js';
import { GRID, PER, AUX, EMIT_DIV } from './r-refl-src-grid.js';

const LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const ENC = Uint8Array.from({ length: 4097 }, (_, i) => { const v = i / 4096; return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); });

async function pixels(blob, w, h) {
  const b = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  w ??= b.width; h ??= b.height;
  const g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
  g.drawImage(b, 0, 0, w, h); b.close();
  return new Uint8Array(g.getImageData(0, 0, g.canvas.width, g.canvas.height).data.buffer);
}
function halve(d, w, h) {
  const W = w >> 1, H = h >> 1, o = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * 2 * w + x * 2) * 4, j = i + w * 4, k = (y * W + x) * 4;
    for (let c = 0; c < 3; c++) o[k + c] = ENC[((LIN[d[i + c]] + LIN[d[i + 4 + c]] + LIN[d[j + c]] + LIN[d[j + 4 + c]]) * 1024) | 0];
    o[k + 3] = (d[i + 3] + d[i + 7] + d[j + 3] + d[j + 7] + 2) >> 2;
  }
  return o;
}

/** Returns [{ w, h, data }] per mip. */
export async function packPage({ color, cover, w, h, skip, mips, bc }) {
  let [px, cov] = await Promise.all([pixels(color), pixels(cover)]);
  for (let i = 3; i < px.length; i += 4) px[i] = cov[i - 3];
  cov = null;
  for (let k = 0; k < skip; k++) { px = halve(px, w, h); w >>= 1; h >>= 1; }
  const out = [];
  for (let m = 0; m < mips; m++) {
    out.push({ w, h, data: bc ? encodeBC7(px, w, h, false) : px });
    if (m + 1 < mips) { px = halve(px, w, h); w >>= 1; h >>= 1; }
  }
  return out;
}

/** Decodes one tile of the district grid: its cell table and mip chains for its atlas chunks, then for its relight maps. */
export async function packTile(b, { n, skip, mips, bc, emit }) {
  if (emit) return packEmit(b, { skip, mips, bc });
  const L = new Uint32Array(b, 0, 4), size = GRID.chunk, W = Math.min(n, PER) * size, H = Math.ceil(n / PER) * size;
  const part = (i) => new Blob([new Uint8Array(b, 16 + L.slice(0, i).reduce((s, v) => s + v, 0), L[i])], i ? { type: 'image/webp' } : {});
  const [tab, px, cov, aux] = await Promise.all([
    new Response(part(0).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer(),
    pixels(part(1)), pixels(part(2), W, H), pixels(part(3)),
  ]);
  const chunks = [];
  const chain = (d) => {
    let w = size;
    for (let s = 0; s < skip; s++) { d = halve(d, w, w); w >>= 1; }
    const levels = [];
    for (let m = 0; m < mips; m++) {
      levels.push({ w, data: bc ? encodeBC7(d, w, w, false) : d });
      if (m + 1 < mips) { d = halve(d, w, w); w >>= 1; }
    }
    chunks.push(levels);
  };
  for (let k = 0; k < n; k++) {
    const d = new Uint8Array(size * size * 4), ox = (k % PER) * size, oy = Math.floor(k / PER) * size;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const i = ((oy + y) * W + ox + x) * 4, q = (y * size + x) * 4;
      // Coverage comes at half size. The colour's own edges sharpen it and clear compression haze.
      const top = Math.max(px[i], px[i + 1], px[i + 2]), v = cov[i];
      const a = top < 6 && v < 200 ? 0 : v < 40 && top < 24 ? 0 : v > 200 || (v > 90 && top > 40) ? 255 : Math.max(v, top > 24 ? 128 : 0);
      if (a) { d[q] = px[i]; d[q + 1] = px[i + 1]; d[q + 2] = px[i + 2]; d[q + 3] = a; }
    }
    chain(d);
  }
  // The bytes go in as they are; the shader undoes the sRGB decode.
  const A = size / AUX, AW = W / AUX;
  for (let g = 0; g < n; g += AUX * AUX) {
    const d = new Uint8Array(size * size * 4).fill(255);
    for (let k = g; k < Math.min(n, g + AUX * AUX); k++) {
      const sx = (k % PER) * A, sy = Math.floor(k / PER) * A, j = k - g, tx = (j % AUX) * A, ty = Math.floor(j / AUX) * A;
      for (let y = 0; y < A; y++) d.set(aux.subarray(((sy + y) * AW + sx) * 4, ((sy + y) * AW + sx + A) * 4), ((ty + y) * size + tx) * 4);
    }
    chain(d);
  }
  return { tab: new Uint32Array(tab), chunks };
}

/** Decodes the night emission of one tile: four chunks to an atlas layer, and the chunk each quarter holds. */
async function packEmit(b, { skip, mips, bc }) {
  const n = new Uint32Array(b, 0, 1)[0], which = Array.from(new Uint32Array(b, 4, n));
  const px = await pixels(new Blob([new Uint8Array(b, 4 + n * 4)], { type: 'image/webp' }));
  const size = GRID.chunk, A = size / EMIT_DIV, W = Math.min(n, PER) * A, chunks = [];
  for (let g = 0; g < n; g += 4) {
    let d = new Uint8Array(size * size * 4), w = size;
    for (let i = 3; i < d.length; i += 4) d[i] = 255;
    for (let k = g; k < Math.min(n, g + 4); k++) {
      const sx = (k % PER) * A, sy = Math.floor(k / PER) * A, j = k - g, tx = (j & 1) * A, ty = (j >> 1) * A;
      for (let y = 0; y < A; y++) d.set(px.subarray(((sy + y) * W + sx) * 4, ((sy + y) * W + sx + A) * 4), ((ty + y) * size + tx) * 4);
    }
    for (let s = 0; s < skip; s++) { d = halve(d, w, w); w >>= 1; }
    const levels = [];
    for (let m = 0; m < mips; m++) {
      levels.push({ w, data: bc ? encodeBC7(d, w, w, false) : d });
      if (m + 1 < mips) { d = halve(d, w, w); w >>= 1; }
    }
    chunks.push(levels);
  }
  return { which, chunks };
}
