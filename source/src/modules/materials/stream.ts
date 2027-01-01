import * as THREE from 'three/webgpu';
import { compressOnGpu } from '../../core/slim/compress.ts';
import { Stalled, Watch, retryDelay } from '../../core/texture-retry.ts';
import * as TSL from 'three/tsl';
import type { Ctx } from '../../core/types.ts';
import { type MaterialKey, type MaterialsService } from './api.ts';
import { streamPaths } from './authored.ts';
import { reachTo } from './blur/surfaces-reach.ts';
import { Catalog, type Catalogued, type Resident } from './catalog.ts';
import { decodeSet, type DecodeJob } from './decode.ts';
import { finish, type Job } from './finish.ts';
import type { Baked, RGB } from './gen.ts';
import { isUnfilled } from './hillclimb/ldmods-unfilled.ts';
import type { Layout } from './layout.ts';
import { uploadOnce } from './once.ts';
import { displace, parallax, vertexOffset, type Relief } from './relief.ts';
import { buildGraph, recolor, type Graph, type Shared, type TexSet } from './shader.ts';
import { drawSoon, holdOpen, isShelved, unpackedAhead } from './shelved.ts';
import { STREAM, allocate, gpuBytes, pot, wanted } from './stream-plan.ts';
import { SURFACES, extraSurface, sheltered, type Surface } from './surface.ts';
import type { SampleOpts, SurfaceInfo, SurfaceMaps, SurfaceMaterialOpts, SurfaceOpts, SurfacePixels, SurfacePixelsOpts, SurfaceSet } from './surface-api.ts';
import { tuneFor } from './tune.ts';

type N = any;
type Mat = THREE.MeshStandardNodeMaterial;
type Maps = SurfaceMaps<THREE.Texture>;
type Nodes = SurfaceMaps<N>;
const { texture, vec2, vec3, uv } = TSL as N;

export interface Startup { id: string; key: MaterialKey; surface: Surface; natural: THREE.Color; set: TexSet }

export interface StreamHost {
  shared: Shared;
  startup: Startup[];
  lookup(k: string): Startup | undefined;
  touch?(s: Startup): Promise<void> | undefined;
  make(id: string, set: TexSet, g: Graph, s: Surface, natural: THREE.Color, o: SurfaceMaterialOpts): Mat;
}


function decoders(count: number) {
  type Call = { job: DecodeJob | Job; ok: (b: Baked) => void; fail: (e: Error) => void };
  const queue: Call[] = [], crew: { w: Worker; busy?: Call }[] = [];
  let broken = typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined';
  const here = ({ job, ok, fail }: Call) => { ('blobs' in job ? decodeSet(job) : Promise.resolve().then(() => finish(job).baked)).then(ok, fail); };
  const spawn = () => {
    const m: (typeof crew)[number] = { w: new Worker(new URL('./decode-worker.ts', import.meta.url), { type: 'module' }) };
    m.w.onmessage = ({ data }) => { const c = m.busy; m.busy = undefined; if (data.b) c?.ok(data.b); else c?.fail(new Error(data.err)); pump(); };
    m.w.onerror = (e) => { e.preventDefault(); broken = true; for (const x of crew.splice(0)) { x.w.terminate(); if (x.busy) here(x.busy); } pump(); };
    crew.push(m);
    return m;
  };
  const pump = () => {
    while (queue.length) {
      if (broken) { here(queue.shift()!); continue; }
      let m = crew.find((x) => !x.busy);
      if (!m && crew.length < count) try { m = spawn(); } catch { broken = true; continue; }
      if (!m) return;
      m.busy = queue.shift()!;
      m.w.postMessage({ id: 0, job: m.busy.job });
    }
  };
  const run = (job: DecodeJob | Job) => new Promise<Baked>((ok, fail) => { queue.push({ job, ok, fail }); pump(); });
  run.reset = () => { for (const x of crew.splice(0)) { x.w.terminate(); x.busy?.fail(new Stalled('surface decoder')); } pump(); };
  return run;
}


