
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import type * as THREE from 'three/webgpu';
import type { AssetEntry, Assets } from './assets.ts';
import { startupFor } from './startup.ts';
import { Cancelled, Lane, MB, Stream, streamFor, textureBytes, type Resource } from './stream.ts';
import type { Ctx, Quality } from './types.ts';
import { isExact, ownFile, type Carrier } from './ultra-data.ts';
import { decodeImage, dropImage, isHdrPath, isPicturePath, type DecodeSpec } from './ultra-decode.ts';
import { Governor, YIELD, type Fill } from './ultra-yield.ts';

export interface UltraLightmap {
  map?: string;
  nodes?: string[];
  texcoord?: number;
  content?: 'lamps' | 'fixed' | 'ao';
  encoding?: 'srgb' | 'linear' | 'rgbm' | 'hdr';
  scale?: number;
  daylight?: { map?: string; scale?: number };
}

export interface UltraEntry extends AssetEntry {
  for?: string;
  tier: Quality;
  path: string;
  maps: Record<string, string>;
  textures?: Record<string, string>;
  exact?: boolean | string[];
  lightmaps?: UltraLightmap[];
  triangles?: number;
  draw_calls?: number;
  max_distance_m?: number;
}

export interface UltraTextureOptions {
  srgb?: boolean;
  size?: number;
  flipY?: boolean;
  clamp?: boolean;
  group?: string;
  signal?: AbortSignal;
  exact?: boolean;
}
export type ReadOpts = { signal?: AbortSignal } | AbortSignal;
export interface HoldOptions extends UltraTextureOptions {
  as?: 'texture' | 'bytes' | 'model' | 'image';
}
export interface UltraLease<T = unknown> { readonly value: T;   release(): void }
type Ref = string | UltraEntry;
const signalOf = (o?: ReadOpts) => (o && 'aborted' in o ? o : (o as { signal?: AbortSignal } | undefined)?.signal);

type Library = Pick<Assets, 'get' | 'gltf' | 'release' | 'fetch'> & Partial<Pick<Assets, 'carriers' | 'hide' | 'capOf'>>;
const OWN = ['lods', 'hifi', 'maps', 'path', 'bytes', 'preview', 'variants'] as const;
const MOST = 4096;
const hasModel = (e: { path?: string }) => /\.(glb|gltf)$/i.test(e.path ?? '');

export function resolve(raw: Partial<UltraEntry> & { id: string }, shared?: AssetEntry): UltraEntry {
  const base: Record<string, unknown> = { ...shared };
  for (const k of OWN) delete base[k];
  const e = { ...base, ...raw, path: raw.path ?? '', maps: raw.maps ?? {}, tier: 'ultra' } as UltraEntry;
  e.category ??= 'props';
  e.name ??= e.id;
  e.extra = { ...shared?.extra, ...raw.extra, hifi: true };
  const texels = (raw.hifi as { texels?: number } | undefined)?.texels;
  if (e.path) e.lods = raw.lods?.length ? raw.lods : [{ level: 0, path: e.path, triangles: raw.triangles, max_distance_m: raw.max_distance_m, draw_calls: raw.draw_calls, texels, bytes: raw.bytes } as NonNullable<AssetEntry['lods']>[number]];
  return e;
}

type Any = any;
function bakesOf(e: UltraEntry, shared?: AssetEntry) {
  const out = new Set<string>(), x: Any = e.extra ?? {};
  for (const list of [e.lightmaps, shared?.lightmaps, x.interior?.lightmaps, x.hero?.lightmaps, x.lightmaps]) {
    for (const l of Array.isArray(list) ? list : []) for (const k of [l?.map, typeof l?.daylight === 'string' ? l.daylight : l?.daylight?.map]) if (typeof k === 'string') out.add(k);
  }
  const b = x.bakedLight?.maps;
  if (b && typeof b === 'object') for (const v of Object.values<Any>(b)) for (const k of typeof v === 'string' ? [v] : Object.values(v ?? {})) if (typeof k === 'string') out.add(k);
  return out;
}
const words = (k: string) => k.replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase().split(/[^a-z]+/);
const LIGHT = new Set(['light', 'lights', 'lighting', 'lightmap', 'lightmaps', 'lm', 'lmap', 'daylight', 'skylight', 'sunlight', 'lamp', 'lamps', 'bake', 'baked', 'irradiance', 'radiance', 'gi', 'bounce', 'indirect', 'illumination', 'ao', 'occlusion', 'occl', 'shadow', 'visibility']);
const namedBake = (k: string) => words(k).some((w) => LIGHT.has(w));

