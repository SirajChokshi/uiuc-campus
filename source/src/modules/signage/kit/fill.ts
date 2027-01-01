export const GUTTER = 4;
export interface Fill { w: number; h: number; wrapS: boolean; wrapT: boolean }
export interface Filled { px: Uint32Array; mean: number }

const edge = (v: number, n: number, wrap: boolean) => (wrap ? (v + n) % n : v < 0 ? 0 : v >= n ? n - 1 : v);

export function meanOf(px: Uint8ClampedArray) {
  let sum = 0, n = 0;
  for (let i = 0; i < px.length; i += 4 * 7, n++) sum += (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255;
  return Math.pow(sum / Math.max(1, n), 2.2);
}

export function pixelsIn(g: OffscreenCanvasRenderingContext2D, img: CanvasImageSource, f: Fill) {
  const w = f.w - 2 * GUTTER, h = f.h - 2 * GUTTER;
  g.clearRect(0, 0, w, h);
  g.drawImage(img, 0, 0, w, h);
  return g.getImageData(0, 0, w, h).data;
}

export function pad(px: Uint8ClampedArray, f: Fill, dst: Uint32Array, at = 0, stride = f.w) {
  const w = f.w - 2 * GUTTER, h = f.h - 2 * GUTTER, src = new Uint32Array(px.buffer, px.byteOffset, w * h);
  for (let y = 0; y < f.h; y++) {
    const row = edge(y - GUTTER, h, f.wrapT) * w, o = at + y * stride;
    dst.set(src.subarray(row, row + w), o + GUTTER);
    for (let i = 0; i < GUTTER; i++) { dst[o + i] = src[row + edge(i - GUTTER, w, f.wrapS)]; dst[o + GUTTER + w + i] = src[row + edge(w + i, w, f.wrapS)]; }
  }
  return dst;
}
