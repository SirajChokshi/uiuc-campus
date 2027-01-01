import type { Win } from '../style.ts';
import { ALL, L, R, T, type Pen } from '../realism/facades-mesh.ts';

const FIT = { frame: 0.1, recess: 0.4 } as const;
const lightOf = (w: Win) => (w.group > 1 ? w.w / w.group - 0.24 : w.w);
function fitted(w: Win, full: number, share: number) {
  const pitch = w.w / w.group;
  if (!(w.group > 1) || pitch >= 0.8) return full;
  const slim = Math.min(full, lightOf(w) * share);
  return slim + (full - slim) * Math.max(0, (pitch - 0.62) / 0.18);
}

export const sightOf = (w: Win, fw: number, W: number, H: number) => Math.max(fw * 1.1, Math.min(fitted(w, fw * 1.4, FIT.frame * 1.4), Math.min(W, H) * 0.07));

export const barOf = (w: Win, fw: number) => Math.min(0.085, Math.max(0.06, fitted(w, fw * 1.2, FIT.frame * 1.2)));

export function mullion(P: Pen, s: number, w: number, y0: number, y1: number, o: number, g: number, ao: number) {
  const h = w / 2, mid = g + (o - g) * 0.4;
  P.front(s - h, s + h, y0, y1, mid, ao * 0.6);
  P.post(s, w * 0.55, y0, y1, o, mid, ao);
}

export function stepped(P: Pen, a: number, b: number, lo: number, hi: number, w: number, o: number, g: number, ao: number, wb = w, lean = false) {
  const f = w * 0.55, fb = wb * 0.6, k = w * 0.08, mid = g + (o - g) * 0.45;
  P.ring(a, b, lo, hi, o, f, o, true, ao, ao, ALL, 0.86, fb);
  P.ring(a + f, b - f, lo + fb, hi - f, o, k, mid, true, ao * 0.55, ao * 0.35, lean ? L | R | T : ALL, 0.8);
  P.ring(a + f + k, b - f - k, lo + fb + k, hi - f - k, mid, w - f - k, mid - 0.006, true, ao * 0.82, ao * 0.7, ALL, 0.85, wb - fb - k);
  if (!lean) P.ring(a + w, b - w, lo + wb, hi - w, mid - 0.006, 0, g, true, ao * 0.6, ao * 0.4, L | R);
}
