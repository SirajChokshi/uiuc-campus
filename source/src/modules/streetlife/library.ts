import type { AssetEntry } from '../../core/assets.ts';
import { KINDS, isKind, specOf, type Kind, type Variant } from './catalog.ts';

export interface Entry { v: Variant; entry: AssetEntry }

const FITS: Record<string, Kind> = {
  dumpster: 'dumpster', trash_cart: 'cart', wheelie_bin: 'cart', pallet_stack: 'pallets', pallets: 'pallets', trash_bags: 'trashbags', cardboard_boxes: 'boxes',
  kegs: 'kegs', cone: 'cone', traffic_cone: 'cone', newspaper_box: 'newsbox', newsbox: 'newsbox', trash_can: 'litter_bin', tree_grate: 'tree_grate',
  utility_box: 'transformer', transformer: 'transformer', cable_pedestal: 'pedestal', grease_bin: 'grease',
};
const APART = ['placements', 'gis', 'area', 'buildings', 'hero', 'storefront', 'origin_note', 'segment_length_m', 'emissive_materials', 'light', 'season'];
const ODD = /^(local|landmark|indoor|interior|tailgate|event|halloween|holiday|christmas|autumn|winter|snow|broken|fish|sharps|compost)$/;

const PREFER = 2;

function fits(e: AssetEntry): Kind | undefined {
  const x = e.extra ?? {}, size = e.scale?.size_m;
  if (x.hifi !== true || e.category !== 'props' || !size || !e.subcategory || !Object.hasOwn(FITS, e.subcategory)) return;
  if ((e.scale?.origin ?? 'ground_center') !== 'ground_center' || APART.some((k) => x[k]) || e.tags?.some((t) => ODD.test(t))) return;
  const kind = FITS[e.subcategory], s = KINDS[kind].size;
  const near = (a: number, b: number, lo: number, hi: number) => a > b * lo && a < b * hi;
  if (!near(size[0], s[0], 0.4, 1.35) || !near(size[2], s[2], 0.5, 1.35) || (s[1] > 0.2 ? !near(size[1], s[1], 0.6, 1.3) : size[1] > 0.08)) return;
  if ((e.lods?.length ?? 0) < 2 || Math.min(...e.lods!.map((l) => l.triangles ?? 0)) > 1500) return;
  return kind;
}

export function catalog(entries: Iterable<AssetEntry>): Entry[] {
  const by = new Map<Kind, { own: Entry[]; shared: Entry[] }>();
  for (const e of entries) {
    const o = (e.extra?.streetlife ?? {}) as { kind?: unknown; bounds?: number[]; weight?: unknown; mount?: number[] }, size = e.scale?.size_m;
    if (!e.path || !Array.isArray(size) || size.length < 3 || !size.every((n) => n > 0)) continue;
    const made = isKind(o.kind), kind = made ? (o.kind as Kind) : fits(e);
    if (!kind) continue;
    const v: Variant = { kind, id: e.id, w: size[0], h: size[1], d: size[2] }, b = o.bounds;
    if (!made) v.weight = typeof e.extra?.engine_default === 'string' || e.extra?.engine_default === true ? PREFER * 1.5 : PREFER;
    if (Array.isArray(o.mount) && o.mount.length === 2 && o.mount[0] < o.mount[1]) v.mount = [o.mount[0], o.mount[1]];
    if (typeof o.weight === 'number' && o.weight > 0) v.weight = o.weight;
    if (Array.isArray(b) && b.length === 6 && b.every(Number.isFinite)) Object.assign(v, { w: 2 * Math.max(-b[0], b[3]), h: b[4], base: b[1], d: specOf(kind).wall ? -b[2] : 2 * Math.max(-b[2], b[5]) });
    let g = by.get(kind);
    if (!g) by.set(kind, (g = { own: [], shared: [] }));
    (made ? g.own : g.shared).push({ v, entry: e });
  }
  const out: Entry[] = [];
  for (const { own, shared } of by.values()) {
    if (shared.length >= 2) own.length = 0;
    out.push(...shared, ...own);
  }
  return out;
}
