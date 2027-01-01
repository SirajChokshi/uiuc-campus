import type { Sheet } from '../blur/dressing-signs.ts';

export function blockSheet(s: Sheet, w: number, h: number): Sheet {
  if (!((s.w | s.h) & 3)) return s;
  let W = Math.floor(s.w / 4) * 4;
  if (s.keep >= 1) {
    while (W > 4 && (h * W) % (4 * w)) W -= 4;
    return W > s.w * 0.95 ? { scale: W / w, w: W, h: (h * W) / w, keep: 1 } : s;
  }
  const scale = W === s.w ? s.scale : W / w, H = Math.ceil((s.h * scale) / s.scale / 4 - 1e-6) * 4;
  return { scale, w: W, h: H, keep: H / (h * scale) };
}
