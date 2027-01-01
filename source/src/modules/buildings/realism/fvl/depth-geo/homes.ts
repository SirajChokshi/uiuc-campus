

import type { Building, Facade } from '../../../../../core/data.ts';
import { owned } from '../../../sites/_owned.ts';
import { MODE, TRIM, type Arch, type Win } from '../../../style.ts';
import { FACTS } from '../../brickwork-facts.ts';
import { mull } from './mulled.ts';

export const HOME = { most: 5, least: 0.45, widest: 1.5, squat: 1.05, pane: 0.15, columns: 16 } as const;
const PIER = 0.24, MULLION = 0.1;

export interface Sashes { n: number; per: number; wide: number; upper: boolean;   w: number; cols: number; rows: number }

const SKIP = /strip|chain|industrial|utilit|contemp|modernist/;

const verified = (w: Win) => !!(w as Win & { verified?: unknown }).verified;

function perLight(b: Building, light: number, n: number) {
  const has = (f: Partial<Facade> | undefined): boolean => !!f && typeof f === 'object' && (
    (f.widthIsGroup === false && f.groupSize === n && Math.abs((f.windowWidth ?? 0) - light) < 0.02) || has(f.ground) || has(f.top) || Object.values(f.sides ?? {}).some(has));
  return has(b.facade) || !!b.parts?.some((p) => has(p?.facade));
}

export function homeWindow(w: Win, b: Building, arch: Arch, each: boolean, sized: boolean) {
  if ((arch !== 'house' && arch !== 'apartment') || verified(w) || w.mode !== MODE.punched || w.splay || w.slab || w.lift) return;
  const style = (b.style ?? '').toLowerCase(), house = arch === 'house';
  if (SKIP.test(style) || FACTS[b.id] || owned(b.id)) return;
  const n = Math.max(1, w.group), pitch = w.w / n, light = n > 1 ? pitch - PIER : pitch, bits = w.trimBits;

  if (!house && !w.barred && !(bits & TRIM.transom) && w.sill >= 0.4 && !(w.sill < 0.7 && w.h >= 1.8) && w.h >= 1 && w.h <= 2.3 && light >= 0.55) {
    if (light < w.h * 0.9 && light < 1.5) { w.cols = 1; w.rows = 2; }
    else if (n === 1 && light > w.h * 1.15 && w.cols * w.rows === 1) w.cols = 2;
  }

  const upper = house && !!w.barred && w.rows === 2 && (w.cols === 3 || w.cols === 4) && (bits & TRIM.rail) !== 0 && light < w.h;
  const sashes = (k: number, per: number, wide = w.w): Sashes => ({ n: k, per, wide, upper: upper && per === w.cols, w: w.w, cols: w.cols, rows: w.rows });
  if (n === 1) { if (upper) w.sashes = sashes(1, w.cols); return; }

  if (!sized || n > HOME.most || bits & (TRIM.spandrel | TRIM.transom) || pitch < HOME.least || pitch > HOME.widest || pitch > w.h * HOME.squat) return;
  if ((w.sill < 0.45 && w.h > 1.7) || (w.sill < 0.7 && w.h >= 1.8 && !house)) return;
  const single = each || perLight(b, light, n);
  if (!house && single && n === 2 && !(bits & (TRIM.surround | TRIM.shutters))) return;
  const counted = !!w.barred && w.rows === 1 && w.cols === n;
  const per = counted ? 1 : Math.max(1, Math.min(w.cols, Math.floor(pitch / HOME.pane), Math.floor(HOME.columns / n)));
  w.sashes = sashes(n, per, single ? Math.min(w.w, n * light + (n - 1) * MULLION) : w.w);
}

interface Held { cols: number; rows: number; sashes?: Sashes }
const held = new WeakMap<Sashes, Held>();
let making = false;

export function holdHome(w: Win, b: Building, arch: Arch, each: boolean, sized: boolean) {
  if (!making) return homeWindow(w, b, arch, each, sized);
  if ((arch !== 'house' && arch !== 'apartment') || w.mode !== MODE.punched) return;
  const c = { ...w };
  homeWindow(c, b, arch, each, sized);
  if (!c.sashes && c.cols === w.cols && c.rows === w.rows) return;
  const mark: Sashes = { n: 0, per: 0, wide: 0, upper: false, w: 0, cols: 0, rows: 0 };
  held.set(mark, { cols: c.cols, rows: c.rows, sashes: c.sashes });
  w.sashes = mark;
}

function settle(w: Win | undefined) {
  const H = w?.sashes && held.get(w.sashes);
  if (!w || !H) return;
  delete w.sashes;
  if (verified(w)) return;
  if (w.mode !== MODE.store) { w.cols = H.cols; w.rows = H.rows; }
  if (H.sashes) w.sashes = H.sashes;
}

export function settleMulled(w: Win, whole: boolean, keyed: boolean) {
  if (!whole || !w.sashes || !held.has(w.sashes)) return;
  const c = { ...w };
  mull(c, whole, keyed);
  if (c.mulled) settle(w);
}

type Made = { win: Win; ground?: { win: Win }; top?: { win: Win } };
export function withHomes<S extends Made>(make: () => S): S {
  if (making) return make();
  making = true;
  try {
    const s = make();
    settle(s.win); settle(s.ground?.win); settle(s.top?.win);
    return s;
  } finally { making = false; }
}

export function sashesOf(w: Win): Sashes | undefined {
  const s = w.sashes;
  return s && !verified(w) && w.mode === MODE.punched && Math.max(1, w.group) === s.n && w.cols === s.cols && w.rows === s.rows && Math.abs(w.w - s.w) < 0.01 ? s : undefined;
}

const drawnOf = new WeakMap<Win, Win>();
export function asDrawn(w: Win): Win {
  const s = sashesOf(w);
  if (!s || s.n < 2) return w;
  let d = drawnOf.get(w);
  if (!d) drawnOf.set(w, (d = { ...w, w: s.wide, group: 1, cols: s.n * s.per }));
  return d;
}

export function drawnSashes(w: Win): Sashes | undefined {
  const s = w.sashes;
  return s && !verified(w) && w.group === 1 && w.mode === MODE.punched && w.cols === s.n * s.per && w.rows === s.rows && Math.abs(w.w - s.wide) < 0.01 ? s : undefined;
}

export const UPPER = 16;
export function writeSashes(data: Float32Array, at: number, w: Win) {
  if (verified(w)) return;
  const s = sashesOf(w) ?? drawnSashes(w);
  if (!s) return;
  data[at + 1] = s.wide;
  data[at + 6] = s.n * s.per;
  data[at + 23] = -(s.n + (s.upper ? UPPER : 0));
}
