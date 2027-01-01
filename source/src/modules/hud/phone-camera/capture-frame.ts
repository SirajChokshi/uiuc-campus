import { frameRect, type Shot } from './types.ts';

export interface Rect { x: number; y: number; w: number; h: number }

const finite = (v: number | undefined, d: number) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : d);

export function cropOf(w: number, h: number, s: Pick<Shot, 'aspect' | 'fill'> & { center?: readonly [number, number] }, aim = s.center): Rect {
  const r = frameRect(w, h, finite(s.aspect, w / h), Math.min(1, finite(s.fill, 0.86)));
  if (aim && Number.isFinite(aim[0]) && Number.isFinite(aim[1])) { r.x = Math.max(0, Math.min(w - r.w, aim[0] * w - r.w / 2)); r.y = Math.max(0, Math.min(h - r.h, aim[1] * h - r.h / 2)); }
  const cw = Math.max(1, Math.min(w, Math.round(r.w))), ch = Math.max(1, Math.min(h, Math.round(r.h)));
  return { x: Math.max(0, Math.min(w - cw, Math.round(r.x))), y: Math.max(0, Math.min(h - ch, Math.round(r.y))), w: cw, h: ch };
}

export function fit(w: number, h: number, side: number) {
  const k = Math.min(1, side / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)) };
}

const BLACK = 6;

export function blank(px: ArrayLike<number>, step = 1): boolean {
  const n = px.length >> 2;
  for (let i = 0; i < n; i += step) {
    const o = i << 2;
    if (px[o + 3] > BLACK && (px[o] > BLACK || px[o + 1] > BLACK || px[o + 2] > BLACK)) return false;
  }
  return true;
}

export const BACKDROP = [11, 15, 23] as const;

export function unpack(src: Uint8Array, w: number, h: number, row: number, bgr: boolean, premultiplied: boolean): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(w * h * 4), r = bgr ? 2 : 0, b = bgr ? 0 : 2;
  const [br, bg, bb] = BACKDROP;
  for (let y = 0, o = 0; y < h; y++) {
    for (let x = 0, i = y * row; x < w; x++, i += 4, o += 4) {
      const a = src[i + 3];
      if (a === 255 || !premultiplied) { out[o] = src[i + r]; out[o + 1] = src[i + 1]; out[o + 2] = src[i + b]; }
      else { const k = (255 - a) / 255; out[o] = src[i + r] + br * k; out[o + 1] = src[i + 1] + bg * k; out[o + 2] = src[i + b] + bb * k; }
      out[o + 3] = 255;
    }
  }
  return out;
}

export function blankRows(src: Uint8Array, w: number, h: number, row: number, alpha: boolean): boolean {
  const sx = Math.max(1, w >> 6), sy = Math.max(1, h >> 6);
  for (let y = sy >> 1; y < h; y += sy) for (let x = sx >> 1; x < w; x += sx) {
    const i = y * row + x * 4;
    if ((!alpha || src[i + 3] > BLACK) && (src[i] > BLACK || src[i + 1] > BLACK || src[i + 2] > BLACK)) return false;
  }
  return true;
}
