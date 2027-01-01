import * as THREE from 'three/webgpu';
import type { AssetEntry, Assets } from '../../core/assets.ts';
import { mapsFor } from '../../core/hifi.ts';
import { MATERIAL_KEYS, type BuildingMaterial, type MaterialKey } from './api.ts';
import { exactKey, isCore, normalizeKey, resolveKey } from './aliases.ts';
import { ormSize } from './budget.ts';
import { summarize, toLinear, type Baked } from './gen.ts';

const strip = (id: string) => normalizeKey(id).replace(/^(mat|material|mtl|tex|texture|pbr)_/, '');
const strings = (v: unknown): string[] => (Array.isArray(v) ? v : [v]).filter((s): s is string => typeof s === 'string').map(normalizeKey).filter(Boolean);
const declared = (e: AssetEntry) => { const x = e.extra ?? {}; return strings(x.material_key ?? x.materialKey ?? x.key ?? x.engine_key ?? e.material_key ?? e.materialKey); };
const aliasesOf = (e: AssetEntry) => strings(e.extra?.aliases ?? e.aliases);
const rank = (e: AssetEntry) => (e.extra?.default === true ? 2 : e.extra?.default === false ? 0 : 1);
const hasTag = (e: AssetEntry, ...t: string[]) => t.some((w) => e.tags?.includes(w));

export const isIndoor = (e: AssetEntry): boolean | undefined =>
  hasTag(e, 'outdoor', 'exterior') ? false : hasTag(e, 'indoor', 'interior') && !hasTag(e, 'generic') ? true : undefined;

export const buildingsOf = (e: AssetEntry): string[] => {
  const v = e.extra?.buildings;
  return (Array.isArray(v) ? v : [v]).filter((s): s is string => typeof s === 'string' && s !== '');
};
export const businessesOf = (e: AssetEntry): string[] => [e.extra?.businesses].flat().filter((s): s is string => typeof s === 'string' && s.trim() !== '');
export const placementOf = (e: AssetEntry): BuildingMaterial['placement'] =>
  (['floor', 'ceiling', 'wall', 'roof'] as const).find((p) => e.subcategory === p || hasTag(e, p));

export const isSurface = (e: AssetEntry) => e.category === 'materials' && e.extra?.tileable !== false && e.subcategory !== 'decal' && e.extra?.alpha_mode !== 'mask';
const surfaces = (entries: Iterable<AssetEntry>) => [...entries]
  .filter((e) => isSurface(e) && e.extra?.streamed !== true && !businessesOf(e).length)
  .sort((a, b) => rank(b) - rank(a) || a.id.localeCompare(b.id));
const library = (entries: Iterable<AssetEntry>) => surfaces(entries).filter((e) => !buildingsOf(e).length);

function score(e: AssetEntry, key: MaterialKey): number {
  const d = declared(e);
  if (d.length) return d.includes(key) ? 100 + rank(e) * 10 : 0;
  const id = strip(e.id), sub = e.subcategory ? normalizeKey(e.subcategory) : '';
  if (id === key) return 90;
  if (sub === key) return 80;
  if (e.tags?.includes(key) && key.includes('_')) return 70;
  if (exactKey(id) === key) return 60;
  if (sub && exactKey(sub) === key) return 50;
  if (id.startsWith(key + '_')) return 45;
  const words = [...new Set([...id.split('_'), ...sub.split('_'), ...(e.tags ?? []).map(normalizeKey)])].filter(Boolean);
  if (sub) for (const w of words) if (w !== sub && (exactKey(`${sub}_${w}`) === key || exactKey(`${w}_${sub}`) === key)) return 55;
  if (resolveKey(id) === key) return 30;
  return 0;
}

