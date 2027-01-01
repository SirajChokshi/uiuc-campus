import type { Kit } from '../build.ts';
import type { Model } from '../model.ts';
import type { Facade } from '../realism/facades.ts';

interface Drawn { plain?: number; close?: number }
const drawn = new WeakMap<Model, Drawn>();

export function closeIn(model: Model, lod: number, fine: boolean, kit: Kit, facade: Facade | null): boolean {
  if (lod !== 0 || !fine) return false;
  return facade?.whole ? facade.closest || !!kit.close?.(model) : kit.close?.(model) ?? true;
}

export function noteDrawn(model: Model, index: number, close: boolean, tris: number) {
  let d = drawn.get(model);
  if (!d) drawn.set(model, (d = {}));
  const k = close ? 'close' : 'plain';
  d[k] = (index === model.detail!.findIndex((o) => o.style.arch !== 'canopy') ? 0 : d[k] ?? 0) + tris;
}

export const shellCost = (m: Model, tris: number) => (m.site ? Math.max(0, tris - (drawn.get(m)?.plain ?? 0)) : tris);

export function closeCost(m: Model, full: boolean) {
  const d = full && m.site ? drawn.get(m) : undefined;
  return d?.close === undefined || d.plain === undefined ? 0 : Math.max(0, d.close - d.plain);
}

export function facadeCost(m: Model, tris: number, full: boolean) {
  const d = m.site ? drawn.get(m) : undefined;
  if (!d) return tris;
  const here = (full ? d.close : d.plain ?? d.close) ?? 0;
  return Math.max(0, tris - Math.min(here, d.plain ?? here));
}
