

import * as THREE from 'three/webgpu';
import type { AssetEntry } from '../../core/assets.ts';
import type { Mip } from '../../core/bc7.ts';
import type { Cover, PictureJob } from '../../core/blocks-pixels.ts';
import { sharedEntry } from '../../core/shared-images.ts';
import { startupFor } from '../../core/startup.ts';
import type { Ctx } from '../../core/types.ts';
import type { LateImage } from '../../core/late-image.ts';
import { streamImages } from '../../core/image-stream.ts';
import { guessUses, type Guess } from './hero-guess.ts';
import { closeSoon } from './hillclimb/walkin-ahead-close.ts';
import { lend } from './hillclimb/walkin-first-lend.ts';
import { blocksOnGpu } from './slim/indoors-blocks.ts';
import { Undecoded, type Model, blocksOf, restsFor, settleUndecoded, standFor, stillUndecoded, undecoded } from './climb/cut-build-once.ts';

const SLOTS = ['map', 'emissiveMap', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'alphaMap', 'bumpMap', 'clearcoatMap', 'clearcoatNormalMap', 'clearcoatRoughnessMap',
  'sheenColorMap', 'sheenRoughnessMap', 'specularMap', 'specularColorMap', 'specularIntensityMap', 'iridescenceMap', 'iridescenceThicknessMap', 'anisotropyMap'];
const SURFACE = new Set(SLOTS);
const LIGHT = /light[_ -]?map|daylight|irradiance|baked[_ -]?light|rgbm|rgbe/i;
const PATIENCE = 4000;

type Mat = THREE.MeshStandardMaterial;
type Tex = THREE.Texture & { isCompressedTexture?: boolean; isDataTexture?: boolean };
type Slots = Record<string, Tex | null | undefined>;
type Src = THREE.TextureSource<unknown>;
type Entry = NonNullable<ReturnType<typeof sharedEntry>>;

type Any = any;

const slot = (m: THREE.Material, k: string) => { const t = (m as unknown as Slots)[k]; return t?.isTexture ? t : null; };
const matsOf = (o: THREE.Object3D, into: Set<Mat>) => {
  const m = (o as THREE.Mesh).material as Mat | Mat[] | undefined;
  if (Array.isArray(m)) for (const x of m) into.add(x); else if (m) into.add(m);
  return into;
};
const edge = (n: number) => Math.max(4, Math.round(n / 4) * 4);


const packed = new WeakMap<object, Mip[]>();
const kin = new WeakMap<object, Set<Tex>>();

function wear(t: Tex, levels: Mip[]) {
  t.isCompressedTexture = true;
  t.format = THREE.RGBA_BPTC_Format; t.type = THREE.UnsignedByteType;
  t.generateMipmaps = false;
  t.mipmaps = levels as unknown as THREE.CompressedTextureMipmap[];
  t.needsUpdate = true;
}

let hooked = false;
function hook() {
  if (hooked) return;
  hooked = true;
  const copy = THREE.Texture.prototype.copy;
  THREE.Texture.prototype.copy = function (this: Tex, from: Tex) {
    copy.call(this, from);
    const levels = packed.get(this.source.data as object);
    if (levels) wear(this, levels); else kin.get(this.source)?.add(this);
    return this;
  };
}

const standIn = (width: number, height: number) => ({ width, height, close() { this.width = this.height = 0; } });


