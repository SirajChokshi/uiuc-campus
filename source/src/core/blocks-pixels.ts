import { chain, encodeChain, type Mip } from './bc7.ts';
import { encodeLevels, encodeWhole } from './hillclimb/walkin-encode.ts';

export type Cover = 'plain' | 'blend' | number;

export interface PictureJob {
  picture: ImageBitmap | Mip;
  bands?: ImageBitmap[];
  width: number; height: number;
  flip: boolean; srgb: boolean; grow: boolean; cover: Cover; premultiply: boolean;
}

const LIN = Float32Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const RAW = Float32Array.from({ length: 256 }, (_, i) => i / 255);
const ENC = Uint8Array.from({ length: 4097 }, (_, i) => { const v = i / 4096; return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); });
const DEC = Uint8Array.from({ length: 4097 }, (_, i) => Math.round((i / 4096) * 255));

let pad: OffscreenCanvasRenderingContext2D | null = null;
function read({ picture: p, bands, width: w, height: h }: PictureJob): Uint8Array {
  if ('data' in p) return p.data;
  if (!pad) pad = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!;
  if (pad.canvas.width !== w || pad.canvas.height !== h) { pad.canvas.width = w; pad.canvas.height = h; } else pad.clearRect(0, 0, w, h);
  pad.imageSmoothingQuality = 'high';
  if (bands) { pad.drawImage(p, 0, 0); let y = p.height; for (const b of bands) { pad.drawImage(b, 0, y); y += b.height; } }
  else pad.drawImage(p, 0, 0, w, h);
  const d = pad.getImageData(0, 0, w, h).data;
  if (w * h > 1 << 20) pad.canvas.width = pad.canvas.height = 1;
  return new Uint8Array(d.buffer, d.byteOffset, d.byteLength);
}

function turnOver(d: Uint8Array, w: number, h: number) {
  const row = w * 4, t = new Uint8Array(row);
  for (let a = 0, b = (h - 1) * row; a < b; a += row, b -= row) { t.set(d.subarray(a, a + row)); d.copyWithin(a, b, b + row); d.set(t, b); }
}

function halve(d: Uint8Array, w: number, h: number, srgb: boolean, premultiplied: boolean): Mip {
  const W = Math.max(1, w >> 1), H = Math.max(1, h >> 1), o8 = new Uint8Array(W * H * 4), dx = w > 1 ? 4 : 0, dy = h > 1 ? w * 4 : 0;
  const L = srgb ? LIN : RAW, E = srgb ? ENC : DEC, four = [0, 0, 0, 0];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * 2 * w + x * 2) * 4, o = (y * W + x) * 4;
    four[0] = i; four[1] = i + dx; four[2] = i + dy; four[3] = i + dy + dx;
    let r = 0, g = 0, b = 0, a = 0;
    for (let k = 0; k < 4; k++) { const q = four[k], c = d[q + 3], f = premultiplied ? 1 : c; r += L[d[q]] * f; g += L[d[q + 1]] * f; b += L[d[q + 2]] * f; a += c; }
    let n = premultiplied ? 4 : a;
    if (!a && !premultiplied) { for (let k = 0; k < 4; k++) { const q = four[k]; r += L[d[q]]; g += L[d[q + 1]]; b += L[d[q + 2]]; } n = 4; }
    const s = 4096 / n;
    o8[o] = E[(r * s + 0.5) | 0]; o8[o + 1] = E[(g * s + 0.5) | 0]; o8[o + 2] = E[(b * s + 0.5) | 0]; o8[o + 3] = (a + 2) >> 2;
  }
  return { data: o8, width: W, height: H };
}

