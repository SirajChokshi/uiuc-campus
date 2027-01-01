import type { Cells, Rect } from '../../realism/planting-grow.ts';
import { ALPHA, BLOCKS, COLOR, DETAIL, RECTS, STRIP } from './cells.ts';

const SIZE = 2048;
const OLD: Record<string, [number, number, number]> = { hyd_head: [1536, 0, 384], hyd_a: [1024, 1280, 256], hyd_m: [1280, 1280, 256] };

export function fits(cells: Cells) {
  return !!cells.bark && !!cells.stem && !!cells.herb_core && Object.entries(OLD).every(([k, [x, y, n]]) => {
    const r = cells[k];
    return !!r && r[0] * SIZE >= x - 1 && r[2] * SIZE <= x + n + 1 && r[1] * SIZE >= y - 1 && r[3] * SIZE <= y + n + 1;
  });
}

export const rect = (name: string): Rect => {
  const [a, b, c, d] = RECTS[name];
  return [a / SIZE, b / SIZE, c / SIZE, d / SIZE];
};

async function pixels(b64: string, w: number, h: number) {
  const s = atob(b64), bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
  const img = await createImageBitmap(new Blob([bytes]), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!;
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, 0, 0, w, h);
  img.close();
  return new Uint8Array(g.getImageData(0, 0, w, h).data.buffer);
}

function paste(dst: Uint8Array, dw: number, src: Uint8Array, sw: number, k: number, alpha?: Uint8Array) {
  for (const [x, y, w, h, sx, sy] of BLOCKS) {
    const n = Math.round(w * k), rows = Math.round(h * k);
    for (let j = 0; j < rows; j++) {
      const s = ((Math.round(sy * k) + j) * sw + Math.round(sx * k)) * 4, d = ((Math.round(y * k) + j) * dw + Math.round(x * k)) * 4;
      dst.set(src.subarray(s, s + n * 4), d);
      if (alpha) for (let i = 0; i < n; i++) dst[d + i * 4 + 3] = alpha[s + i * 4];
    }
  }
}

function mean(px: Uint8Array, w: number, ch: number, x0: number, y0: number, x1: number, y1: number) {
  const k = w / SIZE;
  let sum = 0, n = 0;
  for (let y = Math.floor(y0 * k); y < y1 * k; y += 2) for (let x = Math.floor(x0 * k); x < x1 * k; x += 2) { sum += px[(y * w + x) * 4 + ch]; n++; }
  return sum / n / 255;
}

export async function overlay(color: Uint8Array, w: number, detail: Uint8Array, dw: number) {
  if (mean(detail, dw, 2, 1664, 128, 1792, 256) < 0.5 || mean(color, w, 3, 1032, 1288, 1272, 1380) > 0.02) return;
  const k = w / SIZE, kd = dw / SIZE, sw = Math.round(STRIP[0] * k), sh = Math.round(STRIP[1] * k), tw = Math.round(STRIP[0] * kd), th = Math.round(STRIP[1] * kd);
  const [c, a, d] = await Promise.all([pixels(COLOR, sw, sh), pixels(ALPHA, sw, sh), pixels(DETAIL, tw, th)]);
  paste(color, w, c, sw, k, a);
  paste(detail, dw, d, tw, kd);
}
