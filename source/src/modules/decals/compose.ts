import type { Blend, Maps } from './catalog.ts';
import { soften, type Wash } from './mf-wear-scan.ts';

export interface TileJob {
  key: string;
  w: number; h: number;
  crop: [number, number, number, number];
  mode: Blend | 'auto';
  solid: boolean; turned: boolean; dx: boolean; relief: boolean; roughness: number;
  wash?: Wash;
}
export interface Job { files: Partial<Record<keyof Maps, Blob>>; tiles: TileJob[] }
export interface Tile { key: string; color: Uint8Array;   surface: Uint8Array | null; blend: Blend; avg: [number, number, number] }

const LIN = Float32Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
const srgb = (v: number) => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.min(1, v) ** (1 / 2.4) - 0.055));
const BACKING = 0.4;
const DARK = 0.14;
const luma = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

let ctx: OffscreenCanvasRenderingContext2D | null = null;
function read(img: ImageBitmap, t: TileJob, w: number, h: number) {
  if (!ctx || ctx.canvas.width < w || ctx.canvas.height < h) {
    const c = new OffscreenCanvas(Math.max(w, ctx?.canvas.width ?? 0), Math.max(h, ctx?.canvas.height ?? 0));
    ctx = c.getContext('2d', { willReadFrequently: true })!;
  }
  const g = ctx, [cx, cy, cw, ch] = t.crop, iw = img.width, ih = img.height;
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h); g.imageSmoothingQuality = 'high';
  if (t.turned) { g.setTransform(0, 1, -1, 0, w, 0); g.drawImage(img, cx * iw, cy * ih, cw * iw, ch * ih, 0, 0, h, w); }
  else g.drawImage(img, cx * iw, cy * ih, cw * iw, ch * ih, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data;
  return new Uint8Array(d.buffer, d.byteOffset, d.byteLength);
}

async function decode(b: Blob | undefined, longest: number) {
  if (!b) return null;
  const img = await createImageBitmap(b, { colorSpaceConversion: 'none' });
  const k = longest / Math.max(img.width, img.height);
  if (k > 0.75) return img;
  const out = await createImageBitmap(img, { resizeWidth: Math.max(1, Math.round(img.width * k)), resizeHeight: Math.max(1, Math.round(img.height * k)), resizeQuality: 'high' });
  img.close();
  return out;
}

