
import * as THREE from 'three/webgpu';
import { compressOnGpu } from '../../core/slim/compress.ts';
import { defineModule, type Quality } from '../../core/types.ts';
import { MATERIAL_KEYS, type BuildingMaterial, type BuildingScope, type MaterialInfo, type MaterialKey, type MaterialLookup, type MaterialOpts } from './api.ts';
import { aliasTint, exactKey, isCore, normalizeKey, resolveKey } from './aliases.ts';
import { buildingRoutes, indexAssets, indexBuildingAssets, isIndoor, loadAuthored, placementOf, tileOf, type BuildingSlot, type Slot } from './authored.ts';
import { authoredWant, buildingSize, fitBudget } from './budget.ts';
import { Holds } from './held.ts';
import { holdIndoors, mend } from './hillclimb/ldmods-indoors.ts';
import { loadAlongside, startEarly } from './hillclimb/mats-ahead.ts';
import { buffers, finish, glaze, type Finished, type Job } from './finish.ts';
import { macroTexture } from './gen.ts';
import { RECIPES } from './recipes.ts';
import { drawSoon, shelveAll, unpackedAhead } from './shelved.ts';
import { createStream } from './stream.ts';
import { buildGraph, makeShared, type Graph, type Shared, type TexSet } from './shader.ts';
import { SURFACES, extraSurface, sheltered, type Surface } from './surface.ts';
import { loadWeathering } from './weathering.ts';
import { dropFinal } from '../../core/hillclimb/mem/pix-drop.ts';

type Sizes = [number, number, number];
const RES: Record<Quality, { sizes: Sizes; authored: Sizes; floor: Sizes; cap: number; mib: number; aniso: number; own: [size: number, mib: number] }> = {
  low: { sizes: [128, 256, 256], authored: [128, 256, 256], floor: [128, 128, 256], cap: 256, mib: 40, aniso: 2, own: [256, 4] },
  medium: { sizes: [256, 256, 512], authored: [256, 256, 512], floor: [128, 256, 256], cap: 512, mib: 80, aniso: 4, own: [256, 8] },
  high: { sizes: [256, 512, 512], authored: [256, 512, 1024], floor: [256, 512, 512], cap: 512, mib: 160, aniso: 8, own: [512, 24] },
  ultra: { sizes: [256, 512, 1024], authored: [512, 1024, 1024], floor: [256, 512, 512], cap: 1024, mib: 320, aniso: 16, own: [1024, 48] },
};
const PRIME = new Set(['brick_red', 'grass', 'asphalt', 'sidewalk', 'limestone', 'concrete']);
const coreWeight = (k: MaterialKey) => (PRIME.has(k) ? 6 : RECIPES[k].res === 2 ? 3 : 2.5);

type Mat = THREE.MeshStandardNodeMaterial;
type Hit = { e?: Entry; tint?: number; direct?: boolean };
interface Entry { id: string; name: string; key: MaterialKey; surface: Surface; set: TexSet; extra: boolean; asset?: string; graph?: Graph; indoorGraph?: Graph; natural: THREE.Color }

async function pool<T>(items: T[], n: number, f: (t: T) => Promise<void>) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) await f(items[i++]); }));
}

function dataTex(data: Uint8Array, n: number, srgb: boolean, aniso: number) {
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = aniso;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

function workers() {
  const count = Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 4) - 1));
  const all = new Set<Worker>(), idle: Worker[] = [], queue: { job: Job; done: (f: Finished | null) => void }[] = [];
  let broken = false;
  const spawn = () => {
    try { const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }); all.add(w); idle.push(w); } catch { broken = true; }
  };
  const pump = () => {
    while (queue.length) {
      if (!idle.length && !broken && all.size < count) spawn();
      if (!idle.length && all.size) return;
      const { job, done } = queue.shift()!, w = idle.pop();
      if (!w) { done(finish(job)); continue; }
      w.onmessage = (e: MessageEvent<Finished>) => { idle.push(w); done(e.data); pump(); };
      w.onerror = (e) => { e.preventDefault(); w.terminate(); all.delete(w); broken = true; done(job.baked ? null : finish(job)); pump(); };
      w.postMessage(job, job.baked ? buffers(job.baked) : []);
    }
  };
  return {
    run: (task: Job) => new Promise<Finished | null>((done) => { queue.push({ job: task, done }); pump(); }),
    close: () => { for (const w of all) w.terminate(); },
  };
}

