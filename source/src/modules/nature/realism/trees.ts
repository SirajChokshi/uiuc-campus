
import * as THREE from 'three/webgpu';
import type { AssetEntry, Assets } from '../../../core/assets.ts';
import { startupFor } from '../../../core/startup.ts';
import { streamFor, type Resource } from '../../../core/stream.ts';
import type { Ctx, Quality } from '../../../core/types.ts';
import type { BakePart, Baked } from '../impostor.ts';
import { classify, textureOf, type Authored, type Library, type Part } from '../library.ts';
import { keepsOnGpu, once } from '../once.ts';
import { OneAtlas, forget } from '../hillclimb/gpu-vegmem-atlas.ts';
import { packSoon, packVertices } from '../hillclimb/gpu-vegmem-vertices.ts';
import { codeTrees } from '../slim/geometry.ts';
import type { Mip, Pixels } from '../pixels.ts';
import type { Pool } from '../pool.ts';
import type { N } from '../shading.ts';
import { packColour } from '../slim/surfaces.ts';
import { SPECIES, isConifer, speciesIndex } from '../species.ts';
import type { Grown, GrownMesh } from './trees-grow.ts';
import { runTreeJob, type AtlasPixels, type TreeJob } from './trees-jobs.ts';
import { crownSpan } from './trees-clear.ts';
import { classOf, delivered, expected, isEvergreen, remaining, share } from './trees-mix.ts';
import { CanopyShading, type CanopyLook, type CanopyMaps } from './trees-shading.ts';
import { KINDS, rgb, type AtlasInfo, type Kind, type RGB } from './trees-species.ts';

const ASSET = 'veg_canopy_atlas';
const TILE = 128;

interface Tier { tris: [number, number, number]; width: number; rank: number;   models?: number; near?: number; close?: number; budget?: [number, number, number] }
const TIERS: Record<Quality, Tier> = {
  low: { tris: [0, 3200, 500], width: 1024, rank: 0 },
  medium: { tris: [12000, 4000, 700], width: 2048, rank: 1, close: 24, budget: [360e3, 260e3, 70e3] },
  high: { tris: [28000, 7000, 1100], width: 4096, rank: 3, models: 5, close: 36, near: 95, budget: [900e3, 450e3, 140e3] },
  ultra: { tris: [40000, 10000, 1500], width: 4096, rank: 3, close: 55, near: 130, budget: [1800e3, 900e3, 260e3] },
};

interface Dressed { shading: CanopyShading; look: CanopyLook }

const adopted = new WeakMap<THREE.BufferGeometry, Dressed>();
const grown = new WeakSet<Authored>(), inForest = new WeakSet<Authored>();
export const isGrown = (a?: Authored) => !!a && grown.has(a);
export function spanOf(a?: Authored): THREE.Vector2 | undefined { return a ? spanIn(a.lods[0][0] ?? a.lods[1][0]) : undefined; }
export function spanIn(p?: Part): THREE.Vector2 | undefined {
  const g = p?.geo;
  return g ? ((g.userData.canopy as Dressed | undefined) ?? adopted.get(g))?.look.span : undefined;
}
export const isCanopy = (a?: Authored) => !!a && inForest.has(a);

export function treeDress(p: Part, range: N, shadow = false) {
  const d = (p.geo.userData.canopy as Dressed | undefined) ?? adopted.get(p.geo);
  if (d) packSoon(p.geo);
  return d?.shading.dress(d.look, range, shadow);
}

const entryOf = (assets: Assets): (AssetEntry & { info: AtlasInfo }) | null => {
  const e = assets.get?.(ASSET), info = e?.extra?.canopy as AtlasInfo | undefined;
  return e?.maps && info?.version === 1 ? { ...e, info } : null;
};

function withheld(assets: Assets, kept: Map<string, AssetEntry>) {
  const view = Object.create(assets) as Assets;
  view.find = (category, ...words) => assets.find(category, ...words).flatMap((e) => kept.get(e.id) ?? (classify(e)?.kind === 'tree' ? [] : e));
  return view;
}