function bleed(levels: Mip[]) {
  const top = levels[levels.length - 1].data;
  if (!top[3]) {
    const d = levels[0].data;
    let r = 0, g = 0, b = 0, a = 0;
    for (let i = 0; i < d.length; i += 4) { const c = d[i + 3]; r += d[i] * c; g += d[i + 1] * c; b += d[i + 2] * c; a += c; }
    if (a) { top[0] = r / a; top[1] = g / a; top[2] = b / a; }
  }
  for (let l = levels.length - 2; l >= 0; l--) {
    const { data: d, width: w, height: h } = levels[l], up = levels[l + 1];
    for (let y = 0; y < h; y++) {
      const uy = Math.min(up.height - 1, y >> 1) * up.width;
      for (let x = 0, o = y * w * 4; x < w; x++, o += 4) if (!d[o + 3]) {
        const q = (uy + Math.min(up.width - 1, x >> 1)) * 4;
        d[o] = up.data[q]; d[o + 1] = up.data[q + 1]; d[o + 2] = up.data[q + 2];
      }
    }
  }
}

const hist = new Int32Array(256), BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];

function keepCoverage({ data: d, width: w }: Mip, edge: number, want: number) {
  hist.fill(0);
  for (let i = 3; i < d.length; i += 4) hist[d[i]]++;
  const goal = want * (d.length / 4);
  let at = 255, n = 0;
  while (at > 0 && n + hist[at] < goal) n += hist[at--];
  const lo = Math.max(1, Math.ceil(edge / 3)), hi = Math.min(254, edge * 2);
  if (at > hi) { at = hi + 1; }
  if (at < lo) at = lo;
  n = 0;
  for (let a = at + 1; a < 256; a++) n += hist[a];
  const part = hist[at] ? (goal - n) / hist[at] : 0, k = edge / at;
  for (let i = 0, o = 3; o < d.length; i++, o += 4) {
    const a = d[o];
    if (!a) continue;
    let pass = a > at;
    if (a === at) pass = at > hi || (BAYER[((i % w) & 3) + ((((i / w) | 0) & 3) << 2)] + 0.5) / 16 < part;
    d[o] = pass ? Math.min(255, Math.max(edge, (a * k + 0.5) | 0)) : Math.max(Math.min(a, 1), Math.min(edge - 1, (a * k) | 0));
  }
}

export function pictureLevels(d: Uint8Array, w: number, h: number, j: Omit<PictureJob, 'picture' | 'width' | 'height'>): Mip[] {
  if (j.flip) turnOver(d, w, h);
  let clear = false;
  for (let i = 3; i < d.length; i += 4) if (d[i] !== 255) { clear = true; break; }
  const one: Mip = { data: d, width: w, height: h };
  if (!clear || (j.cover === 'plain' && !j.premultiply)) return j.grow ? chain(d, w, h, j.srgb) : [one];
  if (j.premultiply) for (let i = 0; i < d.length; i += 4) { const a = d[i + 3]; d[i] = (d[i] * a + 127) / 255; d[i + 1] = (d[i + 1] * a + 127) / 255; d[i + 2] = (d[i + 2] * a + 127) / 255; }
  const all = [one];
  while (w > 1 || h > 1) { const m = halve(all[all.length - 1].data, w, h, j.srgb, j.premultiply); all.push(m); w = m.width; h = m.height; }
  if (!j.premultiply) bleed(all);
  if (!j.grow) return [one];
  if (typeof j.cover === 'number' && !j.premultiply) {
    const edge = Math.ceil(j.cover * 255 - 1e-6);
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] >= edge) n++;
    const want = n / (d.length / 4);
    if (want > 0 && want < 1 && edge > 1 && edge < 255) for (let l = 1; l < all.length && all[l].width * all[l].height >= 64; l++) keepCoverage(all[l], edge, want);
  }
  return all;
}

export function encodePicture(j: PictureJob, encode?: (levels: Mip[], apart: boolean) => Mip[]): Mip[] {
  try {
    const d = read(j);
    if (encode && j.grow && !j.flip && !j.premultiply) { const whole = encodeWhole(d, j.width, j.height, j.srgb, j.cover !== 'plain'); if (whole) return whole; }
    const levels = pictureLevels(d, j.width, j.height, j);
    return encode ? encodeLevels(levels, !j.srgb) ?? encode(levels, !j.srgb) : encodeChain(levels);
  } finally { if (!('data' in j.picture)) j.picture.close(); if (j.bands) for (const b of j.bands) b.close(); }
}