function layoutOf({ structure, units: u }: SurfaceInfo): Layout | undefined {
  if (!u) return undefined;
  const [x, y] = u.phase;
  if (structure === 'grid') return u.cols > 0 ? { cols: { count: u.cols, phase: x }, rows: { count: u.rows, phase: y }, turn: false } : undefined;
  if (structure !== 'courses') return undefined;
  const step = Math.ceil(u.rows / 8);
  return { joints: Array.from({ length: Math.floor(u.rows / step) }, (_, i) => (y + (i * step) / u.rows) % 1).sort((a, b) => a - b) };
}

const sizeOf = (d: Uint8Array) => Math.sqrt(d.length / 4);

function resample(d: Uint8Array, n: number): Uint8Array {
  const s = sizeOf(d);
  if (s === n) return d;
  const out = new Uint8Array(n * n * 4), k = Math.max(1, Math.floor(s / n));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (let c = 0; c < 4; c++) {
    let v = 0; const o = (Math.floor((y * s) / n) * s + Math.floor((x * s) / n)) * 4 + c;
    for (let j = 0; j < k; j++) for (let i = 0; i < k; i++) v += d[o + (j * s + i) * 4];
    out[(y * n + x) * 4 + c] = v / (k * k);
  }
  return out;
}
const alpha = (d: Uint8Array) => { const h = new Uint8Array(d.length / 4); for (let i = 0; i < h.length; i++) h[i] = d[i * 4 + 3]; return h; };
const dataOf = (t: THREE.Texture) => (t.image as { data: Uint8Array }).data;
const edgeOf = (t: THREE.Texture) => (t.image as { width: number }).width;
const heightOf = (d: Uint8Array) => alpha(resample(d, Math.min(256, sizeOf(d))));

function dataTex(data: Uint8Array, n: number, srgb: boolean, aniso: number, tile: readonly [number, number], name: string) {
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = aniso;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.repeat.set(1 / tile[0], 1 / tile[1]); t.name = name; t.needsUpdate = true;
  return t;
}
const NAMES = ['map', 'normalMap', 'ormMap'] as const;
const mapsOf = (f: (k: (typeof NAMES)[number], i: number) => N): Maps => ({ map: f('map', 0), normalMap: f('normalMap', 1), ormMap: f('ormMap', 2) });


function watched(t: THREE.Texture, see: (f: N) => void): N {
  const root = texture(t);
  root.mergeable = false;
  root.onObjectUpdate(see);
  const hooked = new WeakSet<object>();
  const hook = (n: N): N => {
    const setup = n.setup, clone = n.clone;
    n.setup = function (b: N) { if (!hooked.has(b)) { hooked.add(b); this.onObjectUpdate(see); } return setup.call(this, b); };
    n.clone = function () { return hook(clone.call(this)); };
    return n;
  };
  const clone = root.clone;
  root.clone = function () { return hook(clone.call(this)); };
  return root;
}


interface Hold { want: number; cap: number; distance: number | null; priority: number; changed: Set<(s: SurfaceSet) => void>; set?: SurfaceSet }
interface Store {
  c: Catalogued;
  raw: boolean;
  home?: Startup;
  auto: boolean;
  nodes: Nodes;
  maps: Maps;
  rest: Maps;
  floor: number;
  max: number;
  now: number;
  target: number;
  loading: number;
  failed: boolean;
  misses: number;
  again: number;
  primed?: boolean;
  opened?: boolean;
  probed?: Promise<void>;
  seen: number;
  drawn: Map<THREE.Mesh, THREE.Material>;
  idle: number;
  dist: number;
  holds: Set<Hold>;
  height?: Uint8Array;
  look: { set: TexSet; surface: Surface; natural: THREE.Color };
  graphs: Map<string, Graph>;
  mats: Map<string, Mat>;
  own: WeakRef<Mat>[];
}