export function matchAssets(entries: Iterable<AssetEntry>): Map<MaterialKey, AssetEntry> {
  const out = new Map<MaterialKey, AssetEntry>();
  const best = new Map<MaterialKey, number>();
  for (const e of library(entries)) {
    let top: MaterialKey | undefined, ts = 0;
    for (const k of MATERIAL_KEYS) { const s = score(e, k); if (s > ts) { ts = s; top = k; } }
    if (top && ts > (best.get(top) ?? 0)) { best.set(top, ts); out.set(top, e); }
  }
  return out;
}

export interface Slot {
  name: string;
  base: MaterialKey;
  asset: AssetEntry;
  aliases: string[];
  tier: 0 | 1 | 2;
}

function baseOf(e: AssetEntry, names: string[]): MaterialKey {
  const x = e.extra ?? {};
  const given = strings(x.fallback ?? x.fallback_key ?? x.base_key ?? x.parent).find(isCore);
  if (given) return given;
  for (const n of [...names, strip(e.id), e.subcategory ?? '']) { const k = n && resolveKey(n); if (k) return k; }
  for (const t of e.tags ?? []) { const k = t === 'wall' || t === 'ground' ? undefined : exactKey(t); if (k) return k; }
  return hasTag(e, 'floor') ? 'floor_tile' : hasTag(e, 'indoor', 'interior') ? 'wall_paint' : hasTag(e, 'furniture', 'prop') ? 'paint' : 'concrete';
}

export function indexAssets(entries: Iterable<AssetEntry>): Slot[] {
  const all = library(entries), core = matchAssets(all), taken = new Set<string>(MATERIAL_KEYS), used = new Set(core.values());
  const claim = (names: string[]) => names.filter((n) => { if (taken.has(n)) return false; taken.add(n); return true; });
  const own = new Map<AssetEntry, string[]>();
  for (const e of all) if (used.has(e) || declared(e).length) own.set(e, claim(aliasesOf(e)));
  const keyed = new Set<string>(MATERIAL_KEYS), slots: Slot[] = [...core].map(([k, e]) => ({ name: k, base: k, asset: e, aliases: own.get(e)!, tier: 0 }));
  for (const e of all) {
    const d = declared(e), al = own.get(e);
    if (used.has(e) || !al) continue;
    const variant = keyed.has(d[0]);
    if (variant && !al.length && d.every((k) => taken.has(k))) continue;
    keyed.add(d[0]);
    const name = [variant ? strip(e.id) : d[0], normalizeKey(e.id)].find((n) => claim([n]).length);
    if (!name) continue;
    slots.push({ name, base: baseOf(e, [...d, name, ...al]), asset: e, aliases: [...al, ...claim(d)], tier: variant ? 2 : 1 });
  }
  for (const s of slots) s.aliases.push(...claim([normalizeKey(s.asset.id), strip(s.asset.id)]));
  return slots.sort((a, b) => a.tier - b.tier);
}

export interface BuildingSlot extends Slot { buildings: string[] }

export function indexBuildingAssets(entries: Iterable<AssetEntry>): BuildingSlot[] {
  const out: BuildingSlot[] = [];
  for (const e of surfaces(entries)) {
    const buildings = buildingsOf(e);
    if (!buildings.length) continue;
    const d = declared(e), name = d[0] ?? strip(e.id), al = aliasesOf(e);
    out.push({ name, base: baseOf(e, [...d, name, ...al]), asset: e, aliases: [...new Set([...al, ...d.slice(1)])].filter((a) => a !== name), tier: 1, buildings });
  }
  return out;
}

export function buildingRoutes<T extends BuildingSlot>(slots: T[]): Map<string, T> {
  const m = new Map<string, T>(), put = (n: string, s: T) => { if (n && !m.has(n)) m.set(n, s); };
  for (const s of slots) for (const a of aliasesOf(s.asset)) put(a, s);
  for (const s of slots) for (const n of [s.name, ...s.aliases]) put(n, s);
  for (const s of slots) { put(normalizeKey(s.asset.id), s); put(strip(s.asset.id), s); }
  return m;
}

