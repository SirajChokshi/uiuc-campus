import type { Kind } from '../realism/trees-species.ts';
import { SHEET } from './treeleaf-sheet.ts';

const FILL = 0.68;

export interface Sprays { cover: number[]; length(level: number): number; fill: number }

export function spraysOf(s: Kind, steps: readonly number[]): Sprays | null {
  const row = s.whorls ? undefined : SHEET.find((r) => r.leaf === s.leaf);
  if (!row) return null;
  const was = s.card * steps[0], k = Math.min(1.15, Math.max(0.85, (s.blade ?? row.blade * 1.3) / row.blade / was));
  return { cover: row.cover, length: (l) => s.card * steps[l] * k, fill: FILL };
}