async function runAll(jobs: TreeJob[], done: (i: number, r: AtlasPixels | Grown) => void) {
  let next = 0;
  const inline = async () => { while (next < jobs.length) { const i = next++; done(i, (await runTreeJob(jobs[i]))[0]); } };
  const lane = () => new Promise<void>((ok, fail) => {
    let w: Worker;
    try { w = new Worker(new URL('./trees-worker.ts', import.meta.url), { type: 'module' }); } catch { inline().then(ok, fail); return; }
    let i = 0, alive = false;
    const pull = () => { if (next >= jobs.length) { w.terminate(); ok(); } else { i = next++; w.postMessage(jobs[i]); } };
    w.onmessage = (e) => { alive = true; if (e.data.err) { w.terminate(); fail(new Error(e.data.err)); return; } done(i, e.data.r); pull(); };
    w.onerror = (e) => { e.preventDefault(); w.terminate(); if (alive) fail(new Error(e.message)); else runTreeJob(jobs[i]).then(([r]) => { done(i, r); return inline(); }).then(ok, fail); };
    pull();
  });
  const n = typeof Worker === 'undefined' ? 0 : Math.max(2, Math.min(6, (navigator.hardwareConcurrency || 4) - 2));
  if (!n) await inline(); else await Promise.all(Array.from({ length: Math.min(n, jobs.length) }, lane));
}

const join = (a: Float32Array, b: Float32Array) => { const o = new Float32Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; };
function merge([w, l]: [GrownMesh, GrownMesh]): GrownMesh {
  const n = w.pos.length / 3, idx = n + l.pos.length / 3 > 65535 ? new Uint32Array(w.idx.length + l.idx.length) : new Uint16Array(w.idx.length + l.idx.length);
  idx.set(w.idx);
  for (let i = 0; i < l.idx.length; i++) idx[w.idx.length + i] = l.idx[i] + n;
  return { pos: join(w.pos, l.pos), nor: join(w.nor, l.nor), uv: join(w.uv, l.uv), tint: join(w.tint, l.tint), crown: join(w.crown, l.crown), card: join(w.card, l.card), idx };
}

function geometry(m: GrownMesh) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(m.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(m.nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(m.uv, 2));
  g.setAttribute('tint', new THREE.BufferAttribute(m.tint, 4));
  g.setAttribute('crown', new THREE.BufferAttribute(m.crown, 4));
  g.setAttribute('card', new THREE.BufferAttribute(m.card, 4));
  g.setIndex(new THREE.BufferAttribute(m.idx, 1));
  g.computeBoundingBox(); g.computeBoundingSphere();
  g.userData.shared = true;
  return g;
}

const data = (l: Mip[]) => { const t = textureOf(l, 4); t.colorSpace = THREE.NoColorSpace; return t; };
const small = (l: Mip[]): Pixels => { const m = l.find((x) => x.width <= 1024) ?? l[0]; return { w: m.width, h: m.height, data: m.data }; };

const EXPOSURE = 1.12;
const GLOSS: Partial<Record<Kind['leaf'], number>> = { oak: 0.025, spruce: 0.012, pine: 0.01, locust: 0.012, maple: 0.018 };

export interface Forest {
  assets: Assets;
  perClass: number;
  plant(lib: Library, preset: { near: number; close: number; budget: [number, number, number] }): Promise<void>;
}

const STARTUP = 2048;
const mapsOf = (m: AtlasPixels): CanopyMaps => ({ color: packColour(textureOf(m.color, 4)), detail: data(m.detail), bark: packColour(textureOf(m.bark, 8)), barkNormal: data(m.barkNormal) });
const bytesOf = (m: AtlasPixels) => Object.values(m).reduce((n, l: Mip[]) => n + l.reduce((s, q) => s + q.data.byteLength, 0), 0);