export function tileOf(e: AssetEntry): [number, number] | undefined {
  const ts = e.scale?.tile_size_m as [number, number] | number | undefined;
  return typeof ts === 'number' && ts > 0 ? [ts, ts] : Array.isArray(ts) && ts[0] > 0 && ts[1] > 0 ? [ts[0], ts[1]] : undefined;
}

const NAMES = {
  base: ['basecolor', 'base_color', 'baseColor', 'albedo', 'diffuse', 'color', 'diff'],
  normal: ['normal', 'normal_gl', 'nor_gl', 'normalgl', 'nor'],
  orm: ['orm', 'arm', 'occlusionRoughnessMetallic', 'metallicRoughness'],
  rough: ['roughness', 'rough'],
  ao: ['ao', 'occlusion'],
  metal: ['metalness', 'metallic', 'metal'],
  height: ['height', 'displacement', 'disp'],
};
const find = (maps: Record<string, string>, names: string[]) => names.map((n) => maps[n]).find((v) => typeof v === 'string');

export function pickMaps(e: AssetEntry, maxRes: number): Record<string, string> | undefined {
  return mapsFor(e, maxRes, (m) => find(m, NAMES.base));
}

export const maxResOf = (e: AssetEntry) => Math.max(0, ...(e.lods ?? []).filter((l) => l.maps && find(l.maps, NAMES.base)).map((l) => l.resolution ?? 0));

export function streamPaths(e: AssetEntry, res: number, full = false) {
  const lods = (e.lods ?? []).filter((l) => l.maps && find(l.maps, NAMES.base)).sort((a, b) => (a.resolution ?? 0) - (b.resolution ?? 0));
  const at = (n: number) => pickMaps(e, n);
  const o = full ? res : ormSize(res), a = at(res), b = at(o);
  if (!a || !b) return undefined;
  const height = find(b, NAMES.height) ?? find(a, NAMES.height) ?? lods.map((l) => find(l.maps!, NAMES.height)).find(Boolean) ?? find(e.maps ?? {}, NAMES.height);
  const orm = find(b, NAMES.orm);
  return { base: find(a, NAMES.base)!, normal: find(a, NAMES.normal), orm, height, ...(!orm && { rough: find(b, NAMES.rough), ao: find(b, NAMES.ao), metal: find(b, NAMES.metal) }) } as Partial<Record<keyof typeof NAMES, string>> & { base: string };
}

export const fromHifi = (e: AssetEntry) => e.extra?.hifi === true && typeof e.path === 'string' && e.path.startsWith('hifi/');

export function isScan(e: AssetEntry) {
  if (typeof e.extra?.scanned === 'boolean') return e.extra.scanned;
  const l = e.license as { source_url?: unknown; components?: { source_url?: unknown }[] } | undefined;
  return fromHifi(e) && [l, ...(Array.isArray(l?.components) ? l.components : [])].some((c) => /polyhaven\.com|ambientcg\.com/.test(String(c?.source_url ?? '')));
}
type Img = CanvasImageSource & { width: number; height: number };

async function decode(get: () => Promise<Response>): Promise<Img | null> {
  try {
    const r = await get();
    if (!r.ok) return null;
    return await createImageBitmap(await r.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  } catch { return null; }
}

function pixels(img: Img | null | undefined, n: number): Uint8Array | null {
  if (!img?.width) return null;
  const c = new OffscreenCanvas(n, n), g = c.getContext('2d', { willReadFrequently: true });
  if (!g) return null;
  g.imageSmoothingQuality = 'high';
  g.setTransform(1, 0, 0, -1, 0, n);
  g.drawImage(img, 0, 0, n, n);
  const d = g.getImageData(0, 0, n, n).data;
  return new Uint8Array(d.buffer);
}

const toSrgb = (v: number) => Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055));

