import type { AssetEntry } from '../../../core/assets.ts';
import type { XZ } from '../../../core/data.ts';
import type { GroundFloor } from '../api.ts';
import type { Extras } from '../build.ts';
import type { MeshBuf } from '../mesh.ts';
import type { City, Model } from '../model.ts';
import { CIRCLE_K, arrangeCircleK, drawCircleK, isCircleK } from './circle-k.ts';

const shaped = new WeakSet<Model>(), ready = new WeakMap<Model, City>(), moved = new WeakMap<City, XZ[]>();

export function noteMovedDoors(city: City, entries: Iterable<AssetEntry>) {
  const out: XZ[] = [];
  for (const e of entries) {
    const i = e?.category === 'interiors' ? e.extra?.interior as { buildingId?: string; origin?: number[]; exits?: { replaces?: number[]; at?: number[] }[] } | undefined : undefined;
    if (i?.buildingId !== CIRCLE_K || !Array.isArray(i.origin) || !Array.isArray(i.exits)) continue;
    const [ox, , oz] = i.origin, W = (p: number[]): XZ => [p[0] + ox, p[p.length === 3 ? 2 : 1] + oz];
    for (const x of i.exits) {
      if (!Array.isArray(x?.replaces) || !Array.isArray(x.at)) continue;
      const from = W(x.replaces), to = W(x.at);
      if (Math.hypot(from[0] - to[0], from[1] - to[1]) > 3) out.push(from);
    }
  }
  moved.set(city, out);
}

export function noteStore(m: Model | null) {
  if (m?.id === CIRCLE_K && isCircleK(m)) shaped.add(m);
}

export const storeFloor = (m: Model): GroundFloor | undefined => (ready.has(m) ? { top: m.base + 4.2, marked: true } : undefined);

export const isStore = (m: Model) => shaped.has(m);

export const storeBuilt = (m: Model) => ready.has(m);

export function arrangeStore(city: City, m: Model) {
  if (shaped.has(m) && arrangeCircleK(m, moved.get(city) ?? [])) ready.set(m, city);
}

export function drawStore(model: Model, m: MeshBuf, lod: number, fine: boolean, ex: Extras, col = false, first = m.nv) {
  const city = ready.get(model);
  if (!city) return;
  const nv = m.nv, ni = m.ni, ns = ex.signs.length, facade = m.facade, close = !!facade?.whole;
  m.cuts = null; m.facade = null;
  try {
    drawCircleK({ m, first, lod, col, close: close && fine, ex, groundY: (x, z) => city.groundY(x, z) }, model);
  } catch (err) {
    m.nv = nv; m.ni = Math.min(m.ni, ni); ex.signs.length = ns;
    console.warn(`buildings: store ${model.id} failed`, err);
  }
  m.style = m.bay = 0; m.facade = facade;
}
