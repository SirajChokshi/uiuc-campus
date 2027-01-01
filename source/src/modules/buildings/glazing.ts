import type { ShellGlazing } from './api.ts';
import { MODE, TRIM } from './style.ts';

const ROW = 32;
const SKIN = 256, PANE = 512, PAINTED = 1024, CAPPED = 2048, LINES = 4096, MEMBER = 32768;

export function glazingOf(d: ArrayLike<number>, id: number): ShellGlazing | null {
  const o = id * ROW;
  if (id <= 0 || o + ROW > d.length) return null;
  const floorH = d[o], width = d[o + 1], height = d[o + 2], sill = d[o + 3], mode = Math.round(d[o + 4]), bits = Math.round(d[o + 11]), fw = d[o + 15];
  if (!(floorH > 0.2) || !(height > 0.05) || fw < 0 || bits & (SKIN | MEMBER)) return null;
  if (mode !== MODE.punched && mode !== MODE.ribbon && mode !== MODE.curtain && mode !== MODE.store) return null;
  const set = !!(bits & PANE), painted = !(bits & CAPPED) && (!set || !!(bits & PAINTED));
  const rows = d[o + 7] < 0 ? 2 : d[o + 7];
  return {
    floorH, width, height, sill, whole: set,
    continuous: (mode === MODE.ribbon || mode === MODE.curtain) && d[o + 27] > -1.5,
    group: Math.max(1, Math.round(d[o + 23])),
    cols: Math.max(1, Math.round(d[o + 6])), rows: bits & TRIM.rail ? 2 : Math.max(1, Math.round(rows)),
    frame: painted && !(bits & LINES) ? fw * 1.3 : 0, bar: painted ? fw : 0,
  };
}
