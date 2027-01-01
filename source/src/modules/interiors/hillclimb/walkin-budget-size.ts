import type { AssetEntry } from '../../../core/assets.ts';
import { hifiCap, texelsHeld } from '../../../core/hifi.ts';
import { BLOCK_TEXEL as BLOCKS, PLAIN_TEXEL as PLAIN, Tally, footprint, type Footprint } from '../../../core/hillclimb/walkin-budget-size.ts';
import type { Quality } from '../../../core/types.ts';
import type { HeroLightmap } from '../api.ts';
import type { Load } from '../hero.ts';
import type { HeroSpec } from '../hero-spec.ts';

type Any = any;

const MiB = 1 << 20;

const SURFACE: Record<Quality, number> = { low: 256, medium: 512, high: 1024, ultra: 1024 };
const LIGHT: Record<Quality, number> = { low: 1024, medium: 2048, high: 4096, ultra: 4096 };
const SHELL: Record<Quality, number> = { low: 512, medium: 1024, high: 2048, ultra: 4096 };
const PIECE: Record<Quality, number> = { low: 256, medium: 512, high: 512, ultra: 1024 };

const FIT = {
  tri: 40,
  shared: 0.12,
  perByte: 16, atlas: 2048 * 2048, full: 140000, light: 3.6e6, sky: 1.6e6,
  half: 0.6,
  shellTexels: 30e6, shellTris: 300000, pieceTexels: 3e6, pieceTris: 8000,
  overlap: 1.05, copies: 24 * MiB,
  fixed: 1 * MiB,
};

export type Spec = Partial<Pick<HeroSpec, 'id' | 'lightmaps' | 'lightmapsLod' | 'materials' | 'furniture' | 'parts'>>;
export interface Library { get(id: string): AssetEntry | undefined }
export interface Setting {
  library?: Library | null;
  blocks?: boolean;
  gpuOnly?: boolean;
  quality?: Quality;
}

let setting: Setting = {};
const guesses = new Map<string, Footprint>(), seen = new Map<string, Footprint>();

export function settle(s: Setting) { setting = s; guesses.clear(); }

type Lod = NonNullable<AssetEntry['lods']>[number] & { texels_at?: Record<string, number> };
const chain = (e: AssetEntry) => ((e.lods ?? []) as Lod[]).filter((l) => l.path).sort((a, b) => a.level - b.level);
const fine = (q: Quality) => q === 'high' || q === 'ultra';

function stored(path: string): number {
  const p = (setting.library as { packs?: { size?(p: string): number } } | null | undefined)?.packs;
  return typeof p?.size === 'function' ? p.size(path) || 0 : 0;
}

function model(e: AssetEntry, l: Lod | undefined, q: Quality, cap: number, texels: number, tris: number, most: number) {
  const c = hifiCap(e, q, l?.path ?? e.path, cap);
  return { texels: l?.texels !== undefined ? texelsHeld(l, c) : Math.min(texels, c * c * most), tris: l?.triangles ?? tris };
}

const lightTexels = (n: number, guess: number) => (n ? Math.min(FIT.atlas, n * FIT.perByte) : guess);