type Load = (read: (path: string) => Promise<Blob>) => Promise<AtlasPixels>;
function refine(ctx: Ctx, width: number, load: Load, less: Load, read: (path: string) => Promise<Blob>, shading: CanopyShading, startup: CanopyMaps) {
  const drop = (m: CanopyMaps) => { for (const t of Object.values(m) as THREE.Texture[]) t.dispose(); };
  const fullOf = (p: AtlasPixels) => { const m = mapsOf(p); for (const t of Object.values(m) as THREE.Texture[]) once(ctx.renderer, t); return m; };
  const upload = (t: THREE.Texture) => ctx.renderer.initTexture(t);
  const show = (m: CanopyMaps) => { shading.swap(m); if (m !== startup) drop(startup); };
  const stream = streamFor(ctx);
  if (!stream) { ctx.events.on('game:ready', () => { load(read).then((p) => show(fullOf(p))).catch((err) => console.warn('nature: full tree atlas unavailable', err)); }); return; }
  const one = keepsOnGpu(ctx.renderer) ? new OneAtlas<CanopyMaps>(startup, {
    show: (m) => shading.swap(m), drop,
    retire: (m) => { for (const k of Object.keys(m) as (keyof CanopyMaps)[]) forget(m[k], k === 'color'); },
    again: async () => { const m = fullOf(await less(read)); for (const t of Object.values(m) as THREE.Texture[]) upload(t); return m; },
  }) : null;
  const resource: Resource<CanopyMaps> = {
    key: 'nature:canopy-atlas', group: 'trees', estimate: { texture: width * width * 4.7, geometry: 0 },
    async load(scope) {
      const px = await load((p) => scope.read(p)), maps = fullOf(px), cost = { texture: bytesOf(px), geometry: 0 };
      const uploads = (Object.keys(maps) as (keyof CanopyMaps)[]).map((k) => ({ bytes: px[k][0].data.byteLength, run: () => upload(maps[k]) }));
      return { value: maps, cost, uploads, free: () => (one ? one.free(maps) : drop(maps)) };
    },
  };
  const chain = stream.add<CanopyMaps>({ weight: 4, levels: [{ reach: 1, resource }, { reach: 2, resource: null }], show: (shown) => (one ? one.show(shown.get(0)) : show(shown.get(0) ?? startup)) });
  void startupFor(ctx.assets).done.then(() => chain.want(0, 8));
}

