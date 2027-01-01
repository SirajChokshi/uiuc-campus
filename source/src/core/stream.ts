import { outdoorScenery } from './indoors-hop.ts';
import { holdCore } from './memcap/holders/index.ts';
import type { StreamHolder } from './memcap/holders/stream.ts';
import * as THREE from 'three/webgpu';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { AssetEntry } from './assets.ts';
import type { Bounds } from './data.ts';
import { boundsOf } from './geo.ts';
import { Gauge, settleWork, watchDownloads } from './progress.ts';
import type { Ctx, Quality } from './types.ts';
import { watchImages } from './kept-images.ts';
import { Content, type ContentOptions } from './stream/content.ts';
import { Downloads, FetchError, type ReadOptions } from './stream/fetch.ts';
import { Tenants, instances, join, type InstanceSpec, type Tenant, type TenantOptions } from './stream/hooks.ts';
import { Memory, type Cost, type Lease, type LeaseOptions, type MemoryOptions, type Resource } from './stream/memory.ts';
import { PresenceFirst } from './popin/cull-first.ts';
import { CoarseProps } from './stream/coarse.ts';
import { Planner, sitesOf, type Chain, type ChainSpec, type Level, type Where } from './stream/plan.ts';
import { contain, type Lane, type Priority } from './stream/queue.ts';

export { Cancelled, Lane, Queue, type Priority } from './stream/queue.ts';
export { Downloads, FetchError, type ByteSource, type ReadOptions } from './stream/fetch.ts';
export { Memory, type Cost, type Lease, type LeaseOptions, type Loaded, type LoadScope, type Part, type Resource } from './stream/memory.ts';
export { Planner, scoreFor, type Area, type Chain, type ChainSpec, type Level, type Where } from './stream/plan.ts';
export { Content, estimate, fileOf, geometryBytes, isHifi, measure, textureBytes, texturesOf, type Derived, type TextureOptions } from './stream/content.ts';

export type { BuiltLevel, InstanceSpec, Tenant, TenantOptions } from './stream/hooks.ts';

export const MB = 1024 * 1024;
const cost = (t: number, g: number): Cost => ({ texture: t * MB, geometry: g * MB });
export const BUDGET: Record<Quality, Cost> = { low: cost(80, 48), medium: cost(160, 80), high: cost(360, 160), ultra: cost(900, 320) };
export const SHARE: Record<string, number> = { props: 0.45, heroes: 0.62, vehicles: 0.4, furniture: 0.4, interiors: 0.4, storefronts: 0.3 };

const REACH: Record<Quality, number> = { low: 0.5, medium: 0.75, high: 1, ultra: 1.4 };
const DEFAULT_REACH = [60, 200, 800];

export interface PlaceOptions extends Partial<Omit<ChainSpec<GLTF>, 'levels' | 'show' | 'at'>> {
  x: number; y: number; z: number; yaw?: number;
  parent: THREE.Object3D;
  group?: string;
  prepare?: (o: THREE.Object3D, level: number) => void;
}

export interface ClaimSpec<T> extends Omit<ChainSpec<T>, 'levels' | 'show'> {
  at: Where;
  reach: number;
  load: Resource<T> | { model: string; lod?: number; group?: string };
  startup?: boolean;
  onLoad(value: T): void;
  onUnload?(value: T): void;
}

export class Stream {
  readonly downloads: Downloads;
  readonly memory: Memory;
  readonly planner: Planner;
  readonly content: Content;
  readonly quality: Quality;
  building: (id: string) => Bounds | undefined = () => undefined;
  readonly tenancy = new Tenants();
  memcap: StreamHolder | null = null;
  private entries: (id: string) => AssetEntry | undefined;

  constructor(assets: ConstructorParameters<typeof Content>[0], o: MemoryOptions & ContentOptions & { quality?: Quality; cache?: number }) {
    this.quality = o.quality ?? 'high';
    this.entries = (id) => assets.get(id);
    this.downloads = new Downloads({
      read: async (path) => { const r = await assets.fetch(path); if (!r.ok) throw new FetchError(path, r.status); return r.blob(); },
    }, { cache: o.cache, slots: 6 });
    this.memory = new Memory(o, this.downloads);
    this.planner = new Planner(this.memory);
    this.content = new Content(assets, o);
  }