function foresee(e: AssetEntry, spec: Spec, q: Quality): Footprint {
  const lib = setting.library, blocks = setting.blocks ?? true, gpuOnly = setting.gpuOnly ?? true;
  const lods = chain(e), lod = fine(q) ? lods[0] : lods.at(-1), level = lod?.level ?? 0;
  const files = { ...e.maps, ...lod?.maps };
  const shell = model(e, lod, q, SHELL[q], FIT.shellTexels, FIT.shellTris, 40);
  let texels = shell.texels, tris = shell.tris, lent = 0;

  const edge = SURFACE[q], maps = new Set<string>();
  for (const use of spec.materials?.values() ?? []) {
    const src = lib?.get(use.asset);
    if (!src) { if (!lib && !maps.has(use.asset)) { maps.add(use.asset); texels += edge * edge * (q === 'low' ? 2 : 3); } continue; }
    const steps = (src.lods ?? []).filter((l) => l.maps?.basecolor).sort((a, b) => (b.resolution ?? 0) - (a.resolution ?? 0));
    const pick = steps.find((l) => (l.resolution ?? 0) <= edge) ?? steps.at(-1), f = pick?.maps ?? src.maps ?? {};
    const side = Math.min(edge, pick?.resolution || edge);
    for (const p of [f.basecolor, q === 'low' ? undefined : f.normal, f.orm]) if (p && !maps.has(p)) { maps.add(p); texels += side * side; }
  }

  const pieces = new Set<string>();
  let nth = 0;
  for (const f of spec.furniture ?? []) {
    if (pieces.has(f.asset)) continue;
    pieces.add(f.asset);
    const a = lib?.get(f.asset);
    if (!a) { if (!lib) { texels += Math.min(FIT.pieceTexels, PIECE[q] ** 2 * 3); tris += FIT.pieceTris; } continue; }
    const ls = chain(a), l = ls[Math.min(ls.length - 1, fine(q) ? 0 : q === 'medium' ? 1 : 2)];
    const m = model(a, l, q, PIECE[q], FIT.pieceTexels, FIT.pieceTris, 3);
    tris += m.tris;
    if (a.category === 'furniture' && !a.id.startsWith('furn_home_')) texels += m.texels / (1 + FIT.shared * nth++); else lent += m.texels;
  }

  const lit = new Set<string>();
  let light = 0;
  const most = LIGHT[q] ** 2;
  const bake = (k: string | undefined, guess: (n: number) => number) => {
    const p = k ? files[k] : undefined;
    if (!p) return { n: 0, t: 0 };
    const n = stored(p), t = guess(n);
    if (!lit.has(p)) { lit.add(p); light += Math.min(t, most); }
    return { n, t };
  };
  for (const lm of ((level && spec.lightmapsLod?.[level]) || spec.lightmaps || []) as (HeroLightmap & { night?: { map?: string } })[]) {
    if (lm.vertex) continue;
    const l = bake(lm.map, (n) => (n >= FIT.full ? FIT.atlas : lightTexels(n, FIT.light)));
    bake(lm.daylight?.map, (n) => (n && l.n ? (n < l.n * FIT.half ? l.t / 4 : l.t) : lightTexels(n, FIT.sky)));
    bake(lm.night?.map, (n) => lightTexels(n, FIT.sky));
  }

  const geo = tris * FIT.tri;
  const raw = blocks ? 0 : texels, packed = texels - raw;
  const plain = (raw + light) * PLAIN + lent * PLAIN;
  const gpu = packed * BLOCKS + plain + geo;
  const cpu = geo + FIT.fixed + lent * 4 + (gpuOnly ? 0 : packed * BLOCKS + (raw + light) * 4);
  return footprint(cpu, gpu, (texels + light + lent) * 4 * (fine(q) ? FIT.overlap : 1) + (blocks ? Math.min(FIT.copies, texels) : 0) + geo + FIT.fixed);
}

export function estimate(entry: AssetEntry, spec: Spec, quality: Quality): Footprint {
  const q: Quality = quality in SURFACE ? quality : 'high', k = `${entry.id}|${q}`;
  const known = seen.get(k);
  if (known) return { ...known };
  let f = guesses.get(k);
  if (!f) guesses.set(k, (f = foresee(entry, spec ?? {}, q)));
  return { ...f };
}

export type Counted = Pick<Load, 'group'> & Partial<Pick<Load, 'v' | 'i' | 'light'>>;

export function measure(load: Counted): Footprint {
  const t = new Tally().tree(load.group), light = load.light as Any;
  if (light) {
    t.texture(light.rig?.field); t.texture(light.rig?.night?.field);
    for (const f of light.floors ?? []) for (const k in f) if (ArrayBuffer.isView(f[k])) t.array(f[k]);
  }
  t.array(load.v); t.array(load.i);
  const f = t.done(), name = load.group.name ?? '';
  if (name.startsWith('authored:') && setting.quality) {
    const k = `${name.slice(9)}|${setting.quality}`, was = guesses.get(k) ?? seen.get(k);
    seen.set(k, footprint(f.cpu, f.gpu, was?.peak));
  }
  return f;
}
