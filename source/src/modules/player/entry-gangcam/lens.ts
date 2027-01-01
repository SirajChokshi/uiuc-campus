export interface Mark {
  key: object;
  x: number; y: number; z: number;
  w: number;
  hot: number;
  target: boolean;
  held: number;
  seen: number;
}

export interface Lens { tx: number; ty: number; mapX: number; mapY: number }

export function placeMap(L: Lens, w: number, h: number) {
  const v = Math.min(w, h) / 100, em = Math.min(28, Math.max(11, 1.3 * v + 4.5)), pad = Math.min(48, Math.max(10, 2.6 * v));
  L.mapX = Math.min(-0.5, ((pad + 19 * em) / w) * 2 - 1);
  L.mapY = Math.min(-0.3, ((pad + 16.5 * em) / h) * 2 - 1);
}

const HALF = 0.4, LOW = 0.4, HIGH = 1.75;

export function need(L: Lens, x: number, f: number, y: number, pitch: number, fill: number) {
  const c = Math.cos(pitch), s = Math.sin(pitch), wide = (Math.abs(x) + HALF) / (L.tx * fill), tall = L.ty * fill;
  const a = y + LOW, b = y + HIGH;
  const lo = Math.max(wide, Math.abs(f * s + a * c) / tall) - (f * c - a * s);
  const hi = Math.max(wide, Math.abs(f * s + b * c) / tall) - (f * c - b * s);
  return Math.max(lo, hi);
}

export function clearOfMap(L: Lens, x: number, f: number, y: number, pitch: number) {
  if (x >= 0) return 0;
  const c = Math.cos(pitch), s = Math.sin(pitch), h = y + 0.6, depth = f * c - h * s, up = f * s + h * c;
  if (up >= 0) return 0;
  const above = up / (L.mapY * L.ty) - depth, beside = (x - HALF * 0.7) / (L.mapX * L.tx) - depth;
  return Math.max(0, Math.min(above, beside));
}
