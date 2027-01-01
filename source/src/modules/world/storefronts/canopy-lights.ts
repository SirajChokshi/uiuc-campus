import type { XZ } from '../../../core/data.ts';
import type { Quality } from '../../../core/types.ts';
import { place, type Station } from '../fuel/plan.ts';
import type { Light } from '../infra/types.ts';
import { clamp, dist, edgeDist, inRing } from '../util.ts';
import { canopyFrame, toWorld } from './canopy-frame.ts';

export const MOST_LAMPS: Record<Quality, number> = { low: 3, medium: 4, high: 5, ultra: 5 };
const REACH = 13;
const COLOR = 0xfff4e6;
const LEVEL = 0.078;
const DROP = 0.1;

export function baysOf(rows: number[], hv: number): number[] {
  if (!rows.length) return [0];
  const out: number[] = [], inset = Math.min(2.2, hv / 2);
  const outer = (side: number, row: number) => {
    const gap = hv - side * row;
    if (gap >= 2.4 || rows.length === 1) out.push(side * Math.min(hv - inset, side * row + gap / 2));
  };
  outer(-1, rows[0]);
  for (let i = 1; i < rows.length; i++) {
    const gap = rows[i] - rows[i - 1], n = Math.max(1, Math.round(gap / 12));
    for (let j = 0; j < n; j++) out.push(rows[i - 1] + (gap * (j + 0.5)) / n);
  }
  outer(1, rows[rows.length - 1]);
  return out;
}

const even = (half: number, n: number) => Array.from({ length: n }, (_, i) => -half + ((i + 0.5) * 2 * half) / n);

export function lampSpots(s: Station, most: number): { spots: XZ[]; pitch: number; share: number } {
  const f = canopyFrame(s), bays = baysOf(f.rows, f.hv);
  let nv = bays.length, nu = Math.max(1, Math.round((2 * f.hu) / REACH));
  while (nv * nu > most) { if (nv === 1 || (nu > 1 && (2 * f.hu) / (nu - 1) < ((3.6 * f.hv) / nv))) nu--; else nv--; }
  const vs = nv === bays.length ? bays : even(f.hv, nv), us = even(f.hu, nu);
  const posts = s.islands.flatMap((i) => i.columns.map((c) => place(i, 0, c)));
  const spots: XZ[] = [];
  for (const v of vs) for (const u of us) {
    const tries: [number, number][] = [[0, 0], [0, 1.6], [0, -1.6], [1.6, 0], [-1.6, 0], [-u * 0.5, 0], [0, -v * 0.5], [-u * 0.5, -v * 0.5]];
    for (const [du, dv] of tries) {
      const q = toWorld(f, u + du, v + dv);
      if (inRing(s.roof, ...q) && edgeDist([s.roof], ...q) > 0.8 && !posts.some((c) => dist(c, q) < 1.3) && !spots.some((c) => dist(c, q) < 3)) { spots.push(q); break; }
    }
  }
  if (!spots.length) spots.push(s.islands[0]?.at ?? f.c);
  return { spots, pitch: Math.max((2 * f.hv) / nv, (2 * f.hu) / nu), share: (4 * f.hu * f.hv) / spots.length };
}

export function canopyLamps(s: Station, quality: Quality): Light[] {
  const { spots, pitch, share } = lampSpots(s, MOST_LAMPS[quality] ?? MOST_LAMPS.medium);
  const range = clamp(pitch * 1.5 + 6, 16, 26);
  const e = clamp((LEVEL * share * 100) / (range * range), 0.8, 1.8);
  const power = (2 ** (e / 0.32) - 1) / 2.5;
  return spots.map(([x, z]) => ({ x, y: s.under - DROP, z, color: COLOR, power, range, down: true }));
}