let broken = false;
const idle: Worker[] = [], crew = new Set<Worker>(), open = new Set<() => void>();
let rest: ReturnType<typeof setTimeout> | undefined;
const cores = () => (typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 4;
const lanes = () => Math.max(1, Math.min(4, cores() >> 1));
const rushLanes = () => Math.max(lanes(), Math.min(8, cores() - 2));

function stop(failed = false) {
  clearTimeout(rest);
  if (failed) broken = true;
  for (const w of crew) w.terminate();
  crew.clear(); idle.length = 0;
  for (const f of [...open]) f();
}

function encode(job: PictureJob | (Omit<PictureJob, 'picture'> & { file: LateImage })): Promise<Mip[] | null> {
  return new Promise((done) => {
    const give = (m: Mip[] | null = null) => { if (open.delete(give)) done(m); };
    open.add(give);
    if (broken) { give(null); return; }
    clearTimeout(rest);
    try {
      let w = idle.pop();
      if (!w) { w = new Worker(new URL('./hero-blocks-worker.ts', import.meta.url), { type: 'module' }); crew.add(w); w.onerror = (e) => { e.preventDefault(); stop(true); }; }
      const W = w;
      W.onmessage = (e: MessageEvent<Mip[] | null>) => {
        idle.push(W);
        if (idle.length === crew.size) { rest = setTimeout(stop, 5000); (rest as { unref?(): void }).unref?.(); }
        give(e.data);
      };
      W.postMessage(job, 'file' in job ? [] : [job.picture as ImageBitmap, ...(job.bands ?? [])]);
    } catch { stop(true); }
  });
}

const COPY: ImageBitmapOptions = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
const BAND = 1 << 17, SLICE = 2, BREATH = 6;
let spent = 0, opened = -1e9, breath: Promise<void> | null = null;
const RUSH_SLICE = 8;
async function band(img: ImageBitmap, y: number, rows: number, rush: () => boolean) {
  for (;;) {
    if (breath) { await breath; continue; }
    const slice = rush() ? RUSH_SLICE : SLICE;
    if (performance.now() - opened >= slice + BREATH) { spent = 0; break; }
    if (spent < slice) break;
    breath = new Promise((ok) => setTimeout(() => { breath = null; opened = -1e9; ok(); }, BREATH));
  }
  const t0 = performance.now();
  if (!spent) opened = t0;
  try { return createImageBitmap(img, 0, y, img.width, rows, COPY); } finally { spent += performance.now() - t0; }
}
async function copyOf(img: ImageBitmap, paced: boolean, rush: () => boolean): Promise<ImageBitmap[]> {
  const { width: w, height: h } = img;
  const lent = edge(w) === w && edge(h) === h ? await lend(img) : null;
  if (lent) return [lent as unknown as ImageBitmap];
  if (!paced || edge(w) !== w || edge(h) !== h) return [await createImageBitmap(img, COPY)];
  const rows = Math.max(16, Math.floor(BAND / w)), got: ImageBitmap[] = [];
  try { for (let y = 0; y < h; y += rows) got.push(await band(img, y, Math.min(rows, h - y), rush)); }
  catch (e) { for (const b of got) b.close(); throw e; }
  return got;
}


interface Job { src: Src; img: ImageBitmap;   file?: LateImage; entry: Entry | undefined; cover: Cover; srgb: boolean; paced: boolean; gpu: Any; by: Set<Packing>; done: Promise<void>; end: () => void }
const jobs = new Map<object, Job>(), queue: Job[] = [];
const holders = new WeakMap<Entry, Set<object>>();
let active = 0;

const drawn = (gpu: Any, t: THREE.Texture) => { const T = gpu?._textures; return !!T?.has?.(t) && T.get(t).isDefaultTexture === false; };
const family = (j: Job) => new Set<Tex>([...(kin.get(j.src) ?? []), ...((j.entry?.textures ?? []) as Tex[])]);
const ours = (j: Job) => {
  const e = j.entry;
  if (j.file) { if (!stillUndecoded(j.src, e, j.file)) return false; }
  else if (j.src.data !== j.img || !j.img.width) return false;
  if (e && (!e.open || (e.idle && !j.file) || e.waking || e.users > (holders.get(e)?.size ?? 0))) return false;
  for (const t of family(j)) if (drawn(j.gpu, t)) return false;
  return true;
};

function end(j: Job) {
  if (jobs.get(j.src) === j) { jobs.delete(j.src); kin.delete(j.src); }
  j.end();
}

async function levelsOf(img: ImageBitmap, srgb: boolean, cover: Cover, paced: boolean, rush: () => boolean) {
  const [picture, ...bands] = await copyOf(img, paced, rush);
  const { width, height } = img;
  if (!width) { for (const b of [picture, ...bands]) b.close(); return null; }
  return encode({ picture, bands: bands.length ? bands : undefined, width: edge(width), height: edge(height), flip: false, srgb, grow: true, cover, premultiply: false });
}


interface Fore { file: LateImage; srgb: boolean; cover: Cover; by: Packing; levels?: Promise<Mip[] | null> }
const fore = new WeakMap<object, Fore>(), foreQueue: Fore[] = [];
let foreActive = 0;

function taken(j: Job) {
  const at = j.file ? j.src : j.img, f = fore.get(at);
  if (!f) return null;
  fore.delete(at);
  return f.levels && f.srgb === j.srgb && f.cover === j.cover ? f.levels : null;
}

function pumpFore() {
  while (foreQueue.length && !queue.length && active + foreActive < (foreQueue[0].by.rushed ? rushLanes() : lanes())) {
    const f = foreQueue.shift()!, { width, height } = f.file;
    foreActive++;
    f.levels = encode({ file: f.file, width: edge(width), height: edge(height), flip: false, srgb: f.srgb, grow: true, cover: f.cover, premultiply: false }).catch(() => null);
    void f.levels.finally(() => { foreActive--; pump(); });
  }
}

async function run(j: Job) {
  if (!j.by.size || !ours(j)) return;
  const levels = (await taken(j)) ?? (await (j.file ? blocksOf(j.file, j.srgb, j.cover, encode) : levelsOf(j.img, j.srgb, j.cover, j.paced, () => rushed(j))));
  if (!levels?.length || !j.by.size || !ours(j)) return;
  const all = family(j), image = standIn(levels[0].width, levels[0].height);
  packed.set(image, levels);
  blocksOnGpu(j.gpu, image, levels);
  const e = j.entry;
  if (e) { if (e.all.get(e.key) === e) e.all.delete(e.key); e.all = new Map(); e.again = undefined; if (j.file) settleUndecoded(e); }
  j.src.data = image;
  for (const t of all) if (t.source === j.src) wear(t, levels);
  if (j.paced && !rushed(j)) closeSoon(j.img); else j.img.close();
}

const rushed = (j: Job) => { for (const p of j.by) if (p.rushed) return true; return false; };

function pump() {
  while (queue.length && active < (rushed(queue[0]) ? rushLanes() : lanes())) {
    const j = queue.shift()!;
    active++;
    void run(j).catch(() => {}).finally(() => { active--; end(j); pump(); });
  }
  pumpFore();
}

const coverFor = (m: Mat, t: Tex): Cover => (m.map !== t ? 'plain' : m.alphaTest > 0 ? Math.min(0.95, m.alphaTest) : m.alphaToCoverage ? 0.5 : m.transparent || m.alphaHash ? 'blend' : 'plain');
const merge = (a: Cover, b: Cover): Cover => (a === b ? a : a === 'plain' || b === 'plain' ? 'plain' : 'blend');

function fits(t: Tex) {
  if (t.isCompressedTexture || t.isDataTexture || t.isRenderTargetTexture || !t.version || t.flipY || t.premultiplyAlpha || t.mipmaps.length) return false;
  if (t.type !== THREE.UnsignedByteType || t.format !== THREE.RGBAFormat || t.mapping !== THREE.UVMapping || !t.generateMipmaps) return false;
  if (t.magFilter === THREE.NearestFilter || t.minFilter !== THREE.LinearMipmapLinearFilter || t.userData.exact || t.userData.keepPixels || LIGHT.test(t.name)) return false;
  const d = t.image as ImageBitmap | null;
  return (d instanceof ImageBitmap || (!!d && !!undecoded(t))) && d.width >= 16 && d.height >= 16 && d.width * d.height >= 64 * 64;
}


interface Worn { t: THREE.Texture; made: boolean; pool: Map<string, Worn>; key: string; users: number }
const pools = new WeakMap<object, Map<string, Worn>>();
const laying = (t: THREE.Texture) => [t.repeat.x, t.repeat.y, t.offset.x, t.offset.y, t.center.x, t.center.y, t.rotation, t.channel, t.colorSpace, t.wrapS, t.wrapT, t.magFilter, t.minFilter, t.anisotropy, +t.flipY, +t.premultiplyAlpha].join();

function take(t: THREE.Texture, make: () => THREE.Texture): Worn {
  let pool = pools.get(t.source);
  if (!pool) pools.set(t.source, (pool = new Map()));
  const key = laying(t);
  let w = pool.get(key);
  if (!w) { const c = make(); pool.set(key, (w = { t: c, made: c !== t, pool, key, users: 0 })); }
  w.users++;
  return w;
}

function able(ctx: Ctx) {
  const mode = ctx.config.params?.get('bc');
  if (broken || mode === 'off' || (ctx.config.capture && mode !== 'on') || typeof Worker === 'undefined' || typeof ImageBitmap === 'undefined' || typeof OffscreenCanvas === 'undefined') return false;
  try { return !!ctx.renderer?.hasFeature?.('texture-compression-bc'); } catch { return false; }
}

export class Packing {
  private ctx: Ctx;
  private owners: { dispose(): void }[];
  private on: boolean;
  private jobs = new Set<Job>();
  private worn = new Set<Worn>();
  private spare = new Set<object>();
  private own = new Map<object, Tex>();
  private shut = false;

  constructor(ctx: Ctx, owners: { dispose(): void }[]) { this.ctx = ctx; this.owners = owners; this.on = able(ctx); owners.push(this); }

  private hold(t: THREE.Texture, make: () => THREE.Texture) {
    const w = take(t, make);
    if (this.worn.has(w)) w.users--; else this.worn.add(w);
    return w.t;
  }

  tiled(t: THREE.Texture | null, w: number, h: number) {
    if (!t) return null;
    this.own.set(t.source, t);
    const lay = (c: THREE.Texture) => { c.wrapS = c.wrapT = THREE.RepeatWrapping; c.repeat.set(1 / w, 1 / h); return c; };
    const { wrapS, wrapT } = t, rx = t.repeat.x, ry = t.repeat.y;
    lay(t);
    try { return this.hold(t, () => { const c = t.clone(); c.needsUpdate = true; return c; }); } finally { t.wrapS = wrapS; t.wrapT = wrapT; t.repeat.set(rx, ry); }
  }

  private ask(mats: Iterable<THREE.Material>) {
    const list = [...new Set(mats)] as Mat[];
    for (const m of list) for (const k in m) if (!SURFACE.has(k)) { const t = slot(m, k); if (t) this.spare.add(t.source); }
    for (const m of list) for (const k of SLOTS) {
      const t = slot(m, k);
      if (!t || this.spare.has(t.source) || !this.own.has(t.source)) continue;
      const cover = coverFor(m, t), srgb = t.colorSpace === THREE.SRGBColorSpace;
      let j = jobs.get(t.source);
      if (j) { j.cover = merge(j.cover, cover); j.srgb ||= srgb; kin.get(t.source)!.add(t).add(this.own.get(t.source)!); }
      else {
        if (!fits(t)) continue;
        let end = () => {};
        const done = new Promise<void>((ok) => (end = ok));
        const file = undecoded(t);
        j = { src: t.source as Src, img: standFor(file) ?? t.image as ImageBitmap, file, entry: sharedEntry(t.source), cover, srgb, paced: !this.ctx.config.capture, gpu: this.ctx.renderer, by: new Set(), done, end };
        jobs.set(t.source, j); kin.set(t.source, new Set([t, this.own.get(t.source)!]));
        const px = j.img.width * j.img.height, at = queue.findIndex((q) => q.img.width * q.img.height < px);
        queue.splice(at < 0 ? queue.length : at, 0, j);
      }
      j.by.add(this); this.jobs.add(j);
    }
    pump();
    this.late?.begin((s) => jobs.has(s));
  }

  private claim(root: THREE.Object3D, swapped?: ReadonlyMap<THREE.Material, THREE.Material>, later?: (m: THREE.Material) => boolean) {
    hook();
    const mats = new Set<Mat>();
    let id: object | undefined;
    root.traverse((o) => { matsOf(o, mats); id ??= (o as THREE.Mesh).geometry; });
    for (const m of mats) for (const k of SLOTS) {
      const t = slot(m, k), e = t && sharedEntry(t.source);
      if (!t || !e || !id) continue;
      this.own.set(t.source, t);
      let h = holders.get(e);
      if (!h) holders.set(e, (h = new Set()));
      h.add(id);
    }
    let now = [...mats];
    if (later) {
      const wait = new Set<object>(), srcs = (m: Mat) => SLOTS.flatMap((k) => slot(m, k)?.source ?? []);
      for (const m of now) if (later(m)) for (const x of srcs(m)) wait.add(x);
      if (wait.size) now = now.filter((m) => !later(m) && !srcs(m).some((x) => wait.has(x)));
      if (this.late) this.late.held = wait;
    } else if (this.late) this.late.held = new Set();
    this.ask(now.map((m) => swapped?.get(m) ?? m));
  }

  early(root: THREE.Object3D, swapped: ReadonlyMap<THREE.Material, THREE.Material>, bakes: Iterable<{ t: THREE.Texture | null; sky: THREE.Texture | null }>, later?: (m: THREE.Material) => boolean) {
    for (const b of bakes) for (const t of [b.t, b.sky]) if (t) this.spare.add(t.source);
    if (this.on) this.claim(root, swapped, later);
  }

  private waits: () => boolean = () => false;
  private fores = new Map<number, Fore>();
  private unwatch?: () => void;
  private over = false;

  foresee(path: string | undefined, skip: (material: string) => boolean, begun?: () => void) {
    if (!path) return;
    if (!this.on) { if (begun) this.unwatch = streamImages(path, { begin: begun, got() {} }); return; }
    let uses = new Map<number, Guess>();
    this.unwatch = streamImages(path, {
      begin: (json) => { begun?.(); uses = guessUses(json, skip); },
      got: (i, blob, size) => {
        const u = uses.get(i);
        if (!u || !size || this.over || LIGHT.test(u.name) || size.width < 16 || size.height < 16 || size.width * size.height < 64 * 64) return;
        const f: Fore = { file: { blob, ...size }, srgb: u.srgb, cover: u.cover, by: this };
        this.fores.set(i, f); foreQueue.push(f);
        pumpFore();
      },
    });
  }

  arrived(g: { parser?: unknown }) {
    this.unwatch?.(); this.over = true;
    if (!this.fores.size) return;
    const P = g.parser as { associations: Map<object, { textures?: number }>; json: Any };
    for (const [o, a] of P.associations) {
      if (a?.textures === undefined) continue;
      const d = P.json.textures?.[a.textures], f = this.fores.get(d?.extensions?.EXT_texture_webp?.source ?? d?.source), img = (o as Tex).image as ImageBitmap | null;
      if (f?.levels && img && img.width === f.file.width && img.height === f.file.height) fore.set(undecoded(o as Tex) ? (o as Tex).source : img, f);
    }
    this.dropFores();
  }
  private dropFores() {
    for (let i = foreQueue.length - 1; i >= 0; i--) if (foreQueue[i].by === this) foreQueue.splice(i, 1);
  }
  private forget() { this.unwatch?.(); this.over = true; this.dropFores(); this.fores.clear(); }

  private late?: Undecoded;
  load<G extends { scene: THREE.Object3D; parser?: unknown }>(ask: (rests?: 'late') => Promise<G | null>): Promise<G | null> {
    if (!restsFor(this.on && !startupFor(this.ctx).pending)) return ask();
    const late = (this.late ??= new Undecoded());
    return ask('late').then((g) => { if (g) late.add(g as Model); return g; });
  }

  get rushed() { return this.waits(); }
  rush(waits: () => boolean) { this.waits = waits; }

  model(a: Pick<AssetEntry, 'id' | 'category'>, root: THREE.Object3D) {
    if (this.on && a.category === 'furniture' && !a.id.startsWith('furn_home_')) this.claim(root);
  }

  async finish(meshes: readonly THREE.Object3D[]) {
    const mats = new Set<Mat>(), own = new Set<object>(this.owners);
    for (const o of meshes) matsOf(o, mats);
    for (const m of mats) if (own.has(m)) for (const k of SLOTS) {
      const t = slot(m, k);
      if (t && !this.spare.has(t.source) && !t.isDataTexture && t.matrixAutoUpdate && t.version > 0) (m as unknown as Slots)[k] = this.hold(t, () => t);
    }
    if (!this.on) return;
    this.ask(mats);
    for (const j of this.jobs) if (this.spare.has(j.src)) j.by.clear();
    if (!startupFor(this.ctx).pending && this.jobs.size) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([Promise.all([...this.jobs].map((j) => j.done)), new Promise((ok) => (timer = setTimeout(ok, PATIENCE)))]);
      clearTimeout(timer);
    }
    for (const j of this.jobs) j.by.clear();
    this.jobs.clear();
    this.forget();
    if (this.late) await this.late.finish();
  }

  dispose() {
    if (this.shut) return;
    this.shut = true;
    for (const j of this.jobs) j.by.delete(this);
    this.jobs.clear();
    this.forget();
    for (const w of this.worn) {
      if (--w.users > 0) continue;
      w.pool.delete(w.key);
      if (w.made) w.t.dispose();
    }
    this.worn.clear();
  }
}
