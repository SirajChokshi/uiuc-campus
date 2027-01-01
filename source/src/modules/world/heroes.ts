import type { AssetEntry } from '../../core/assets.ts';
import type { XZ } from '../../core/data.ts';
import { readInset, type Insets } from '../../core/insets.ts';
import type { HeroClearance, HeroSpec } from '../heroes/api.ts';
import { replacedBy } from './models.ts';
import type { Barrier, Item, Site } from './props.ts';

export function heroesOver(sites: Site[], heroes: AssetEntry[], get: (id: string) => AssetEntry | undefined, known: (building: string) => boolean): Site[] {
  const hide = new Set<string>(), taken = new Set<string>();
  const ids = (v: unknown) => [v].flat().filter((s): s is string => typeof s === 'string');
  for (const e of heroes) {
    const h = e.extra?.hero as HeroSpec | undefined;
    if (!h || !Array.isArray(h.origin)) continue;
    if (h.inset) { const i = readInset(h.inset); if (!i || !known(i.building)) continue; }
    else if (!ids(h.buildings).some(known) && !h.landmark && !h.standalone) continue;
    for (const id of ids(h.hide)) hide.add(id);
    if (!h.inset) for (const id of ids(h.buildings)) taken.add(id);
  }
  if (!hide.size && !taken.size) return sites;
  return sites.map((s) => {
    const e = get(s.asset), over = hide.has(s.asset) || (!!s.prop_id && hide.has(s.prop_id)) || (!!e && replacedBy(e).some((b) => taken.has(b)));
    return over ? { ...s, gone: true } : s;
  });
}

export const heroClears = (c: HeroClearance | undefined, it: Item) =>
  !!c && (c.hides(it.id) || c.hides(it.src?.id) || (!/^(stop|yield)_sign$/.test(it.kind) && it.kind !== 'manhole' && c.clears(it.inferred ? 'props' : 'allprops', it.x, it.z)));

export function heroClearsBarrier(c: HeroClearance | undefined, b: Barrier) {
  if (!c) return false;
  if (c.hides(b.id)) return true;
  for (let k = 1; k < b.pts.length; k++) {
    const [ax, az] = b.pts[k - 1], [bx, bz] = b.pts[k];
    if (c.clears('fences', (ax + bx) / 2, (az + bz) / 2)) return true;
  }
  return false;
}

export function insetsOver(sites: Site[], all: Insets, get: (id: string) => AssetEntry | undefined, prop: (id: string) => XZ | undefined, ground: (x: number, z: number) => number): Site[] {
  if (!all.any) return sites;
  return sites.map((s) => {
    const at = s.at ?? (s.prop_id ? prop(s.prop_id) : undefined), e = get(s.asset);
    if (!at || s.gone || (e && replacedBy(e).length)) return s;
    return all.holds(at[0], ground(at[0], at[1]) + (s.y ?? 0), at[1], Math.min(e?.scale?.size_m?.[1] || 1.5, 8)) ? { ...s, gone: true } : s;
  });
}

export const insetClears = (all: Insets, it: Item) => all.any && it.kind !== 'manhole' && all.holds(it.x, it.y, it.z, /lamp|light|pole/.test(it.kind) ? 4 : 1.5);

export function insetClearsBarrier(all: Insets, b: Barrier, ground: (x: number, z: number) => number) {
  if (!all.any || b.pts.length < 2) return false;
  let len = 0, inside = 0;
  for (let k = 1; k < b.pts.length; k++) {
    const [ax, az] = b.pts[k - 1], [bx, bz] = b.pts[k], l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(l));
    if ((len += l) > 30) return false;
    for (let i = 0; i < n; i++) {
      const x = ax + ((bx - ax) * (i + 0.5)) / n, z = az + ((bz - az) * (i + 0.5)) / n;
      if (all.holds(x, ground(x, z), z, b.h || 1.2)) inside += l / n;
    }
  }
  return inside > len / 2;
}
