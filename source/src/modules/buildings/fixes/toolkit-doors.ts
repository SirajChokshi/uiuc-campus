import type { Building, Entrance, FullViewSpec } from '../../../core/data.ts';
import { SURF, type Cut, type MeshBuf } from '../mesh.ts';
import type { Door } from '../model.ts';
import type { Panel } from '../place.ts';
import type { Edge } from '../poly.ts';
import { MODE, TRIM, num, parseColor, type Win } from '../style.ts';

import { fact } from './toolkit-table.ts';

export interface GlazedDoor { s0: number; s1: number; y0: number; y1: number; color: number }

const run = (w: Win) => (w.mode === MODE.ribbon || w.mode === MODE.curtain) && w.lift !== -2;

function surround(o: Door): [number, number] {
  switch (o.kind) {
    case 'arch': return [0.5, o.w / 2 + 0.5];
    case 'recess': return [0.35, 0.35];
    case 'vestibule': return [0.6, 0.65];
    case 'surround': return [0.7, 1.4];
    default: return [0.12, 0.12];
  }
}

export function framesDoor(p: Panel, o: Door): boolean {
  const w = p.win;
  if (!w || !p.n || p.src.doors === false) return false;
  if (p.src.doors === true && Math.abs(p.depth) <= 0.01) return true;
  if (o.leaf === 'metal' || o.leaf === 'overhead' || o.leaf === 'open' || o.kind === 'garage' || o.kind === 'surround' || o.kind === 'porch') return false;
  const foot = o.ground + o.rise, [wide, up] = surround(o), crown = foot + o.h + up;
  const sill = p.base + w.sill, head = sill + w.h;
  if (sill - foot > 0.65 || head - crown < -0.35) return false;
  if (run(w)) return o.kind !== 'arch' && (o.leaf === 'glass' || o.leaf === 'glazed_wood') && (w.mode === MODE.curtain || sill - foot < 0.35);
  if (w.mode !== MODE.punched && w.mode !== MODE.arched && w.mode !== MODE.pointed) return false;
  if (w.group > 1) return false;
  const i = Math.max(0, Math.min(p.n - 1, Math.floor((o.s - p.a) / p.bw))), c = p.a + (i + 0.5) * p.bw;
  const over = Math.abs(o.s - c) + o.w / 2 - w.w / 2, beside = w.w - o.w - 2 * wide, above = head - crown;
  if (o.kind === 'arch') return w.mode !== MODE.punched && w.w >= o.w + 0.8 && Math.abs(o.s - c) < 0.3 && crown <= head + 0.2;
  if (sill - foot > 0.4) return beside >= 2.4 && over < 0.2 && o.leaf === 'glass';
  if (over > 0.25 || w.w < o.w - 0.15) return o.leaf === 'glass' && over < o.w * 0.25 && beside >= 2.4;
  if (o.leaf === 'wood' || o.leaf === 'glazed_wood') return beside >= 1;
  return beside >= 0.5 || above >= 0.35;
}

export function doorGap(p: Panel, o: Door, before: Cut): Cut | undefined {
  if (!framesDoor(p, o)) return before;
  const w = p.win!;
  (p.glazedDoors ??= []).push({ s0: o.s - o.w / 2, s1: o.s + o.w / 2, y0: p.y0, y1: Math.min(p.y1, o.ground + o.rise + o.h), color: run(w) || o.leaf === 'glass' ? w.frame : o.color });
  return undefined;
}

export const inGlazing = (o: Door) => !!o.wall.fit?.panels.some((p) => p.glazedDoors?.some((d) => Math.abs((d.s0 + d.s1) / 2 - o.s) < 0.01));

export function backDoors(m: MeshBuf, e: Edge, p: Panel) {
  if (!p.glazedDoors || !m.facade || !p.win) return;
  const w = p.win;
  if (!m.facade.carves(w) || (w.mode === MODE.curtain && (w.lift ?? 0) > -0.5 && !(w.trimBits & TRIM.spandrel))) return;
  if (w.sill < 0.04 || w.floorH - w.sill - w.h < 0.04 || (!run(w) && p.bw < w.w + 0.08)) return;
  const depth = w.deep ? Math.max(0.1, w.recess) : w.mode === MODE.curtain ? Math.max(0.14, w.recess) : Math.min(0.6, Math.max(0.16, w.recess + 0.02));
  const deep = e.len > 3 ? Math.min(w.deep ? 0.45 : 0.25, depth) : Math.min(0.15, depth);
  const cuts = m.cuts;
  m.cuts = null;
  for (const d of p.glazedDoors) {
    const lo = Math.max(d.y0, p.base + w.sill), hi = Math.min(d.y1 + 0.06, p.base + w.sill + w.h);
    if (hi > lo) m.paint({ c: d.color, s: SURF.metal }).ebox(e, d.s0 - 0.05, d.s1 + 0.05, lo, hi, -deep - 0.01, -0.005, 1);
  }
  m.cuts = cuts;
}

export function fullViewOf(b: Building, src: Entrance): number | undefined {
  if (src.fullView === false) return undefined;
  let hit: FullViewSpec | undefined;
  if (src.fullView !== true) {
    const all = fact(b, 'fullViewDoors');
    if (!Array.isArray(all)) return undefined;
    let bd = Infinity;
    for (const k of all) {
      if (!k || !Array.isArray(k.at)) continue;
      const d = Math.hypot(k.at[0] - src.at[0], k.at[1] - src.at[1]);
      if (d < (num(k.reach, 0.5, 40) ?? 3) && d < bd) { bd = d; hit = k; }
    }
    if (!hit) return undefined;
  }
  return parseColor(hit?.color) ?? parseColor(src.doorColor) ?? 0xa9acad;
}

export const fullViewGrid = (w: number, h: number): [number, number] => [Math.max(2, Math.round(w / 1.15)), Math.max(3, Math.round(h / 0.56))];

export function drawFullView(m: MeshBuf, e: Edge, o: Door, y: number, off: number, frame: number, pane: (s0: number, s1: number, y0: number, y1: number, cols: number) => void) {
  const a = o.s - o.w / 2, b = o.s + o.w / 2, [cols, rows] = fullViewGrid(o.w, o.h), h = o.h / rows;
  for (let i = 0; i < rows; i++) pane(a, b, y + i * h, y + (i + 1) * h, cols);
  m.paint({ c: frame, s: SURF.metal });
  m.relief(e, a, b, y, y + 0.14, off + 0.03);
  m.relief(e, a, b, y + o.h - 0.08, y + o.h, off + 0.03);
  m.relief(e, a, a + 0.08, y + 0.14, y + o.h - 0.08, off + 0.03); m.relief(e, b - 0.08, b, y + 0.14, y + o.h - 0.08, off + 0.03);
}
