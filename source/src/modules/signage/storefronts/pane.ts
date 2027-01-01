import type { Controls } from '../controls.ts';
import type { Frontage } from '../layout.ts';
import { clamp } from '../util.ts';

const MARGIN = 0.14;

export interface PaneSpot { mid: number; v: number; w: number; h: number }

export function anchoredPane(f: Pick<Frontage, 'ox' | 'oz' | 'tx' | 'tz'>, c: Controls, bays: number[][], runs: () => number[][], bay: number, lo: number, hi: number): PaneSpot | undefined {
  if (c.mount !== 'window' || !c.at) return;
  const u = (c.at[0] - f.ox) * f.tx + (c.at[1] - f.oz) * f.tz;
  const panes = bays.length ? bays : runs().flatMap(([a, e]) => {
    const n = Math.max(1, Math.round((e - a) / bay)), k = (e - a) / n;
    return Array.from({ length: n }, (_, i) => [a + i * k, a + (i + 1) * k]);
  });
  const off = ([a, e]: number[]) => Math.abs((a + e) / 2 - u);
  const pane = panes.reduce<number[] | undefined>((m, q) => (!m || off(q) < off(m) ? q : m), undefined);
  if (!pane) return;
  const roomW = pane[1] - pane[0] - 2 * MARGIN, roomH = hi - lo;
  if (roomW < 0.4 || roomH < 0.2) return;
  const w = Math.min(c.w ?? roomW, roomW), h = Math.min(c.h ?? 0.6, roomH);
  return { mid: (pane[0] + pane[1]) / 2, v: clamp(c.y ?? 1.35, lo, hi - h), w, h };
}