export function growForest(ctx: Ctx, perClass: number, pool: Pool, baked: Map<Authored, Promise<Baked>>): Forest | null {
  const assets = ctx.assets, e = entryOf(assets);
  if (!e) return null;
  const tier = TIERS[ctx.config.quality] ?? TIERS.high, info = e.info;
  const most = Math.max(tier.models ?? 0, perClass);
  const all = assets.find('vegetation'), hifi = delivered(all), byId = new Map(hifi.map((h) => [h.id, h]));
  const heroes = new Map(delivered(all, true).map((h) => [h.id, h]));

  const three = tier.tris[0] > 0;
  const plan = (i: number) => {
    const k = KINDS[i], mean = info.leaves[k.leaf].mean, gain = rgb(k.green).map((v, c) => (v / mean[c]) * EXPOSURE) as RGB;
    const look: CanopyLook = { gloss: GLOSS[k.leaf] ?? 0.016, span: new THREE.Vector2(0, k.h), vary: k.whorls ? 0 : 1 };
    const scale = Math.min(1.3, Math.max(0.55, (k.h * k.spread) / 6));
    const tris = tier.tris.map((t, l) => Math.round(t * (l === 2 && k.h < 9 ? 0.6 : scale))) as Tier['tris'];
    return { k, i, gain, look, tris };
  };

  const files = ['leaf_color', 'leaf_mask', 'leaf_detail', 'bark_color', 'bark_normal'];
  const coarse = e.lods?.find((l) => l.level === 1)?.maps, full = e.maps!;
  const width = coarse ? Math.min(STARTUP, tier.width) : tier.width;
  const read = async (path: string) => { const r = await assets.fetch(path); if (!r.ok) throw new Error(`${path}: ${r.status}`); return r.blob(); };
  const fetchAtlas = async (source: Record<string, string>, w: number, get: (p: string) => Promise<Blob>): Promise<TreeJob> => {
    const got = await Promise.all(files.map(async (f) => [f, await (await get(source[f])).arrayBuffer()] as const));
    return { type: 'atlas', job: { width: w, files: Object.fromEntries(got) } };
  };

  const made = new Map<number, Authored>();
  let shading: CanopyShading | undefined, startup: CanopyMaps, leaves: Pixels, failed = false;
  const finish = (p: ReturnType<typeof plan>, g: Grown) => {
    const lods = g.lods.map((l, n): Part[] => {
      if (n === 0 && !three) return [];
      const geo = geometry(merge(l));
      return [{ geo, map: startup.color, leaf: true, cutout: true, keepNormal: true }];
    });
    p.look.span = crownSpan(lods[three ? 0 : 1].map((q) => q.geo), !p.k.whorls);
    for (const [q] of lods) if (q) q.geo.userData.canopy = { shading: shading!, look: p.look } satisfies Dressed;
    const words = p.k.id.replace(/_/g, ' ');
    const a: Authored = { id: `tree_${p.k.id}_${p.k.h}`.replace('.', '_'), name: p.k.name, lods: [three ? lods[0] : lods[1], lods[2]], between: three ? lods[1] : undefined, height: g.height, radius: g.radius, size: new THREE.Vector3(g.radius * 2, g.height, g.radius * 2),
      trunk: g.trunk, weight: p.k.w, species: p.k.id, tags: `tree ${words}`, words: `tree ${words} ${p.k.name} ${p.k.sci}`.toLowerCase() };
    const bc = info.bark[p.k.bark].mean;
    const parts: BakePart[] = g.lods[1].map((m, q) => ({ ...m, px: q ? leaves : null, cutout: q === 1 }));
    parts[0].tint = g.lods[1][0].tint.map((v, q) => (q % 4 === 3 ? v : v * bc[q % 4]));
    const job = pool.run({ type: 'impostor', parts, tile: TILE });
    job.catch(() => {});
    baked.set(a, job);
    made.set(p.i, a); grown.add(a); inForest.add(a);
  };
  const grow = async (list: number[]) => {
    if (failed || !list.length) return;
    try {
      const plans = list.map(plan), grown: Grown[] = [], head = shading ? 0 : 1;
      const jobs: TreeJob[] = plans.map((p) => ({ type: 'grow', job: { kind: p.i, tris: p.tris, gain: p.gain, info } }));
      if (head) jobs.unshift(await fetchAtlas(coarse ?? full, width, read));
      await runAll(jobs, (i, r) => {
        if (i >= head) { grown[i - head] = r as Grown; if (shading) finish(plans[i - head], grown[i - head]); return; }
        const px = r as AtlasPixels;
        leaves = small(px.color); shading = new CanopyShading((startup = mapsOf(px)));
        grown.forEach((g, j) => finish(plans[j], g));
      });
    } catch (err) {
      console.warn('nature: realistic trees unavailable', err);
      failed = true;
      for (const a of made.values()) baked.delete(a);
      made.clear();
    }
  };
  const growing = grow(remaining(expected(hifi, most), tier.rank));

  return {
    assets: withheld(assets, heroes.size ? new Map([...byId, ...heroes]) : byId),
    perClass: most,
    async plant(lib, preset) {
      await growing;
      const loaded = [...lib.trees.values()].flat().flatMap((a) => { const e = byId.get(a.id); return e ? [{ e, a }] : []; });
      const want = remaining(loaded.map((l) => l.e), tier.rank);
      await grow(want.filter((i) => !made.has(i)));
      if (!made.size || !shading) return;
      share(loaded, tier.rank);
      const alike = new CanopyShading(textureOf([{ data: new Uint8Array([255, 255, 255, 255]), width: 1, height: 1 }]));
      for (const { e: h, a } of [...loaded, ...(lib.local ?? []).flatMap((a) => { const e = heroes.get(a.id); return e ? [{ e, a }] : []; })]) {
        inForest.add(a);
        const gloss = isEvergreen(h) ? 0.012 : 0.018, conifer = isConifer(SPECIES[classOf(h)].id);
        let span: THREE.Vector2 | undefined;
        const adopt = (m: Pick<Authored, 'lods' | 'between'>) => {
          const parts = [...m.lods, m.between ?? []].flat();
          if (!parts.length) return;
          const form = (span ??= crownSpan((m.lods[0].length ? m.lods[0] : parts).map((q) => q.geo), !conifer));
          for (const p of parts) adopted.set(p.geo, { shading: alike, look: { span: form, vary: conifer ? 0 : 0.6, gloss, map: p.map, cutout: p.cutout, flip: !p.keepNormal, relief: p.relief } });
        };
        adopt(a);
        if (a.close) a.close.adopt = (parts) => adopt({ lods: [parts] });
        if (a.slices) { const { load } = a.slices; a.slices.load = async (half, how) => { const m = await load(half, how); adopt(m); return m; }; }
      }
      for (const [i, a] of made) if (!want.includes(i)) baked.delete(a);
      for (const i of want) { const s = speciesIndex(KINDS[i].cls); lib.trees.set(s, [...(lib.trees.get(s) ?? []), made.get(i)!]); }
      packVertices(ctx.renderer);
      codeTrees(ctx, want.map((i) => made.get(i)!));
      if (tier.budget) preset.budget = tier.budget;
      if (tier.close) preset.close = tier.close;
      if (tier.near) preset.near = tier.near;
      if (tier.width > width) {
        const at = (source: Record<string, string>, w: number): Load => async (get) => { let px: AtlasPixels | undefined; await runAll([await fetchAtlas(source, w, get)], (_, r) => { px = r as AtlasPixels; }); return px!; };
        refine(ctx, tier.width, at(full, tier.width), at(coarse ?? full, width), read, shading, startup);
      }
    },
  };
}