const turn = () => new Promise<void>((ok) => setTimeout(ok, 0));
function unless<T>(p: Promise<T>, signal?: AbortSignal): Promise<T | null> {
  if (!signal) return p;
  if (signal.aborted) return Promise.resolve(null);
  return new Promise((ok) => {
    const stop = () => ok(null);
    signal.addEventListener('abort', stop, { once: true });
    p.then((v) => { signal.removeEventListener('abort', stop); ok(v); }, () => { signal.removeEventListener('abort', stop); ok(null); });
  });
}

export interface UltraOptions {
  start?: Promise<void>;
  floatMips?: boolean;
  decode?: (b: Blob, path: string, s: DecodeSpec) => Promise<THREE.Texture>;
}

export class Ultra {
  readonly enabled: boolean;
  readonly tier: Quality = 'ultra';
  readonly ready: Promise<void>;
  readonly governor = new Governor();
  private lib: Library | null;
  private backing: Stream | null = null;
  private floatMips: boolean;
  private decode: NonNullable<UltraOptions['decode']>;
  private upgrades = new Map<string, UltraEntry>();
  private all = new Map<string, UltraEntry>();
  private info = new Map<string, { exact: boolean; bake: boolean; group: string }>();
  private made = new Map<string, Resource>();
  private work = new Set<Promise<unknown>>();
  private touched = 0;
  private opened = false;
  private watchers = new Set<(open: boolean) => void>();
  private told = true;
  private at: { x: number; z: number } | null = null;
  private taking = 0;

  constructor(lib: Library | null = null, o: UltraOptions = {}) {
    const carriers = lib?.carriers ?? [];
    this.lib = carriers.length ? lib : null;
    this.enabled = !!this.lib;
    this.floatMips = o.floatMips ?? true;
    this.decode = o.decode ?? decodeImage;
    this.ready = this.lib ? (o.start ?? Promise.resolve()).then(() => { for (const c of carriers) this.add(c); this.opened = true; }) : Promise.resolve();
  }


  get open() { return this.enabled && this.governor.open; }

  onYield(f: (open: boolean) => void): () => void {
    this.watchers.add(f);
    return () => { this.watchers.delete(f); };
  }

  force(open: boolean | null) { this.governor.forced = open; this.tell(); }

  frame(ms: number, fill: () => Fill, at?: { x: number; z: number }, moving = false) {
    if (at) {
      if (this.at && Math.hypot(at.x - this.at.x, at.z - this.at.z) > 50) this.governor.pause();
      this.at ??= { x: 0, z: 0 };
      this.at.x = at.x; this.at.z = at.z;
    }
    if (moving) this.governor.pause();
    const busy = this.opened && (this.work.size > 0 || this.taking > 0 || (this.backing?.memory.pending ?? 0) > 0);
    if (this.governor.frame(ms, fill, busy)) this.tell();
  }

  private tell() {
    const now = this.governor.open;
    if (now === this.told) return;
    this.told = now;
    for (const f of [...this.watchers]) try { f(now); } catch (err) { console.warn('ultra', err); }
  }

  stats() {
    const m = this.backing?.memory.used;
    return { upgrades: [...this.all.keys()], open: this.open, why: this.governor.why, forced: this.governor.forced, ms: Math.round(this.governor.ms * 10) / 10, heldMB: m ? Math.round((m.texture + m.geometry) / MB) : 0 };
  }


  get stream(): Stream | null {
    if (!this.backing && this.lib) {
      const l = this.lib;
      this.backing = new Stream({ get: (id) => l.get(id), gltf: (id, n, s, rests) => l.gltf(id, n, s, rests), release: (id, n) => l.release(id, n), fetch: (p) => l.fetch(p), texture: async () => null },
        { budget: { texture: 2048 * MB, geometry: 512 * MB }, quality: 'ultra', cache: 0, slots: 6 });
      this.backing.memory.immediate = true;
      this.backing.memory.spare = 0;
      const files = this.backing.content.files, take = files.take.bind(files);
      files.take = async (...a) => { this.taking++; try { return await take(...a); } finally { this.taking--; this.governor.pause(YIELD.settle); } };
    }
    return this.backing;
  }

