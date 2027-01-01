import type { Door } from '../model.ts';
import type { Win } from '../style.ts';

export const BAND_GAP = 0.12, BAND_MOST = 1;

export const bandTop = (w: Pick<Win, 'sill' | 'h' | 'floorH'>) => Math.min(w.floorH - 0.15, w.sill + w.h + BAND_GAP + BAND_MOST);

export const bandCapped = (w: Pick<Win, 'sill' | 'h' | 'floorH'>) => bandTop(w) < w.floorH - 0.15 - 1e-3;

const JAMB = 0.25;

export interface Bays { s0: number; s1: number; n: number; bw: number; a: number }

export function besideDoors(s0: number, s1: number, n: number, bw: number, a: number, w: Win, doors: Door[]): Bays[] | undefined {
  const shop = doors.filter((o) => o.kind === 'store' && !o.wall.arc && !o.seat && o.s >= s0 && o.s <= s1);
  if (!shop.length || n < 1) return;
  const hw = Math.min(w.w, bw) / 2;
  const crosses = shop.some((o) => {
    const half = o.w / 2 + 0.1;
    for (let i = 0; i < n; i++) { const d = Math.abs(o.s - (a + (i + 0.5) * bw)); if (d < hw + half && d + half > hw) return true; }
    return false;
  });
  if (!crosses) return;
  const least = w.w + 0.2, out: Bays[] = [];
  let from = s0;
  const take = (p: number, q: number) => {
    const L = q - p, k = Math.min(n, Math.floor(L / least), Math.max(1, Math.round(L / bw)));
    if (k >= 1) out.push({ s0: p, s1: q, n: k, bw: 0, a: 0 });
  };
  for (const o of [...shop].sort((p, q) => p.s - q.s)) {
    take(from, Math.min(s1, o.s - o.w / 2 - JAMB));
    from = Math.max(from, o.s + o.w / 2 + JAMB);
  }
  take(from, s1);
  let count = out.reduce((t, b) => t + b.n, 0);
  if (!count || count < n - 1) return;
  while (count-- > n) out.reduce((p, q) => ((q.s1 - q.s0) / q.n < (p.s1 - p.s0) / p.n ? q : p)).n--;
  for (const b of out) if (b.n) { const L = b.s1 - b.s0; b.bw = Math.min(L / b.n, Math.max(bw, least)); b.a = b.s0 + (L - b.n * b.bw) / 2; }
  return out.filter((b) => b.n);
}
