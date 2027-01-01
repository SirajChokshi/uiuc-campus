
import type { Viewed } from '../blur/heroview.ts';
import { keepsShade } from '../outlook.ts';

const waiting = new WeakSet<Viewed>();

export function awaitsDetail(h: Pick<Viewed, 'levels' | 'want' | 'shown' | 'broken'>) {
  const last = h.levels.length - 1;
  return last > 0 && h.shown === last && h.want >= 0 && h.want < last && !h.broken.has(h.want);
}

export const keepsFinerShade = (h: Viewed) => keepsShade(h) || awaitsDetail(h);

export const keptFinerShade = (h: Viewed) => waiting.has(h) || keepsShade(h);

export function chooseFinerShade(h: Viewed) {
  const kept = keepsShade(h), waits = !kept && awaitsDetail(h);
  if (waits) waiting.add(h); else waiting.delete(h);
  return kept || waits;
}