export async function loadAuthored(assets: Assets, e: AssetEntry, maxRes: number): Promise<(Baked & { tile?: [number, number] }) | null> {
  let base: Img | null = null, nrm: Img | null = null, orm: Img | null = null;
  let rgh: Img | null = null, occ: Img | null = null, met: Img | null = null, hgt: Img | null = null;
  let roughK = 1, metalK = 1, tint = [1, 1, 1], ormHasAo = true, flatRough = typeof e.extra?.avg_roughness === 'number' ? e.extra.avg_roughness : 0.8;
  const maps = pickMaps(e, maxRes);
  if (maps) {
    const get = (names: string[], from = maps) => { const p = find(from, names); return p ? decode(() => assets.fetch(p)) : Promise.resolve(null); };
    const small = pickMaps(e, ormSize(maxRes));
    [base, nrm, orm, hgt] = await Promise.all([get(NAMES.base), get(NAMES.normal), get(NAMES.orm, small), e.extra?.scanned === true ? get(NAMES.height, small) : null]);
    if (base && !orm) [rgh, occ, met] = await Promise.all([get(NAMES.rough), get(NAMES.ao), get(NAMES.metal)]);
  } else {
    const g = await assets.gltf(e.id);
    let mat: THREE.MeshStandardMaterial | undefined;
    g?.scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined; if (!mat && m?.map) mat = m; });
    if (!mat) return null;
    const img = (t: THREE.Texture | null) => (t?.image as Img | undefined) ?? null;
    base = img(mat.map); nrm = img(mat.normalMap); orm = img(mat.roughnessMap ?? mat.metalnessMap);
    ormHasAo = !!mat.aoMap && mat.aoMap === mat.roughnessMap;
    if (!ormHasAo) occ = img(mat.aoMap);
    roughK = flatRough = mat.roughness; metalK = mat.metalness; tint = [mat.color.r, mat.color.g, mat.color.b];
  }
  if (!base) return null;
  const n = Math.min(maxRes, base.width);
  const albedo = pixels(base, n)!, normal = pixels(nrm, n) ?? new Uint8Array(n * n * 4);
  const o = ormSize(n), packed = pixels(orm, o), pr = pixels(rgh, o), pa = pixels(occ, o), pm = pixels(met, o);
  const ph = pixels(hgt, o);
  if (maps) for (const i of [base, nrm, orm, rgh, occ, met, hgt]) (i as ImageBitmap | null)?.close();
  const out = packed ?? new Uint8Array(o * o * 4), dx = /directx|dx/i.test(String(e.extra?.normal_convention ?? ''));
  const lut = tint.some((v) => v !== 1) ? tint.map((k) => Uint8Array.from({ length: 256 }, (_, i) => toSrgb(toLinear(i / 255) * k))) : null;
  const hasN = !!nrm;
  for (let i = 0; i < albedo.length; i += 4) {
    if (lut) { albedo[i] = lut[0][albedo[i]]; albedo[i + 1] = lut[1][albedo[i + 1]]; albedo[i + 2] = lut[2][albedo[i + 2]]; }
    albedo[i + 3] = 255;
    if (!hasN) { normal[i] = normal[i + 1] = 128; normal[i + 2] = 255; } else if (dx) normal[i + 1] = 255 - normal[i + 1];
    normal[i + 3] = 255;
  }
  for (let i = 0; i < out.length; i += 4) {
    if (packed) {
      if (!ormHasAo) out[i] = pa ? pa[i] : 255;
      out[i + 1] *= roughK; out[i + 2] *= metalK;
    } else {
      out[i] = pa ? pa[i] : 255; out[i + 1] = pr ? pr[i] : flatRough * 255; out[i + 2] = pm ? pm[i] : maps ? (typeof e.extra?.avg_metalness === 'number' ? e.extra.avg_metalness * 255 : 0) : metalK * 255;
    }
    out[i + 3] = ph ? ph[i] : 128 + (out[i] - 200) / 2;
  }
  return { ...summarize(n, albedo, normal, out), tile: tileOf(e) };
}