const surfaceOf = (s: Slot) => (s.tier > 0 ? extraSurface(s.name, s.base, isIndoor(s.asset)) : SURFACES[s.base]);
const textures = (e: Entry) => [e.set.map, e.set.normalMap, e.set.ormMap];
const num = (v: unknown, d: number) => (typeof v === 'number' ? v : d);

let shared: Shared, stream: ReturnType<typeof createStream> | undefined;

export default defineModule({
  name: 'materials',
  order: 0,
  init: async function init(ctx) {
    const early = startEarly(ctx, 'materials', () => init(ctx));
    if (early) return early;
    const q = RES[ctx.config.quality] ?? RES.high;
    const aniso = Math.min(q.aniso, ctx.renderer.getMaxAnisotropy?.() ?? q.aniso);
    const t0 = performance.now();
    const weathering = loadWeathering(ctx.assets, ctx.config.quality, aniso);
    const entries = new Map<string, Entry>(), routes = new Map<string, Entry>();
    const add = (name: string, key: MaterialKey, { baked: b, layout }: Finished, size: [number, number], surface: Surface, slot?: Slot) => {
      const [map, normalMap, ormMap] = [b.albedo, b.normal, b.orm].map((d, i) => {
        const t = dataTex(d, Math.sqrt(d.length / 4), i === 0, aniso);
        compressOnGpu(t.source);
        t.name = `${name}.${['albedo', 'normal', 'orm'][i]}`;
        t.repeat.set(1 / size[0], 1 / size[1]);
          return t;
      });
      const natural = new THREE.Color().setRGB(...b.mean), x = slot?.asset.extra ?? {};
      if (x.tintable === true && surface.base !== undefined) natural.set(surface.base);
      const e: Entry = { id: slot?.asset.id ?? name, name, key, surface, extra: !!slot && slot.tier > 0, asset: slot?.asset.id, natural, set: { map, normalMap, ormMap, size, mean: b.mean, meanRough: b.meanRough, meanMetal: b.meanMetal, layout } };
      return e;
    };

    const slots = indexAssets(ctx.assets.entries.values()), vary = ctx.config.quality !== 'low';
    const plan = [
      ...slots.map((slot) => ({ key: slot.base, slot: slot as Slot | undefined, ...authoredWant(slot.name, slot.tier, RECIPES[slot.base].res, isIndoor(slot.asset) === true, q.authored, q.floor, q.cap) })),
      ...MATERIAL_KEYS.filter((k) => !slots.some((s) => s.name === k)).map((key) => {
        const r = RECIPES[key].res;
        return { key, slot: undefined, size: q.sizes[r], floor: Math.min(q.sizes[r], q.floor[r]), weight: coreWeight(key), optional: false, lean: false };
      }),
    ];
    fitBudget(plan, q.mib * 1048576);
    const cpu = workers();
    const fill = (jobs: { key: MaterialKey; size: number }[]) => Promise.all([...jobs].sort((a, b) => b.size - a.size).map(async ({ key, size }) => {
      const s = SURFACES[key], f = await cpu.run({ name: key, key, size, layout: vary ? s.layout : undefined });
      entries.set(key, add(key, key, f!, RECIPES[key].size, s));
    }));
    let alongside: ReturnType<typeof loadAlongside> | undefined;
    const fetchSet = async (cpu: ReturnType<typeof workers>, s0: Slot, size: number) => {
      const s = surfaceOf(s0);
      const got = await alongside?.take(s0);
      if (got) return add(s0.name, s0.base, got.f, got.tile ?? RECIPES[s0.base].size, s, s0);
      const load = async () => {
        const a = await loadAuthored(ctx.assets, s0.asset, size).catch((err) => { console.warn(`material asset ${s0.asset.id}`, err); return null; });
        if (a && s0.asset.extra?.alpha_mode === 'blend' && s.kind === 'glass') glaze(a);
        return a;
      };
      for (let tries = 0; tries < 2; tries++) {
        const a = await load();
        if (!a) return undefined;
        const f = await cpu.run({ name: s0.name, key: s0.base, baked: a, layout: vary ? s.layout : undefined, mode: s0.asset.extra?.scanned === true ? 'scan' : undefined });
        if (f) return add(s0.name, s0.base, f, a.tile ?? RECIPES[s0.base].size, s, s0);
      }
      return undefined;
    };
    const later = holdIndoors(ctx, plan, { surface: surfaceOf, add: (s, f, tile, surf) => add(s.name, s.base, f, tile, surf, s), fetch: async (s, n) => { const c = workers(); try { return await fetchSet(c, s, n); } finally { c.close(); } }, generate: async (j) => finish(j), find: (k, v) => (v !== undefined ? (stream?.homeOf(k, v) as Entry | undefined) : stream?.lazy(k) ? undefined : lookup(k).e) }, (s, e) => { entries.set(e.name, e); routes.set(e.name, e); for (const a of s.aliases) routes.set(a, e); });
    const sets = later.now.filter((w) => w.slot && w.size).sort((a, b) => b.size - a.size);
    alongside = loadAlongside(ctx, sets, surfaceOf);
    await Promise.all([
      fill(plan.filter((w) => !w.slot)),
      pool(sets, 12, async ({ slot, size }) => {
        const e = await fetchSet(cpu, slot!, size);
        if (e) { entries.set(e.name, e); routes.set(e.name, e); for (const a of slot!.aliases) routes.set(a, e); }
      }),
    ]);
    await fill(plan.filter((w) => !w.optional && !entries.has(w.key)).map((w) => ({ key: w.key, size: w.size >= 512 ? w.size / 2 : w.size })));
    cpu.close(); alongside.close();
    let bytes = 0;
    for (const e of entries.values()) bytes += later.bytes(e);
    const authored = [...entries.values()].filter((e) => e.asset).length;
    shared = makeShared(dataTex(macroTexture(256), 256, false, 1), vary);
    performance.measure('materials:init', { start: t0, detail: { sets: entries.size, authored, bytes } });
    console.info(`[materials] ${entries.size} sets (${authored} authored, ${Math.round(bytes / 1048576)} MiB) in ${Math.round(performance.now() - t0)} ms`);

    const local = indexBuildingAssets(ctx.assets.entries.values());
    const standIn = buildingRoutes(local);
    const found = new Map<string, Hit>();
    const lookup = (k: string): Hit => {
      let f = found.get(k);
      if (!f) {
        const n = typeof k === 'string' ? normalizeKey(k) : '', direct = isCore(n) ? entries.get(n) : routes.get(n);
        const key = direct?.key ?? standIn.get(n)?.base ?? resolveKey(k);
        f = { e: direct ?? (key ? entries.get(key) : undefined), tint: key && !direct?.extra ? aliasTint(k) : undefined, direct: !!direct || !!exactKey(n) };
        found.set(k, f);
      }
      return f;
    };
    const cache = new Map<string, Mat>();

    const parse = ({ e, tint }: Hit, o: MaterialOpts) => {
      const c = o.color ?? (e ? tint : 0x8a8884);
      return { e: e ?? entries.get('wall_paint')!, color: c === undefined || c === null || c === '' ? null : new THREE.Color(c) };
    };

    const make = (e: Entry, color: THREE.Color | null, o: MaterialOpts): Mat => {
      const due = later.touch(e);
      const { surface: s, set: t } = e;
      if (due) { const m = dress(e.name, e.natural, t, buildGraph(t, s, shared), s, color, o); void due.then(() => mend(m, make(e, color, o))); return m; }
      const g = o.weather === false && !s.dry ? (e.indoorGraph ??= buildGraph(t, sheltered(s), shared)) : (e.graph ??= buildGraph(t, s, shared));
      return dress(e.name, e.natural, t, g, s, color, o);
    };
    const dress = (name: string, natural: THREE.Color, t: TexSet, g: Graph, s: Surface, color: THREE.Color | null, o: MaterialOpts): Mat => {
      const m = new THREE.MeshStandardNodeMaterial();
      m.name = name;
      if (!(o.weather ?? !s.dry)) m.userData.weather = false;
      m.color.copy(natural);
      if (color) {
        m.color.copy(color);

        const cap = o.vertexColors ? 1 : s.kind === 'glass' ? 0.16 : s.kind === 'water' ? 0.2 : t.meanMetal > 0.5 ? 1 : 0.9, peak = Math.max(m.color.r, m.color.g, m.color.b);
        if (peak > cap) m.color.multiplyScalar(cap / peak);
      }
      m.roughness = t.meanRough;
      m.metalness = t.meanMetal;
      m.vertexColors = !!o.vertexColors;
      m.map = t.map; m.normalMap = t.normalMap; m.roughnessMap = t.ormMap; m.aoMap = t.ormMap;
      if (t.meanMetal > 0.01) m.metalnessMap = t.ormMap;
      m.colorNode = g.color; m.roughnessNode = g.rough; m.metalnessNode = g.metal; m.normalNode = g.normal; m.aoNode = g.ao;
      if (o.opacity !== undefined && o.opacity < 1) {
        m.transparent = true; m.opacity = Math.max(0, o.opacity); m.depthWrite = false;
        if (s.kind === 'glass') m.metalness = 0.3;
      }
      return m;
    };

    const infoOf = (h: Hit): MaterialInfo => {
      const { e, color } = parse(h, {});
      return later.info(e, { key: e.key, tileSize: [...e.set.size], color: color ?? e.natural.clone(), roughness: e.set.meanRough, metalness: e.set.meanMetal, asset: e.asset });
    };
    let live = false;
    const use = (e: Entry, o: MaterialOpts, own: boolean) => {
      if (!live && !own && o.color === undefined && !o.vertexColors && o.weather === undefined && o.opacity === undefined && o.variant === undefined) return;
      if (later.waits(e)) return;
      drawSoon(e.set.map); drawSoon(e.set.normalMap); drawSoon(e.set.ormMap);
    };
    const lookups = (find: (k: string) => Hit): MaterialLookup => ({
      get(k, o = {}) {
        const { e, color } = parse(find(k), o);
        const id = `${e.id}|${color ? color.getHexString() : ''}|${o.vertexColors ? 1 : 0}|${o.weather ?? ''}|${o.opacity ?? ''}`;
        let m = cache.get(id);
        if (!m) { const due = later.touch(e); m = make(e, color, o); if (!due) cache.set(id, m); }
        use(e, o, false);
        return m;
      },
      clone: (k, o = {}) => { const { e, color } = parse(find(k), o); use(e, o, true); return make(e, color, o); },
      resolve: (k) => find(k).e?.key,
      info: (k) => infoOf(find(k)),
    });
    const general = lookups(lookup);
    const byId = new Map([...entries.values()].map((e) => [e.id, e]));
    const st = (stream = createStream(ctx, {
      shared, startup: [...byId.values()], lookup: (k) => lookup(k).e, touch: (s) => later.touch(s as Entry),
      make: (id, t, g, s, natural, o) => dress(id, natural, t, g, s, o.color === undefined || o.color === null ? null : new THREE.Color(o.color), o),
    }, aniso));
    for (const e of byId.values()) st.adopt(e);

    const off = ctx.events.on('game:ready', () => { off(); live = true; shelveAll([...byId.values()].flatMap(textures), ctx.renderer, !ctx.config.capture); });
    let hit: Hit | undefined;
    const chosen = lookups(() => hit!);
    const streamed = (k: string, o: MaterialOpts, own: boolean): Mat => {
      const plain = own ? general.clone : general.get;
      if (o.variant === undefined && !o.raw && (o.relief ?? 'none') === 'none' && !st.lazy(k)) return plain(k, o);
      const r = st.lookup(k, o, own);
      if (!('set' in r)) return r;
      const h = lookup(k);
      hit = h.e === r ? h : { e: r as Entry, direct: true };
      return own ? chosen.clone(k, o) : chosen.get(k, o);
    };
    const extended: MaterialLookup = {
      get: (k, o = {}) => streamed(k, o, false),
      clone: (k, o = {}) => streamed(k, o, true),
      resolve: (k) => st.lazy(k)?.key ?? general.resolve(k),
      info(k) {
        const i = st.lazy(k);
        return i ? { key: i.key, tileSize: [i.tileSize[0], i.tileSize[1]], color: i.color.clone(), roughness: i.roughness, metalness: i.metalness, asset: i.asset } : general.info(k);
      },
    };

    const described: (BuildingSlot & { d: BuildingMaterial })[] = local.map((s) => {
      const x = s.asset.extra ?? {}, surf = surfaceOf(s), tintable = x.tintable === true;
      const color = new THREE.Color(tintable && surf.base !== undefined ? surf.base : typeof x.avg_color === 'string' ? x.avg_color : 0x808080);
      const d: BuildingMaterial = {
        key: s.base, tileSize: [...(tileOf(s.asset) ?? RECIPES[s.base].size)], color, roughness: num(x.avg_roughness, 0.8), metalness: num(x.avg_metalness, 0),
        asset: s.asset.id, name: s.name, aliases: s.aliases, buildings: s.buildings, indoor: !!surf.dry, placement: placementOf(s.asset), tintable, tags: s.asset.tags ?? [],
      };
      return { ...s, d };
    });
    const ofBuilding = (id: string) => described.filter((s) => s.buildings.includes(id));
    const held = new Holds<Entry>((id, e) => {
      for (const [k, m] of cache) if (k.startsWith(`${id}|`) && m.map === e.set.map) { cache.delete(k); m.dispose(); }
      for (const t of textures(e)) t.dispose();
    });

    const wear = await weathering;
    ctx.events.on('game:ready', () => dropFinal(ctx.renderer, wear.texture));
    ctx.services.materials = {
      ...extended,
      ...st.service,
      weathering: wear,
      uploaded: () => unpackedAhead(),
      buildingMaterials: (id) => (id === undefined ? described : ofBuilding(id)).map((s) => s.d),
      async forBuilding(id) {
        const slots = ofBuilding(id), size = buildingSize(q.own[0], slots.length, q.own[1] * 1048576), crew = workers();
        const going: Promise<unknown>[] = [];
        const leases = slots.map((s) => held.take(s.asset.id, () => { const p = fetchSet(crew, s, size); going.push(p); return p; }));
        const loaded = await Promise.all(leases.map((l) => l.entry));
        void Promise.allSettled(going).then(() => crew.close());
        const live = slots.flatMap((s, i) => { const e = loaded[i]; return e ? [{ ...s, e, d: { ...s.d, ...infoOf({ e }), asset: e.id } }] : []; });
        const mine = buildingRoutes(live);
        let open = true;
        const own = (k: string) => {
          if (!open || !mine.size || typeof k !== 'string') return undefined;
          const g = lookup(k);
          return mine.get(normalizeKey(k)) ?? (g.direct ? mine.get(g.e!.name) : undefined);
        };
        const inner = lookups((k) => { const s = own(k); return s ? { e: s.e } : lookup(k); });
        const scope: BuildingScope = {
          get: (k, o) => (own(k) ? inner.get(k, o) : extended.get(k, o)),
          clone: (k, o) => (own(k) ? inner.clone(k, o) : extended.clone(k, o)),
          info: (k) => (own(k) ? inner.info(k) : extended.info(k)),
          resolve: (k) => (own(k) ? inner.resolve(k) : extended.resolve(k)),
          own: live.map((s) => s.d),
          find: (k) => own(k)?.d,
          release() { if (!open) return; open = false; for (const l of leases) l.release(); },
        };
        return scope;
      },
    };
  },
  update(_dt, ctx) { shared.time.value = ctx.time; },
  lateUpdate(dt) { stream?.update(dt); },
});