  private add(c: Carrier) {
    try {
      const lib = this.lib!, shared = lib.get(c.for), e = resolve(c.upgrade as Partial<UltraEntry> & { id: string }, shared);
      this.all.set(e.id, e); this.upgrades.set(c.for, e);
      if (hasModel(e)) lib.hide?.(e);
      const group = e.category, bakes = bakesOf(e, shared);
      const note = (f: string | undefined, k: string) => { if (!f) return; const was = this.info.get(f), exact = isExact(e, k); if (!was || (exact && !was.exact)) this.info.set(f, { exact, bake: bakes.has(k) || namedBake(k), group }); };
      for (const l of [e, ...(e.lods ?? [])]) {
        for (const [k, f] of Object.entries(l.maps ?? {})) note(f, k);
        if (l.path && isPicturePath(l.path)) note(l.path, 'path');
      }
      for (const b of Object.values(e.textures ?? {})) if (!this.info.has(b)) this.info.set(b, { exact: false, bake: false, group });
    } catch (err) { console.warn(`ultra: skipped ${c.id}`, err); }
  }

  private may(path: string) { return this.opened && typeof path === 'string' && this.all.has(path.split('/')[1]) && ownFile(path.split('/')[1], path); }

  get(id: string): UltraEntry | undefined { return this.upgrades.get(id) ?? this.all.get(id); }
  entries(): UltraEntry[] { return [...this.all.values()]; }
  get upgraded(): IterableIterator<UltraEntry> { return this.upgrades.values(); }


  track<T>(p: Promise<T>): Promise<T> {
    if (!this.lib) return p;
    this.touched++;
    this.work.add(p);
    const end = () => { this.work.delete(p); this.touched++; };
    p.then(end, end);
    return p;
  }

  private start<T>(signal: AbortSignal | undefined, f: () => Promise<T | null>): Promise<T | null> {
    if (!this.lib || signal?.aborted) return Promise.resolve(null);
    return this.track(this.opened ? f() : unless(this.ready.then(() => (signal?.aborted ? null : f())), signal));
  }

  bytes(path: string, o?: ReadOpts): Promise<ArrayBuffer | null> { return this.read(path, signalOf(o), (b) => b.arrayBuffer()); }
  json<T = any>(path: string, o?: ReadOpts): Promise<T | null> { return this.read<T>(path, signalOf(o), async (b) => JSON.parse(await b.text()) as T); }

  private read<T>(path: string, signal: AbortSignal | undefined, f: (b: Blob) => Promise<T>): Promise<T | null> {
    return this.start<T>(signal, async () => {
      if (!this.may(path)) return null;
      return unless(this.stream!.read(path, { signal }).then(f).catch((err) => { if (!signal?.aborted) console.warn(`ultra ${path}`, err); return null; }), signal);
    });
  }

  hold(path: string, o: HoldOptions & { as: 'bytes' }): Promise<UltraLease<ArrayBuffer> | null>;
  hold(path: string, o: HoldOptions & { as: 'model' }): Promise<UltraLease<GLTF> | null>;
  hold(path: string, o: HoldOptions & { as: 'texture' | 'image' }): Promise<UltraLease<THREE.Texture> | null>;
  hold(path: string, o?: HoldOptions): Promise<UltraLease<any> | null>;
  hold<T = any>(path: string, o: HoldOptions = {}): Promise<UltraLease<T> | null> {
    return this.start<UltraLease<T>>(o.signal, async () => {
      if (!this.open) return null;
      const e = this.get(path) ?? (hasModel({ path }) ? this.entries().find((x) => x.path === path) : undefined);
      const as = o.as ?? (e || hasModel({ path }) ? 'model' : isPicturePath(path) ? 'texture' : 'bytes');
      const r: Resource | null = as === 'model' ? (e ? this.model(e, o.group) : null) : as === 'bytes' ? this.bytesResource(path, o.group) : this.resource(path, as === 'image' ? { ...o, exact: true } : o);
      if (!r) return null;
      const lease = this.stream!.memory.acquire<T>(r, { priority: { lane: Lane.refine, score: 1 }, optional: false }), value = await unless(lease.ready, o.signal);
      if (value === null || o.signal?.aborted || !this.open) { lease.release(); return null; }
      return { value, release: () => lease.release() };
    });
  }