  claim<T = GLTF>(spec: ClaimSpec<T>): Chain | null {
    const { load, reach, startup, onLoad, onUnload, ...rest } = spec;
    const resource = 'model' in load ? (this.content.model(load.model, load.lod ?? 0, { group: load.group }) as Resource<T> | null) : load;
    if (!resource) return null;
    let now: T | null = null;
    const levels: Level<T>[] = [{ reach, resource, startup }];
    if (!startup) levels.push({ reach: reach + 1, resource: null });
    return this.planner.add<T>({
      ...rest, required: rest.required ?? !!startup, levels,
      show: (shown) => {
        const v = shown.get(0) ?? null;
        if (v === now) return;
        if (now !== null) onUnload?.(now);
        now = v;
        if (v !== null) onLoad(v);
      },
    });
  }

  add<T>(spec: ChainSpec<T>): Chain { return this.planner.add(spec); }
  instances<B>(spec: InstanceSpec<B>): Chain { return instances(this, spec); }
  tenant(group: string, o: TenantOptions): Tenant { return join(this, this.tenancy, group, o); }
  acquire<T>(r: Resource<T>, o?: LeaseOptions): Lease<T> { return this.memory.acquire(r, o); }
  async model(id: string, lod = 0, o?: LeaseOptions): Promise<Lease<GLTF> | null> {
    const r = this.content.model(id, lod);
    if (!r) return null;
    const l = this.acquire(r, o);
    return (await l.ready) ? l : null;
  }
  read(path: string, o?: ReadOptions) { return this.downloads.read(path, o); }
  priorityAt(at: Where, lane?: Lane, weight?: number): () => Priority { return () => this.planner.priorityAt(at, lane, weight); }
  async settle(x: number, z: number, ms?: number, mode?: 'full' | 'coarse') {
    const outer = settleWork();
    if (mode !== 'coarse') this.planner.open();
    const own = outer ? null : (this.own ??= new Gauge()), work = outer ?? own!.work;
    this.owns += own ? 1 : 0;
    const unwatch = own ? watchDownloads() : () => {};
    const plan = this.planner.settle(x, z, ms, mode);
    this.memory.measure(work);
    try {
      await plan;
    } finally {
      this.memory.unmeasure(work);
      unwatch();
      if (own && !--this.owns) { own.finish(); this.own = null; }
    }
  }
  private own: Gauge | null = null;
  private owns = 0;
  around: { readonly settleProgress?: number; readonly settling?: boolean } | null = null;
  get settleProgress() {
    const a = this.around;
    if (a?.settling) return a.settleProgress!;
    return this.own ? this.own.read() : 1;
  }

  placesOf(e: AssetEntry): Bounds[] | null {
    const x = (e.extra ?? {}) as Record<string, any>, out: Bounds[] = [];
    const box = (o: number[] | undefined, r: number) => { if (o?.length === 3) out.push({ minX: o[0] - r, minZ: o[2] - r, maxX: o[0] + r, maxZ: o[2] + r }); };
    if (Array.isArray(x.area) && x.area.length === 4) out.push(...sitesOf(x.area as [number, number, number, number]));
    const size = e.scale?.size_m, r = size ? Math.hypot(size[0], size[2]) / 2 : 10;
    box(x.hero?.origin, x.hero?.radius ?? r);
    box(x.interior?.origin, r);
    if (Array.isArray(x.placements)) for (const p of x.placements) if (Array.isArray(p?.at)) out.push({ minX: p.at[0], minZ: p.at[1], maxX: p.at[0], maxZ: p.at[1] });
    if (!out.length) for (const id of [x.buildings, x.interior?.buildingId].flat()) { const b = typeof id === 'string' ? this.building(id) : undefined; if (b) out.push(b); }
    return out.length ? out : null;
  }

  addAsset(e: AssetEntry, show: (shown: ReadonlyMap<number, GLTF>, best: number) => void, o: Partial<Omit<ChainSpec<GLTF>, 'levels' | 'show'>> & { group?: string } = {}): Chain | null {
    const at = o.at ?? this.placesOf(e), { group, ...rest } = o;
    const levels = this.levels(e.id, group);
    return at && levels.length ? this.add<GLTF>({ ...rest, at, levels, show }) : null;
  }

  levels(id: string, group?: string): Level<GLTF>[] {
    const e = this.entries(id);
    if (!e) return [];
    let lods = [...(e.lods ?? [])].filter((l) => l.path).sort((a, b) => a.level - b.level);
    if (!lods.length) lods = [{ level: 0, path: e.path }];
    const cap = this.quality === 'low' ? 6000 : this.quality === 'medium' ? 60000 : Infinity;
    while (lods.length > 1 && (lods[0].triangles ?? 0) > cap) lods.shift();
    const k = REACH[this.quality];
    let prev = 0;
    return lods.map((l, i) => {
      prev = Math.max(prev + 1, (l.max_distance_m ?? DEFAULT_REACH[i === lods.length - 1 ? 2 : Math.min(i, 1)]) * k);
      return { reach: prev, resource: this.content.model(id, l.level, { group }) };
    });
  }

