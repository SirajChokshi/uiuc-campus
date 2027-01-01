import type { InteriorFloor } from '../api.ts';
import { floorLabel } from '../plan.ts';

const ORD = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth', 'thirteenth', 'fourteenth', 'fifteenth', 'sixteenth', 'seventeenth', 'eighteenth', 'nineteenth'];
const TENS: Record<string, number> = { twent: 20, thirt: 30, fort: 40 };

export function ordinal(name: string): number {
  const m = /^\s*(?:(twent|thirt|fort)(?:ieth|y[- ](\w+))|(\w+))\b/i.exec(name);
  if (!m) return 0;
  if (m[1]) { const k = m[2] ? ORD.indexOf(m[2].toLowerCase()) + 1 : 0; return m[2] && (!k || k > 9) ? 0 : TENS[m[1].toLowerCase()] + k; }
  return ORD.indexOf(m[3].toLowerCase()) + 1;
}

const numberIn = (name: string) => { const o = ordinal(name); return o ? String(o) : /\b(\d+)(?:st|nd|rd|th)?\b/i.exec(name)?.[1]; };

export function floorMark(f: InteriorFloor | undefined, usual: string, floors: InteriorFloor[] = []): string {
  if (!f || !/^\d+$/.test(usual)) return usual;
  const name = floorLabel(f), own = numberIn(name);
  if (own) return own;
  if (/\blobby\b/i.test(name) && floors.some((q) => q.level > f.level && numberIn(floorLabel(q)) === '1')) return 'L';
  return usual;
}