  model(id: Ref, group?: string): Resource<GLTF> | null {
    const e = typeof id === 'string' ? this.get(id) : id;
    if (!e || !hasModel(e) || !this.may(e.path)) return null;
    return this.stream!.content.model(e.id, 0, { group: group ?? e.category });
  }

  private bytesResource(path: string, group?: string): Resource<ArrayBuffer> | null {
    if (!this.may(path)) return null;
    const key = `ultra:bytes:${path}`;
    let r = this.made.get(key);
    if (!r) this.made.set(key, (r = {
      key, group: group ?? this.info.get(path)?.group ?? 'ultra', estimate: { texture: 256 << 10, geometry: 0 },
      load: async (scope) => { const value = await (await scope.read(path)).arrayBuffer(); return { value, cost: { texture: value.byteLength, geometry: 0 }, free() {} }; },
    }));
    return r;
  }

  resource(path: string, o: UltraTextureOptions = {}): Resource<THREE.Texture> | null {
    if (!this.may(path) || !isPicturePath(path)) return null;
    const i = this.info.get(path);
    const s: DecodeSpec = { size: Math.min(o.size ?? MOST, MOST), most: MOST, exact: !!i?.exact || !!o.exact, srgb: !!o.srgb, flipY: !!o.flipY, clamp: o.clamp ?? !!i?.bake, anisotropy: i?.bake ? 4 : 16, floatMips: this.floatMips };
    const key = s.exact ? `ultra:${path}|exact` : `ultra:${path}|${s.size}|${+s.srgb}${+!!s.flipY}${+s.clamp}`;
    let r = this.made.get(key);
    if (!r) {
      const edge = Math.min(s.size, 2048), per = isHdrPath(path) ? (s.exact ? 8 : 10.67) : s.exact ? 4 : 5.33;
      this.made.set(key, (r = {
        key, group: o.group ?? i?.group ?? 'ultra', estimate: { texture: Math.round(edge * edge * per), geometry: 0 },
        load: async (scope) => {
          const b = await scope.read(path);
          if (scope.signal.aborted) throw new Cancelled(path);
          const t = await this.decode(b, path, s);
          return { value: t, cost: { texture: textureBytes(t), geometry: 0 }, free: () => dropImage(t) };
        },
      }));
    }
    return r;
  }

  async settle(ms = 60000) {
    if (!this.lib) return;
    const end = performance.now() + ms;
    await this.ready;
    for (let i = 0; i < 20 && performance.now() < end; i++) {
      await turn();
      const mark = this.touched;
      if (this.work.size) {
        let t: ReturnType<typeof setTimeout> | undefined;
        await Promise.race([Promise.allSettled([...this.work]), new Promise((ok) => (t = setTimeout(ok, Math.max(0, end - performance.now()))))]);
        clearTimeout(t);
      }
      await turn();
      if (mark === this.touched && !this.work.size) return;
    }
  }
}

const NONE = new Ultra(), libs = new WeakMap<object, Ultra>();

export function ultraFor(ctx: Pick<Ctx, 'assets'>): Ultra { return libs.get(ctx.assets) ?? NONE; }

const HEAP = 8192 * MB;

export function attachUltra(ctx: Ctx): Ultra | null {
  if (!ctx.assets.carriers?.length) return null;
  const gl = (ctx.renderer?.backend as { gl?: WebGL2RenderingContext } | undefined)?.gl;
  const u = new Ultra(ctx.assets, { start: startupFor(ctx).done, floatMips: !gl || !!(gl.getExtension('EXT_color_buffer_float') ?? gl.getExtension('EXT_color_buffer_half_float')) });
  if (ctx.config.params.get('ultra') === 'force') u.force(true);
  libs.set(ctx.assets, u);
  if (ctx.config.capture) ctx.chunks.alongside.push(() => u.settle());
  return u;
}

export function fillOf(ctx: Pick<Ctx, 'assets'>): Fill {
  const m = streamFor(ctx)?.memory, held = m?.held();
  const heap = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? 0;
  return { stream: m && held ? Math.max(held.texture / m.budget.texture, held.geometry / m.budget.geometry) : 0, heap: heap / HEAP };
}