  place(id: string, o: PlaceOptions): (Chain & { object: THREE.Group }) | null {
    const e = this.entries(id), levels = this.levels(id, o.group);
    if (!e || !levels.length) return null;
    const { x, y, z, yaw, parent, group: _g, prepare, ...rest } = o;
    const root = new THREE.Group();
    root.name = `stream:${id}`; root.position.set(x, y, z); root.rotation.y = yaw ?? 0;
    parent.add(root);
    const size = e.scale?.size_m;
    const c = this.add<GLTF>({
      ...rest, levels, at: { x, z }, radius: rest.radius ?? (size ? Math.hypot(size[0], size[2]) / 2 : 0),
      show: (shown, best) => {
        root.clear();
        const g = shown.get(best);
        if (!g) return;
        const now = clone(g.scene);
        prepare?.(now, best);
        root.add(now);
      },
    });
    const remove = c.remove;
    return Object.assign(c, { object: root, remove: () => { remove(); root.removeFromParent(); } });
  }

  stats() { return { ...this.memory.report(), plan: { ...this.planner.stats }, downloads: { ...this.downloads.stats } }; }
}

const streams = new WeakMap<object, Stream>();

export const streamFor = (ctx: Pick<Ctx, 'assets'>): Stream | null => streams.get(ctx.assets) ?? null;

export function attachStream(ctx: Ctx): Stream | null {
  const { params, quality, capture } = ctx.config;
  if (params.get('stream') === 'off') return null;
  const b = { ...BUDGET[quality] }, mb = Number(params.get('streambudget'));
  if (mb > 0) { b.geometry *= (mb * MB) / b.texture; b.texture = mb * MB; }
  const edge = { low: 512, medium: 512, high: 1024, ultra: 2048 }[quality];
  const s = new Stream(ctx.assets, {
    budget: b, quality, cache: (quality === 'low' ? 8 : 32) * MB, slots: 6,
    upload: (t) => ctx.renderer.initTexture(t), anisotropy: quality === 'low' ? 2 : quality === 'medium' ? 4 : 8,
    edge: (e) => (/^(heroes|interiors|homes)$/.test(e.category) ? Math.min(4096, edge * 2) : /^(props|furniture)$/.test(e.category) ? edge / 2 : edge),
  });
  watchImages(ctx.renderer);
  s.building = (id) => { const q = ctx.geo.buildings.get(id); return q && boundsOf(q.polygon[0]); };
  s.memory.immediate = capture;
  s.memory.idleSeconds = 120;
  s.memory.spare = 0.15;
  if (!capture) { s.planner.coarse = new CoarseProps(s.memory); s.planner.first = new PresenceFirst(s.memory); }
  for (const [g, k] of Object.entries(SHARE)) s.memory.limit(g, { texture: b.texture * k, geometry: b.geometry * k });
  streams.set(ctx.assets, s);
  if (!capture) s.memcap = holdCore(ctx, s);
  let begun = false;
  if (!capture) { s.planner.defer(); ctx.events.on('game:ready', () => { setTimeout(() => (begun = true), 300); }); }
  const chunks = ctx.chunks, update = chunks.update.bind(chunks), dir = new THREE.Vector3();
  let last = ctx.time, synced = -1;
  chunks.update = (x, z) => {
    update(x, z);
    try { follow(x, z); } catch (err) { contain('stream', err); }
  };
  const follow = (x: number, z: number) => {
    ctx.camera.getWorldDirection(dir);
    const n = Math.hypot(dir.x, dir.z) || 1, dt = ctx.time - last;
    last = ctx.time;
    if (begun) { begun = false; s.planner.open(); }
    if (Math.abs(ctx.time - synced) > 0.5) { synced = ctx.time; s.tenancy.sync(); }
    s.memory.update();
    s.planner.update({ x, z, dx: dir.x / n, dz: dir.z / n }, dt);
  };
  s.around = chunks;
  chunks.alongside.push(outdoorScenery((x, z) => (capture ? s.settle(x, z, 60000) : s.settle(x, z, 6000, 'coarse'))));
  return s;
}