const LINGER = 4, EVERY = 0.25;
const NEAR = 12;

export type SurfaceService = Pick<MaterialsService, 'surfaces' | 'matchSurface' | 'surface' | 'surfacePixels' | 'settle' | 'streamStats'>;

export function createStream(ctx: Ctx, host: StreamHost, aniso: number) {
  const q = STREAM[ctx.config.quality] ?? STREAM.high;
  const budget = Math.max(1, Number(ctx.config.params.get('streamvram')) || q.mib) * 1048576;
  const decode = decoders(q.loads);
  const homes = new Map(host.startup.map((s) => [s.id, s]));
  const describe = (s: Startup): Resident => ({ name: s.id, key: s.key, mean: s.set.mean, roughness: s.set.meanRough, metalness: s.set.meanMetal, tile: s.set.size, size: edgeOf(s.set.map) });
  const catalog = new Catalog(ctx.assets.entries.values(), new Map(host.startup.map((s) => [s.id, describe(s)])), (k) => { const s = host.lookup(k); return s && describe(s); });
  const stores = new Map<string, Store>(), flights = new Set<Promise<void>>();
  const centre = new THREE.Vector3();
  let used = 0, clock = 0, calls = 0, queued = false;
  const watch = new Watch();
  const guarded = (c: Catalogued, raw: boolean, n: number) => watch.guard(pixels(c, raw, n), `surface ${c.info.id}`).catch((err) => { if (err instanceof Stalled) { console.warn(err.message); decode.reset(); } throw err; });

  const mode = (c: Catalogued, raw: boolean): Job['mode'] => (raw ? 'raw' : c.info.scanned ? 'scan' : undefined);
  const same = (c: Catalogued) => !c.asset || (!tuneFor(c.tune, c.info.key) && c.asset.extra?.alpha_mode !== 'blend');

  async function pixels(c: Catalogued, raw: boolean, res: number, exact = false): Promise<Baked> {
    const e = c.asset, m = mode(c, raw), paths = e && streamPaths(e, res, exact);
    if (e && paths) {
      try {
        const blobs = Object.fromEntries(await Promise.all(Object.entries(paths).filter(([, p]) => p).map(async ([k, p]) => {
          const r = await ctx.assets.fetch(p!);
          if (!r.ok) throw new Error(`${r.status} ${p}`);
          return [k, await r.blob()];
        }))) as DecodeJob['blobs'];
        return await decode({ blobs, res: exact ? res : Math.min(res, pot(c.info.maxResolution)), exact, name: c.tune, key: c.info.key, mode: m, rough: c.info.roughness, metal: c.info.metalness, blueHeight: e.extra?.orm_blue === 'height' || e.extra?.curbs_height_in_blue === true, directX: /directx|dx/i.test(String(e.extra?.normal_convention ?? '')), glazing: !raw && e.extra?.alpha_mode === 'blend' && SURFACES[c.info.key].kind === 'glass' });
      } catch (err) { console.warn(`surface ${c.info.id}`, err); throw err; }
    }
    if (e) throw new Error(`surface ${e.id} has no maps`);
    const b = await decode({ name: c.info.key, key: c.info.key, size: Math.min(res, 512), mode: m });
    return exact ? { ...b, size: res, albedo: resample(b.albedo, res), normal: resample(b.normal, res), orm: resample(b.orm, res) } : b;
  }

  function standIn(c: Catalogued): Maps {
    const i = c.info, h = i.color.getHex(), one = (d: number[], srgb: boolean) => dataTex(new Uint8Array(d), 1, srgb, aniso, i.tileSize, `${i.id}.flat`);
    return { map: one([h >> 16, (h >> 8) & 255, h & 255, 255], true), normalMap: one([128, 128, 255, 255], false), ormMap: one([255, i.roughness * 255, i.metalness * 255, i.meanHeight * 255], false) };
  }

  function store(c: Catalogued, raw: boolean): Store {
    const shared = same(c), id = `${c.info.id}|${shared ? 0 : raw ? 1 : 0}`;
    let s = stores.get(id);
    if (s) return s;
    const fixed = !c.asset || !streamPaths(c.asset, 256), home = fixed || !raw || shared ? homes.get(c.asset?.id ?? c.info.key) : undefined;
    const { color, tileSize } = c.info, floor = home ? edgeOf(home.set.map) : 0;
    const rest = home ? { map: home.set.map, normalMap: home.set.normalMap, ormMap: home.set.ormMap } : standIn(c);
    let surface = home?.surface ?? (c.slot && c.slot.tier > 0 ? extraSurface(c.tune, c.info.key, c.info.indoor) : SURFACES[c.info.key]);
    if (!home) surface = { ...surface, shuffle: c.info.structure === 'loose' && !c.info.indoor, layout: undefined };
    const look = home ? { set: home.set, surface, natural: home.natural } : {
      set: { ...rest, size: [tileSize[0], tileSize[1]] as [number, number], mean: [color.r, color.g, color.b] as RGB, meanRough: c.info.roughness, meanMetal: c.info.metalness, layout: layoutOf(c.info) },
      surface, natural: c.info.tintable && surface.base !== undefined ? new THREE.Color(surface.base) : color.clone(),
    };
    const made: Store = {
      c, raw: raw && !shared, home, auto: false, nodes: {} as Nodes, maps: { ...rest }, rest, floor, max: fixed ? floor : Math.max(floor, Math.min(q.max, pot(c.info.maxResolution))),
      now: floor, target: floor, loading: 0, failed: false, misses: 0, again: 0, seen: Infinity, drawn: new Map(), idle: Infinity, dist: Infinity, holds: new Set(), look, graphs: new Map(), mats: new Map(), own: [],
    };
    const see = ({ object, camera, material }: N) => {
      if (!object?.geometry || (camera && !camera.isPerspectiveCamera)) return;
      if (!made.drawn.size && made.idle > LINGER) soon();
      made.drawn.set(object, material ?? object.material);
    };
    made.nodes = mapsOf((k) => watched(rest[k], see));
    look.set.live = made.nodes;
    if (home && !isShelved(home.set.ormMap.image as object) && !isUnfilled(home.set.ormMap.image as object)) made.height = heightOf(dataOf(home.set.ormMap));
    stores.set(id, (s = made));
    return s;
  }

  function refresh(s: Store) {
    for (const m of s.mats.values()) attach(m, s.maps, s);
    s.own = s.own.filter((w) => { const m = w.deref(); if (m) attach(m, s.maps, s); return !!m; });
  }
  const kept = (n: number, s: Store) => (n > s.floor ? gpuBytes(n) : 0);

  function bind(s: Store, maps: Maps, n: number) {
    if (s.now > s.floor) for (const k of NAMES) s.maps[k].dispose();
    used += kept(n, s) - kept(s.now, s);
    s.now = n;
    for (const k of NAMES) { s.maps[k] = maps[k]; s.nodes[k].value = maps[k]; }
    if (!s.home) refresh(s);
    for (const h of s.holds) for (const f of h.changed) f(h.set!);
  }
  function attach(m: Mat, maps: Maps, s: Store) {
    m.map = maps.map; m.normalMap = maps.normalMap; m.roughnessMap = m.aoMap = maps.ormMap;
    if (s.look.set.meanMetal > 0.01) m.metalnessMap = maps.ormMap;
  }

  function fetchLevel(s: Store, n: number) {
    s.loading = n; used += gpuBytes(n);
    const miss = () => {
      s.failed = true; s.again = Date.now() + retryDelay(s.misses++);
      if (!s.now) fallback(s);
    };
    const p = guarded(s.c, s.raw, n).then((b) => {
      s.loading = 0; used -= gpuBytes(n); s.misses = 0;
      if (s.target <= s.floor) return;
      const px = [b.albedo, b.normal, b.orm], maps = mapsOf((k, i) => dataTex(px[i], sizeOf(px[i]), i === 0, aniso, s.c.info.tileSize, `${s.c.info.id}.${k}`));
      if (!s.height || s.height.length * 4 <= b.orm.length) s.height = alpha(resample(b.orm, Math.min(256, sizeOf(b.orm))));

      const bare = s.home && !s.opened;
      try { for (const k of NAMES) { compressOnGpu(maps[k].source); if (bare) uploadOnce(maps[k]); ctx.renderer.initTexture(maps[k]); } }
      catch (err) { console.warn(`surface ${s.c.info.id}`, err); for (const k of NAMES) maps[k].dispose(); miss(); return; }
      bind(s, maps, b.size);
    }, () => { s.loading = 0; used -= gpuBytes(n); miss(); }).finally(() => { flights.delete(p); plan(); });
    flights.add(p);
  }

  function fallback(s: Store) {
    const h = host.lookup(s.c.info.key);
    if (!h) return;
    for (const k of NAMES) { s.maps[k] = h.set[k]; s.nodes[k].value = h.set[k]; }
    refresh(s);
  }

  function track(s: Store, dt: number) {
    if (s.drawn.size) {
      const far = (1600 * q.reach * Math.max(...s.c.info.tileSize)) / (0.7 * Math.max(q.min, s.floor * 2));
      ctx.camera.getWorldPosition(centre);
      for (const [o, m] of s.drawn) s.seen = Math.min(s.seen, reachTo(o, centre, far, m));
      s.drawn.clear();
    }
    if (s.seen < Infinity) { s.dist = s.seen; s.idle = 0; s.seen = Infinity; } else if ((s.idle += dt) > LINGER) s.dist = Infinity;
  }

  function plan(dt = 0) {
    const now = Date.now();
    const list: Store[] = [];
    for (const s of stores.values()) {
      if (s.max <= s.floor) continue;
      if (s.failed && now >= s.again) s.failed = false;
      if (s.failed) { track(s, dt); continue; }
      list.push(s);
    }
    const bids = list.map((s) => {
      const tile = Math.max(...s.c.info.tileSize);
      track(s, dt);
      let hold = 0, cap = s.auto ? s.max : 0, priority = 0, follow = s.auto || !s.holds.size, near = Infinity;
      for (const h of s.holds) {
        if (h.distance === null) follow = true; else near = Math.min(near, h.distance);
        hold = Math.max(hold, h.want); cap = Math.max(cap, h.cap); priority = Math.max(priority, h.priority);
      }
      if (follow) near = Math.min(near, s.dist);
      cap = Math.min(s.max, cap || s.max);
      const min = Math.min(q.min, cap);
      let want = near < Infinity ? Math.max(min, wanted(near, tile, q.reach)) : 0;
      if (want && want < s.now && wanted(near * 0.7, tile, q.reach) >= s.now) want = s.now;
      if (!want && !s.floor && s.holds.size) want = min;
      return { floor: s.floor, min, max: cap, want: Math.min(Math.max(want, hold), cap), now: s.now, priority: priority || 1 };
    });
    const out = allocate(bids, budget);
    list.forEach((s, i) => { s.target = out[i]; if (out[i] < s.now && out[i] === s.floor) bind(s, s.rest, s.floor); });
    const order = list.filter((s) => !s.loading && s.target !== s.now && s.target > s.floor).sort((a, b) => (a.target < a.now ? -2 : 0) - (b.target < b.now ? -2 : 0) || (a.now ? 1 : 0) - (b.now ? 1 : 0) || a.dist - b.dist);
    for (const s of order) {
      if (flights.size >= q.loads) break;
      const need = gpuBytes(s.target);
      if (used + need > budget) for (const o of list) if (o.target < o.now && used + need > budget) bind(o, o.rest, o.floor);
      if (used + need > budget && s.target > s.now && s.now > s.floor && used + need - kept(s.now, s) <= budget) bind(s, s.rest, s.floor);
      if (used + need <= budget) fetchLevel(s, s.target);
    }
  }

  const soon = () => { if (!queued) { queued = true; queueMicrotask(() => { queued = false; plan(); }); } };
  async function settle() {
    plan();
    for (let i = 0; flights.size && i < 200; i++) await Promise.all([...flights]);
  }

  const relief = (s: Store): Relief => ({ orm: s.nodes.ormMap, tile: s.c.info.tileSize, depth: s.c.info.depth, mean: s.c.info.meanHeight });

  function material(s: Store, raw: boolean, o: SurfaceMaterialOpts = {}, own = false): Mat {
    if (s.home) for (const k of NAMES) drawSoon(s.rest[k]);
    const kind = q.parallax && s.c.info.depth > 0 ? o.relief ?? 'none' : 'none';
    const base = s.look.surface, indoors = o.weather === false && !base.dry;
    const col = (raw && !s.c.info.tintable) || o.color === undefined || o.color === null ? null : new THREE.Color(o.color).getHexString();
    const tinted = raw && col !== null;
    const gk = `${raw}|${tinted}|${kind}|${indoors}|${o.spacing ?? ''}`, mk = `${gk}|${col}|${!!o.vertexColors}|${o.weather}|${o.opacity}`;
    if (!own && !o.uv && s.mats.has(mk)) return s.mats.get(mk)!;
    const set: TexSet = { ...s.look.set, live: s.nodes };
    let g = o.uv ? undefined : s.graphs.get(gk);
    if (!g) {
      let surf = indoors ? sheltered(base) : base, lay = set;
      if (kind !== 'none') { surf = { ...surf, shuffle: false }; lay = { ...set, layout: undefined }; }
      g = buildGraph(lay, surf, host.shared, { raw, tinted, uv: o.uv, shifted: kind === 'parallax' ? parallax(relief(s), o.uv, { steps: q.parallax }) : undefined });
      if (!o.uv) s.graphs.set(gk, g);
    }
    let m: Mat;
    if (raw) {
      m = new THREE.MeshStandardNodeMaterial();
      m.name = s.c.info.id; m.roughness = set.meanRough; m.metalness = set.meanMetal;
      if (tinted) { m.color.set(`#${col}`); const peak = Math.max(m.color.r, m.color.g, m.color.b); if (peak > 0.9 && !o.vertexColors) m.color.multiplyScalar(0.9 / peak); }
      m.colorNode = g.color; m.roughnessNode = g.rough; m.metalnessNode = g.metal; m.normalNode = g.normal; m.aoNode = g.ao;
      m.vertexColors = !!o.vertexColors;
      if (!(o.weather ?? !base.dry)) m.userData.weather = false;
      if (o.opacity !== undefined && o.opacity < 1) { m.transparent = true; m.opacity = Math.max(0, o.opacity); m.depthWrite = false; }
    } else m = host.make(s.c.info.id, set, g, base, s.look.natural, o);
    attach(m, s.home ? s.rest : s.maps, s);
    if (kind === 'displace') m.positionNode = displace(relief(s), { uv: o.uv, spacing: o.spacing });
    if (own || o.uv) { if (!s.home) s.own.push(new WeakRef(m)); } else s.mats.set(mk, m);
    return m;
  }

  function sample(s: Store, at: N = uv(), o: SampleOpts = {}) {
    const { tileSize: [w, h], depth, meanHeight } = s.c.info, k = vec2(1 / w, 1 / h), st = vec2(at).mul(k).toVar();
    const gx = o.grad && vec2(o.grad[0]).mul(k), gy = o.grad && vec2(o.grad[1]).mul(k);
    const read = (n: N) => { const t = n.sample(st); return (o.level !== undefined ? t.level(o.level) : gx ? t.grad(gx, gy) : t).toVar(); };
    const orm = read(s.nodes.ormMap);
    let offset = orm.a.sub(meanHeight).mul(depth);
    if (o.scale !== undefined) offset = offset.mul(o.scale);
    return { albedo: read(s.nodes.map).rgb, normal: read(s.nodes.normalMap).xyz.mul(2).sub(1), ao: orm.r, roughness: orm.g, metalness: orm.b, height: orm.a, offset };
  }

  function open(key: string, o: SurfaceOpts = {}): SurfaceSet {
    const raw = o.raw ?? true, s = store(catalog.pick(key, o), raw), { depth, meanHeight, tileSize } = s.c.info;
    const hold: Hold = { want: o.minResolution ? pot(o.minResolution) : 0, cap: o.maxResolution ? pot(o.maxResolution) : s.max, distance: null, priority: o.priority ?? 1, changed: new Set() };
    const expose = () => {
      if (s.opened) return;
      s.opened = true;
      if (!s.maps.map.source.dataReady) { bind(s, s.rest, s.floor); soon(); }
    };
    s.holds.add(hold); soon();
    if (s.home && s.c.asset && s.c.asset.extra?.scanned !== true && !s.probed && streamPaths(s.c.asset, 256)?.height) {
      s.probed = guarded(s.c, s.raw, 256).then((b) => { s.height = alpha(b.orm); }, () => {});
      flights.add(s.probed); void s.probed.then(() => { flights.delete(s.probed!); plan(); });
    }
    if (s.home) for (const k of NAMES) drawSoon(s.rest[k]);
    let readable: ReturnType<typeof holdOpen>;
    const set: SurfaceSet = hold.set = {
      info: s.c.info, raw,
      get nodes() { expose(); return s.nodes; },
      get textures() { expose(); return s.maps; },
      get resolution() { return s.now; },
      sample: (at, so) => sample(s, at, so),
      heightAt(u, v) {
        const H = s.height ?? (s.home && (s.height = heightOf(dataOf(s.rest.ormMap)))); if (!H) return 0;
        const n = Math.sqrt(H.length), x = (u / tileSize[0]) * n - 0.5, y = (v / tileSize[1]) * n - 0.5, i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
        const w = (a: number) => ((a % n) + n) % n, a0 = w(i), a1 = w(i + 1), b0 = w(j) * n, b1 = w(j + 1) * n;
        const t = (H[b0 + a0] * (1 - fx) + H[b0 + a1] * fx) * (1 - fy) + (H[b1 + a0] * (1 - fx) + H[b1 + a1] * fx) * fy;
        return (t / 255 - meanHeight) * depth;
      },
      offset: (d) => vertexOffset(relief(s), d),
      displacement: (d) => displace(relief(s), d),
      parallax: (at, p) => parallax(relief(s), at, { steps: q.parallax || 8, ...p }),
      recolor(alb, c) {
        if ((c as N)?.isNode) return recolor(alb, s.look.set.mean, vec3(c));
        const k = new THREE.Color(c as THREE.ColorRepresentation);
        return recolor(alb, s.look.set.mean, vec3(k.r, k.g, k.b));
      },
      material: (mo) => material(s, raw, mo),
      setDistance(d) { hold.distance = d === null || Number.isNaN(d) ? null : Math.max(0, d); },
      async load(res) {
        expose();
        hold.want = Math.max(hold.want, pot(res ?? s.max));
        if (s.home && s.holds.has(hold)) readable ??= holdOpen(s.rest.map);
        const unpacked = readable && unpackedAhead(readable.done);
        await settle(); await unpacked;
        return set;
      },
      onChange(f) { expose(); hold.changed.add(f); return () => { hold.changed.delete(f); }; },
      release() { readable?.free(); if (s.holds.delete(hold)) { hold.changed.clear(); plan(); } },
    };
    return set;
  }

  async function surfacePixels(key: string, o: SurfacePixelsOpts = {}): Promise<SurfacePixels> {
    const c = catalog.pick(key, o), raw = o.raw ?? true, res = Math.max(16, Math.min(4096, pot(o.resolution ?? 512)));
    const b = await pixels(c, raw, res, o.exact).catch((err) => { if (o.strict && !/has no maps$|^404 |^410 /.test(String(err?.message))) throw err; return pixels({ ...c, asset: undefined }, raw, res, o.exact); });
    return { info: c.info, size: b.size, ormSize: sizeOf(b.orm), albedo: b.albedo, normal: b.normal, orm: b.orm, height: alpha(b.orm), color: new THREE.Color().setRGB(...b.mean), roughness: b.meanRough, metalness: b.meanMetal };
  }

  const service: SurfaceService = {
    surfaces: (w) => catalog.list(w),
    matchSurface: (k, query) => catalog.pick(k, query).info,
    surface: open,
    surfacePixels,
    settle,
    streamStats: () => ({
      budget, used, minResolution: q.min, maxResolution: q.max, pending: flights.size,
      resident: [...stores.values()].filter((s) => s.now > s.floor).map((s) => ({ id: s.c.info.id, raw: s.raw, resolution: s.now, bytes: gpuBytes(s.now), distance: Math.round(s.dist * 10) / 10 })),
      near: [...stores.values()].flatMap((s) => {
        if (s.max <= s.floor) return [];
        let d = s.dist;
        for (const h of s.holds) if (h.distance !== null) d = Math.min(d, h.distance);
        if (!(d <= NEAR)) return [];
        const want = Math.min(s.max, Math.max(q.min, wanted(d, Math.max(...s.c.info.tileSize), q.reach)));
        return [{ id: s.c.info.id, resolution: s.now, want: s.failed ? want : s.target, distance: Math.round(d * 10) / 10, state: s.failed ? 'failed' as const : s.loading ? 'loading' as const : 'ready' as const }];
      }),
    }),
  };

  return {
    service,
    adopt(s: Startup) {
      if (!q.upgrade || s.surface.kind || !ctx.assets.entries.has(s.id)) return;
      const c = catalog.exact(s.id);
      if (c?.asset && streamPaths(c.asset, q.max) && Math.min(q.max, pot(c.info.maxResolution)) > edgeOf(s.set.map)) store(c, false).auto = true;
    },
    lookup(key: string, o: SurfaceMaterialOpts & SurfaceOpts, own: boolean): Mat | Startup {
      const c = catalog.pick(key, { variant: o.variant }), home = homes.get(c.asset?.id ?? c.info.key);
      if (home && !o.raw && !(o.relief && o.relief !== 'none' && q.parallax)) return home;
    if (home) void host.touch?.(home)?.then(() => { for (const s of stores.values()) if (s.home === home) { s.graphs.clear(); s.mats.clear(); } });
      const s = store(c, !!o.raw);
      if (s.home) s.auto ||= q.upgrade;
      else if (!s.primed) { s.primed = true; s.seen = Math.min(s.seen, 1e4); soon(); }
      return material(s, !!o.raw, o, own);
    },
    homeOf(key: string, variant: string) { const c = catalog.pick(key, { variant }); return homes.get(c.asset?.id ?? c.info.key); },
    lazy(key: string): SurfaceInfo | undefined { const c = catalog.exact(key); return c?.lazy ? c.info : undefined; },
    update(dt: number) {
      if (!stores.size) return;
      clock += dt;
      if (clock < EVERY) return;
      const now = ctx.renderer.info.render.calls;
      plan(now !== calls ? clock : 0);
      calls = now; clock = 0;
    },
  };
}