export async function compose({ files, tiles }: Job): Promise<Tile[]> {
  const need = Math.max(...tiles.map((t) => Math.max(t.turned ? t.h : t.w, t.turned ? t.w : t.h) / Math.max(t.crop[2], t.crop[3])));
  const soft = (b: Blob | undefined, n: number) => decode(b, n).catch(() => null);
  const relief = tiles.some((t) => t.relief);
  const [base, nrm, orm, rgh, srf] = await Promise.all([decode(files.base, need), ...(relief ? [soft(files.normal, need / 2), soft(files.orm, need / 2), soft(files.rough, need / 2), soft(files.surface, need / 2)] : [null, null, null, null])]);
  const out: Tile[] = [];
  for (const t of tiles) {
    const color = read(base!, t, t.w, t.h), [w2, h2] = [t.w / 2, t.h / 2];
    let sum = [0, 0, 0], wsum = 0, clear = false;
    for (let i = 0; i < color.length; i += 4) {
      const a = color[i + 3]; if (a < 255) clear = true;
      if (a < 6) { color[i + 3] = 0; continue; }
      sum[0] += LIN[color[i]] * a; sum[1] += LIN[color[i + 1]] * a; sum[2] += LIN[color[i + 2]] * a; wsum += a;
    }
    if (!wsum || (!clear && !t.solid)) continue;
    sum = sum.map((v) => v / wsum);
    const lum = luma(sum[0], sum[1], sum[2]);
    const mode = t.wash && t.mode === 'cover' && lum < DARK ? 'auto' : t.mode;
    const blend: Blend = mode === 'auto' ? (lum < DARK ? 'multiply' : 'cover') : mode;
    let avg = sum.map(srgb) as [number, number, number];
    if (blend === 'multiply') {
      const auto = mode === 'auto', ref = auto ? BACKING : 1;
      const k = sum.map((v) => Math.min(0.5, ((t.wash ? lum + (v - lum) * 0.6 : v) / ref) * 0.7)), gain = 1 / (1 - Math.min(0.7, (lum / ref) * 0.7));
      avg = k.map(srgb) as [number, number, number];
      for (let i = 0; i < color.length; i += 4) {
        const a = color[i + 3];
        if (a) {
          const trust = Math.min(1, a / 128), l = luma(LIN[color[i]], LIN[color[i + 1]], LIN[color[i + 2]]);
          const dark = Math.max(0, 1 - Math.min(1, (lum + (l - lum) * trust) / ref));
          color[i + 3] = Math.min(255, Math.round(a * dark * gain));
        }
        color[i] = avg[0]; color[i + 1] = avg[1]; color[i + 2] = avg[2];
      }
      if (t.wash) soften(color, t.w, t.h, t.wash, 1 - luma(k[0], k[1], k[2]));
      out.push({ key: t.key, color, surface: null, blend, avg });
      continue;
    }
    fill(color, t.w, t.h, avg);
    if (t.wash) soften(color, t.w, t.h, t.wash, 1);
    let surface: Uint8Array | null = null;
    if (t.relief) {
      const n = w2 * h2, ormPx = orm ? read(orm, t, w2, h2) : null, N = nrm ? read(nrm, t, w2, h2) : null, Rg = rgh ? read(rgh, t, w2, h2) : null, S = srf ? read(srf, t, w2, h2) : null;
      surface = new Uint8Array(n * 4);
      for (let y = 0, p = 0; y < h2; y++) for (let x = 0; x < w2; x++, p += 4) {
        const c = (y * 2 * t.w + x * 2) * 4, cover = Math.min(1, (color[c + 3] + color[c + 7]) / 256);
        let nx = 0, ny = 0, r = t.roughness * 255, m = 0;
        if (S) { nx = S[p] - 128; ny = S[p + 1] - 128; r = S[p + 2]; }
        else {
          if (N) { nx = N[p] - 128; ny = (N[p + 1] - 128) * (t.dx ? -1 : 1); }
          if (ormPx) { r = ormPx[p + 1]; m = ormPx[p + 2]; } else if (Rg) r = Rg[p];
        }
        if (t.turned) [nx, ny] = [ny, -nx];
        surface[p] = 128 + nx * cover; surface[p + 1] = 128 + ny * cover; surface[p + 2] = Math.max(12, r); surface[p + 3] = m;
      }
      if (ormPx && occludes(ormPx, color, w2, h2)) for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) {
        const o = 0.4 + (0.6 * ormPx[((y >> 1) * w2 + (x >> 1)) * 4]) / 255, c = (y * t.w + x) * 4;
        if (o < 0.99) { color[c] *= o; color[c + 1] *= o; color[c + 2] *= o; }
      }
    }
    out.push({ key: t.key, color, surface, blend, avg });
  }
  for (const i of [base, nrm, orm, rgh, srf]) i?.close();
  return out;
}

function occludes(orm: Uint8Array, color: Uint8Array, w: number, h: number) {
  let sum = 0, n = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (color[(y * 2 * w * 2 + x * 2) * 4 + 3] > 32) { sum += orm[(y * w + x) * 4]; n++; }
  return n > 0 && sum / n > 128;
}

function fill(c: Uint8Array, w: number, h: number, avg: number[]) {
  const B = 8, bw = Math.ceil(w / B), bh = Math.ceil(h / B);
  let acc = new Float32Array(bw * bh * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, a = c[i + 3]; if (a < 128) continue;
    const o = ((y >> 3) * bw + (x >> 3)) * 4; acc[o] += c[i]; acc[o + 1] += c[i + 1]; acc[o + 2] += c[i + 2]; acc[o + 3]++;
  }
  for (let i = 0; i < acc.length; i += 4) if (acc[i + 3]) { const n = acc[i + 3]; acc[i] /= n; acc[i + 1] /= n; acc[i + 2] /= n; acc[i + 3] = 1; }
  for (let pass = 0; pass < 4; pass++) {
    const next = acc.slice();
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
      const o = (y * bw + x) * 4; if (acc[o + 3]) continue;
      let r = 0, g = 0, b = 0, n = 0;
      for (let j = Math.max(0, y - 1); j <= Math.min(bh - 1, y + 1); j++) for (let k = Math.max(0, x - 1); k <= Math.min(bw - 1, x + 1); k++) {
        const q = (j * bw + k) * 4; if (acc[q + 3]) { r += acc[q]; g += acc[q + 1]; b += acc[q + 2]; n++; }
      }
      if (n) { next[o] = r / n; next[o + 1] = g / n; next[o + 2] = b / n; next[o + 3] = 1; }
    }
    acc = next;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, a = c[i + 3]; if (a >= 128) continue;
    const o = ((y >> 3) * bw + (x >> 3)) * 4, f = a / 128, src = acc[o + 3] ? acc : avg, s = acc[o + 3] ? o : 0;
    for (let k = 0; k < 3; k++) c[i + k] = src[s + k] + (c[i + k] - src[s + k]) * f * f;
  }
}
