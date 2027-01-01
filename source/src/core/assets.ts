import { beginTransfer, endTransfer } from './progress.ts';
import { heldImage, PackedFiles } from './seamless/burst-files.ts';
import { claimTrip, comingImage, tripOf, TripLoad } from './seamless/tripload.ts';
import { tripDecode } from './seamless/tripload-decode.ts';
import * as THREE from 'three/webgpu';
import { GLTFLoader, type GLTF, type GLTFParser } from 'three/addons/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import { adapt, hifiCap, readHdri, type HifiInfo } from './hifi.ts';
import { serveMoved } from './moved-files.ts';
import { mime, Packs, resolveUri } from './packs.ts';
import { ImageHold, intact, refillImage, SharedImages, type Rests } from './shared-images.ts';
import { readManifest, type ManifestOptions } from './manifest.ts';
import { Repack } from './repack.ts';
import { serveTogether } from './together.ts';
import type { LateImage } from './late-image.ts';
import { imageBlob, notedSize, noteSizes, parseOwned, typeIn, viewIn } from './slim/texpath-files.ts';
import { isShelved, renewKept, watchingImages } from './kept-images.ts';
import { foreign, serveStages, stageDecode, stageOf, unstage, stagingLoader, type Claim } from './staged-images.ts';
import { dropSourceBytes } from './gltf-bytes.ts';
import { wholeTextures } from './lost-textures.ts';
import { stashModel } from './preload-fetch.ts';
import { claimStream, handOverEarly, streamOf } from './image-stream.ts';
import { Decodes, laterGate, type Gate } from './slim/decodes.ts';
import { canDecodeAway, decodeAway } from './decode-away.ts';
import { holdBack, letThrough, pass, screenOf } from './slim/refused.ts';
import { fitsTexels, texelPlan, type TexelPlan } from './texel-fit.ts';
import { characterPlan, fitsCharacter } from './assets/character-texels.ts';
import type { Quality } from './types.ts';
import { CARRIER, readCarrier, type Carrier } from './ultra-data.ts';
import { markImage } from './ultra-swap.ts';
import { decodeResized } from './hillclimb/start/stimg-decode.ts';

export interface AssetEntry {
  id: string;
  name: string;
  category: 'materials' | 'props' | 'vegetation' | 'vehicles' | 'characters' | 'animations' | 'furniture' | 'audio' | string;
  subcategory?: string;
  tags?: string[];
  path: string;
  scale?: { size_m?: [number, number, number]; tile_size_m?: [number, number]; origin?: string };
  lods?: { level: number; path?: string; triangles?: number; max_distance_m?: number; resolution?: number; maps?: Record<string, string>; bytes?: number; texels?: number }[];
  collider?: { type: string; center?: [number, number, number]; size?: [number, number, number]; radius?: number; height?: number };
  maps?: Record<string, string>;
  animations?: string[];
  nodes?: string[];
  audio?: { duration_s?: number; loop?: boolean; spatial?: boolean };
  extra?: Record<string, unknown>;
  hifi?: HifiInfo;
  [k: string]: unknown;
}

const CAP: Record<Quality, number> = { low: 512, medium: 512, high: 1024, ultra: 2048 };
const SMALL: Record<Quality, number> = { low: 256, medium: 512, high: 512, ultra: 1024 };
const BY_CATEGORY: Partial<Record<string, Record<Quality, number>>> = {
  props: SMALL, furniture: SMALL,
  vegetation: { low: 512, medium: 1024, high: 1024, ultra: 1024 },
  materials: { low: 256, medium: 512, high: 1024, ultra: 1024 },
  heroes: { low: 512, medium: 1024, high: 2048, ultra: 4096 },
  interiors: { low: 512, medium: 1024, high: 2048, ultra: 4096 },
  homes: { low: 512, medium: 1024, high: 2048, ultra: 4096 },
};

const indoorOnly = (e: AssetEntry) => e.category === 'interiors' || (e.category === 'furniture' && !e.id.startsWith('furn_home_'));

export function fitTexture(w: number, h: number, cap: number): [number, number] {
  const k = Math.min(1, cap / Math.sqrt(w * h), (2 * cap) / Math.max(w, h));
  return k > 0.9 ? [w, h] : [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))];
}

export function imageSize(b: Uint8Array): [number, number] | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength), n = b.length;
  if (n < 30) return null;
  if (v.getUint32(0) === 0x89504e47) return [v.getUint32(16), v.getUint32(20)];
  if (v.getUint32(0) === 0x52494646 && v.getUint32(8) === 0x57454250) {
    const kind = v.getUint32(12);
    if (kind === 0x56503858) return [1 + (v.getUint32(24, true) & 0xffffff), 1 + (v.getUint16(27, true) | (b[29] << 16))];
    if (kind === 0x56503820) return [v.getUint16(26, true) & 0x3fff, v.getUint16(28, true) & 0x3fff];
    if (kind === 0x5650384c) { const w = v.getUint32(21, true); return [1 + (w & 0x3fff), 1 + ((w >>> 14) & 0x3fff)]; }
    return null;
  }
  if (v.getUint16(0) !== 0xffd8) return null;
  for (let i = 2; i + 9 < n && b[i] === 0xff;) {
    const m = b[i + 1], len = v.getUint16(i + 2);
    if (m === 0xff) { i++; continue; }
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return [v.getUint16(i + 7), v.getUint16(i + 5)];
    if (m === 0xe1 && v.getUint32(i + 4) === 0x45786966) return null;
    i += 2 + len;
  }
  return null;
}

export function imageType(b: ArrayBuffer, otherwise: string) {
  if (b.byteLength < 12) return otherwise;
  const v = new DataView(b), a = v.getUint32(0);
  if (a === 0x52494646 && v.getUint32(8) === 0x57454250) return 'image/webp';
  if (a === 0x89504e47) return 'image/png';
  return a >>> 8 === 0xffd8ff ? 'image/jpeg' : otherwise;
}
const typeOf = (b: ArrayBuffer, path: string) => { const t = mime(path); return t.startsWith('image/') || t === 'application/octet-stream' ? imageType(b, t) : t; };

noteSizes(imageSize);
const headerSize = async (blob: Blob) => { const s = notedSize(blob); return s !== undefined ? s : imageSize(new Uint8Array(await blob.slice(0, 65536).arrayBuffer())); };

async function later(blob: Blob, cap: number): Promise<LateImage | null> {
  const size = await headerSize(blob);
  if (!size || !(size[0] > 0 && size[1] > 0)) return null;
  const [width, height] = fitTexture(size[0], size[1], cap);
  return { blob, width, height, scaled: width !== size[0] || height !== size[1] };
}

async function decode(blob: Blob, cap: number, make?: (b: Blob, o: ImageBitmapOptions) => Promise<ImageBitmap>) {
  const opts: ImageBitmapOptions = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
  const size = await headerSize(blob);
  if (size) {
    const [w, h] = fitTexture(size[0], size[1], cap);
    if (w !== size[0] || h !== size[1]) return (make ?? decodeResized)(blob, { ...opts, resizeWidth: w, resizeHeight: h, resizeQuality: 'high' });
    return make ? make(blob, opts) : createImageBitmap(blob, opts);
  }
  const full = await createImageBitmap(blob, opts), [w, h] = fitTexture(full.width, full.height, cap);
  if (w === full.width && h === full.height) return full;
  try { return await createImageBitmap(full, { ...opts, resizeWidth: w, resizeHeight: h, resizeQuality: 'high' }); } finally { full.close(); }
}

const redecode = (gate: Gate, blob: Blob, cap: number) => { const via = laterGate(gate, blob); return () => via(() => decode(blob, cap)); };
const sized = (gate: Gate, blob: Blob, away = false) => { const via = laterGate(gate, blob); return (cap: number) => via(() => decode(blob, cap, away && canDecodeAway() ? decodeAway : undefined)); };
const hurried = (gate: Gate, blob: Blob, away = false) => { const via = laterGate(gate, blob), later = sized(gate, blob, away); let first = true; return (cap: number) => { if (!first) return later(cap); first = false; return via(() => decode(blob, cap, tripDecode)); }; };
type Cached = ReturnType<SharedImages['obtain']>;
serveStages({ renew: renewKept, shelved: isShelved, size: imageSize, fit: fitTexture, intact: (e) => intact(e as Cached), refill: (e, img, again) => refillImage(e as Cached, img, again) });

const recipes = new WeakMap<object, () => Promise<ImageBitmap>>();
const remake = (blob: Blob, cap: number) => () => decode(blob, cap);
export const decodeAgain = (bitmap: unknown) => recipes.get(bitmap as object);

const planners = new Map<string, (e: AssetEntry, path: string) => TexelPlan | undefined>();
export const planOwned = (category: string, plan: (e: AssetEntry, path: string) => TexelPlan | undefined) => { planners.set(category, plan); };

interface Parser {
  getDependency(type: string, i: number): Promise<ArrayBuffer>;
  json: { images: { uri?: string; bufferView?: number; mimeType?: string; extras?: object }[]; bufferViews?: { buffer: number; byteOffset?: number; byteLength?: number }[] };
  sourceCache: (Promise<THREE.Texture> | undefined)[];
  loadImageSource(i: number, loader: { isImageBitmapLoader?: boolean }): Promise<THREE.Texture>;
}

export class Assets {
  readonly entries = new Map<string, AssetEntry>();
  readonly carriers: Carrier[] = [];
  readonly unused: Record<string, string> = {};
  private hidden = new Map<string, AssetEntry>();
  private marks = false;
  attribution: { attribution: string; license: string; url?: string; license_url?: string; terms?: string; notice?: string }[] = [];
  private texLoader = new THREE.TextureLoader();
  private cache = new Map<string, Promise<unknown>>();
  private base: string;
  private packs?: Packs;
  private images = new SharedImages();
  private holds = new WeakMap<Promise<unknown>, ImageHold>();
  private byCategory = new Map<string, { e: AssetEntry; hay: string }[]>();
  private quality: Quality;
  private decodes = new Decodes(8, () => this.gate);
  private gate = this.decodes.gate;
  constructor(base: string, quality: Quality = 'high') { this.base = base; this.quality = quality; }

  async init(how?: ManifestOptions) {
    let m;
    try { m = await readManifest<AssetEntry>(`${this.base}/manifest.json`, how ?? { waits: [] }); }
    catch (e) { if (how) throw e; }
    if (!m) { serveMoved(null, this.quality); return; }
    if (m.packs) { this.packs = new Packs(this.base, m.packs); this.packs.repack = new Repack(`${this.base}/manifest.json`, { ...m, packs: m.packs }); serveTogether(this.packs.repack, resolveUri); }
    serveMoved(this.packs ?? null, this.quality);
    this.attribution = m.attribution ?? [];
    let carried: AssetEntry[] | undefined;
    for (const e of m.assets as AssetEntry[]) {
      if (e.category === CARRIER) (carried ??= []).push(e);
      else this.entries.set(e.id, e);
    }
    if (carried && this.quality === 'ultra' && new URLSearchParams(globalThis.location?.search).get('ultra') !== 'off') for (const c of carried) {
      const r = readCarrier(c, (id) => this.entries.get(id));
      if (typeof r === 'string') this.unused[c.id] = r;
      else if (this.carriers.some((q) => q.for === r.for)) this.unused[c.id] = `${r.for} has another upgrade`;
      else { this.carriers.push(r); this.marks ||= !!r.upgrade.textures; }
    }
    for (const e of this.entries.values()) {
      let l = this.byCategory.get(e.category);
      if (!l) this.byCategory.set(e.category, (l = []));
      l.push({ e, hay: `${e.id}\n${e.subcategory ?? ''}\n${(e.tags ?? []).join('\n')}` });
    }
  }

  capOf(e: AssetEntry, path: string) { return hifiCap(e, this.quality, path, this.cap(e.category)); }

  private planOf(e: AssetEntry, path: string): TexelPlan | undefined {
    return fitsTexels(e, path) ? texelPlan(e, this.quality) : fitsCharacter(e, path) ? characterPlan : undefined;
  }

  private cap(category: string) { return BY_CATEGORY[category]?.[this.quality] ?? CAP[this.quality] ?? CAP.high; }

  get packed(): Pick<Packs, 'has' | 'size' | 'read' | 'part' | 'place' | 'prune' | 'under' | 'crowded'> | undefined { return this.packs; }

  async fetch(path: string): Promise<Response> {
    if (!this.packs) return fetch(`${this.base}/${path}`);
    if (!this.packs.has(path)) return new Response(null, { status: 404 });
    const b = await this.packs.read(path);
    return new Response(b, { headers: { 'content-type': typeOf(b, path) } });
  }

  stamp(path: string): string | undefined { return this.packs?.stamp?.(path); }

  prefetch(id: string, lod: number, extra: string[], go: () => boolean): Promise<boolean> {
    const e = this.entries.get(id);
    if (!e || !this.packs) return Promise.resolve(false);
    const path = e.lods?.filter((l) => l.path && l.level <= lod).pop()?.path ?? e.path;
    return stashModel(this, this.packs, path, extra, resolveUri, go).catch(() => false);
  }

  private async blob(path: string, signal?: AbortSignal) {
    if (this.packs) { const held = heldImage(this.packs, path) ?? comingImage(this.packs, path); if (held) return held; const b = await this.packs.read(path, signal); return new Blob([b], { type: typeOf(b, path) }); }
    const r = await this.fetch(path);
    if (!r.ok) throw new Error(`${path}: ${r.status}`);
    return r.blob();
  }

  private shared(key: string, read: (signal?: AbortSignal) => Promise<Blob>, cap: number, hold: ImageHold | null, keeps = false, stage?: Claim, load: object | null = null, rush = false) {
    const id = `${cap}|${this.packs?.repack?.edition(key) ?? key}`;
    const make = (signal?: AbortSignal, again?: (f: () => Promise<ImageBitmap>, file?: LateImage) => void) => this.decodes.read(load, read, signal).then(async (b) => {
      if (hold && stage) { signal?.throwIfAborted(); return stageDecode(stage, this.images.get(id)!, b, cap, (rush ? hurried : sized)(this.gate, b, !!stage.s.away), hold.rests ? again : undefined); }
      if (hold?.late) {
        const file = await later(b, cap);
        signal?.throwIfAborted();
        if (file && hold.late) { again?.(redecode(this.gate, b, cap), file); return file; }
      }
      if (hold?.rests) again?.(redecode(this.gate, b, cap));
      const img = this.decodes.first(b)(() => { signal?.throwIfAborted(); return decode(b, cap, rush ? tripDecode : undefined); });
      return keeps ? img.then((i) => { recipes.set(i, remake(b, cap)); return i; }) : img;
    });
    if (!hold) return (make() as Promise<ImageBitmap>).then((img) => { const t = new THREE.Texture(img); t.needsUpdate = true; return t; });
    if (hold.load.signal.aborted) return Promise.reject(hold.load.signal.reason);
    const e = this.images.obtain(id, make);
    this.decodes.share(load, e);
    return foreign(e, stage) ? unstage(e)!.then(() => hold.texture(e)) : hold.texture(e);
  }

  private loaderFor(path: string, most: number, files: Map<string, string>, hold: ImageHold | null, keeps = false, plan?: TexelPlan) {
    const loader = new GLTFLoader(), from = this.decodes.loader(hold);
    claimStream(path, hold);
    if (plan) claimTrip(this.packs, path, files, hold);
    loader.register(stagingLoader(this, path, hold, (parser) => {
      const P = parser as unknown as Parser, orig = P.loadImageSource.bind(P);
      const own = (uri: string) => files.get(uri) ?? resolveUri(path, uri);
      const trip = tripOf(files);
      const fit = plan?.(parser, most, { fit: fitTexture, size: imageSize, file: own, read: (uri) => (uri.startsWith('blob:') ? fetch(uri).then((r) => r.blob()) : this.blob(own(uri))), early: trip?.plan });
      const soon = trip?.plan?.caps;
      const source = (i: number, via: { isImageBitmapLoader?: boolean }) => {
        const def = P.json.images[i];
        if (!via.isImageBitmapLoader || (def.bufferView === undefined && (!def.uri || def.uri.startsWith('data:')))) return orig(i, via);
        const have = P.sourceCache[i];
        if (have) return have.then((t) => t.clone());
        const cap = fit?.caps[i] ?? most;
        const uri = def.uri ?? '', file = files.get(uri) ?? (def.bufferView === undefined ? resolveUri(path, uri) : '');
        let type = def.mimeType ?? mime(file);
        const stage = stageOf(hold, P.json, i);
        const cut = () => P.getDependency('bufferView', def.bufferView!).then(async (b) => {
            type = imageType(b, type);
            const key = !hold ? '' : crypto.subtle ? new Uint32Array(await crypto.subtle.digest('SHA-1', b)).join('-') : `${path}#${i}`;
            return this.shared(key, () => Promise.resolve(new Blob([b], { type })), cap, hold, keeps, stage, from);
          });
        const load = def.bufferView !== undefined
          ? (hold?.late && !stage && !plan && crypto.subtle
            ? viewIn(P, def.bufferView).then(async (b) => {
              if (!b) return cut();
              type = typeIn(b, type);
              const key = new Uint32Array(await crypto.subtle.digest('SHA-1', b as Uint8Array<ArrayBuffer>)).join('-');
              return this.shared(key, () => Promise.resolve(imageBlob(b, type)), cap, hold, keeps, stage, from);
            })
            : cut())
          : this.shared(file, (signal) => (uri.startsWith('blob:') ? fetch(uri).then((r) => r.blob()) : this.blob(file, signal)), cap, hold, keeps, stage, from, !!soon);
        return (P.sourceCache[i] = load.then((t) => { Object.assign(t.userData, def.extras, { mimeType: type }); if (this.marks) markImage(t, file); return t; }));
      };
      P.loadImageSource = !soon ? source : (i, via) => {
        const have = P.sourceCache[i];
        if (have) return have.then((t) => t.clone());
        return (P.sourceCache[i] = soon.cap(i).then(() => { P.sourceCache[i] = undefined; return source(i, via); }));
      };
      return { name: 'COMMONS_texture_cap', beforeRoot: fit?.start, afterRoot: fit?.done };
    }));
    return loader.register(dropSourceBytes).register(wholeTextures(path));
  }

  private loadGltf(path: string, cap: number, hold: ImageHold | null = null, keeps = false, plan?: TexelPlan): Promise<GLTF> {
    const t = this.packs && beginTransfer(path), r = this.packs?.repack;
    const load = (at: string, uses?: (file: string) => void) => this.readGltf(at, cap, hold, keeps, t, plan, uses);
    const g = r ? r.model(path, load, hold?.load.signal) : load(path);
    return t ? g.finally(() => endTransfer(path, t)) : g;
  }

  private async readGltf(path: string, cap: number, hold: ImageHold | null, keeps: boolean, t?: { files: string[]; open: boolean }, plan?: TexelPlan, uses?: (file: string) => void): Promise<GLTF> {
    const packs = this.packs, files = new Map<string, string>(), loader = this.loaderFor(path, cap, files, hold, keeps, plan);
    if (!packs) return loader.loadAsync(`${this.base}/${path}`);
    const trip = tripOf(files);
    if (trip) {
      let ok = false;
      try {
        const signal = hold?.load.signal, text = await trip.text(() => packs.read(path, signal));
        signal?.throwIfAborted();
        const g = JSON.parse(text);
        if (TripLoad.suits(g)) {
          for (const d of [...(g.buffers ?? []), ...g.images] as { uri?: string }[]) if (d.uri && !d.uri.startsWith('data:')) { const p = resolveUri(path, d.uri); uses?.(p); t?.files.push(p); }
          if (t) t.open = false;
          trip.begin(g, text, files, (p) => packs.read(p, signal), typeOf);
          const out = await trip.parse(loader);
          ok = true;
          return out;
        }
      } finally { trip.end(ok); }
    }
    const signal = hold?.load.signal, data = await packs.read(path, signal);
    signal?.throwIfAborted();
    if (!/\.gltf$/i.test(path)) return hold?.late && !plan ? parseOwned(loader, data) : loader.parseAsync(data, '');
    const g = JSON.parse(new TextDecoder().decode(data));
    const images: { uri?: string }[] = g.images ?? [];
    if (uses) for (const d of [...(g.buffers ?? []), ...images] as { uri?: string }[]) if (d.uri && !d.uri.startsWith('data:')) uses(resolveUri(path, d.uri));
    const wait = !plan && pass(hold, g, (i) => {
      const u = images[i]?.uri;
      if (!u || u.startsWith('data:')) return undefined;
      const p = resolveUri(path, u);
      return `${cap}|${packs.repack?.edition(p) ?? p}`;
    }, (k) => this.images.get(k));
    if (wait) { await wait; signal?.throwIfAborted(); }
    if (hold && !plan) for (const d of images) {
      if (!d.uri || d.uri.startsWith('data:')) continue;
      const p = resolveUri(path, d.uri), have = this.images.get(`${cap}|${packs.repack?.edition(p) ?? p}`);
      if (!have) continue;
      hold.keep(have);
      d.uri = `packed:${p}`;
      files.set(d.uri, p);
    }
    const deps: { uri?: string }[] = [...(g.buffers ?? []), ...images].filter((d: { uri?: string }) => d.uri && !d.uri.startsWith('data:') && !files.has(d.uri));
    if (t) { t.open = false; for (const d of deps) t.files.push(resolveUri(path, d.uri!)); }
    const watch = plan ? undefined : streamOf(hold), done = watch && handOverEarly(deps.map((d) => resolveUri(path, d.uri!)));
    try {
      const all = Promise.all(deps.map(async (d) => {
        const p = resolveUri(path, d.uri!);
        const b = await packs.read(p, signal);
        signal?.throwIfAborted();
        PackedFiles.keep(files, packs, loader, d, p, b, typeOf(b, p), packs.repack?.changedAny);
        const i = watch ? images.indexOf(d) : -1;
        if (i >= 0) { const f = (await heldImage(packs, p))!; later(f, cap).then((size) => watch!.got(i, f, size)).catch(() => {}); }
      }));
      try { watch?.begin(g); } catch (e) { console.warn('[assets]', e); }
      await all;
      return await loader.parseAsync(JSON.stringify(g), '');
    } finally { done?.(); PackedFiles.release(files); }
  }

  private async loadTexture(path: string): Promise<THREE.Texture> {
    let t: THREE.Texture;
    if (!this.packs) t = await this.texLoader.loadAsync(`${this.base}/${path}`);
    else {
      const b = await this.packs.read(path), url = URL.createObjectURL(new Blob([b], { type: typeOf(b, path) }));
      try { t = await this.texLoader.loadAsync(url); } finally { URL.revokeObjectURL(url); }
    }
    const img = t.image as HTMLImageElement, [w, h] = fitTexture(img.width, img.height, /^(hifi|overhaul|local(_\d+)?|swarm_\w+)\//.test(path) ? CAP[this.quality] * 2 : this.cap(path.split('/')[0]));
    if (w !== img.width || h !== img.height) {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d')!;
      g.imageSmoothingQuality = 'high';
      g.drawImage(img, 0, 0, w, h);
      t.image = c;
    }
    return t;
  }

  get(id: string) { return this.entries.get(id) ?? this.hidden.get(id); }
  hide(e: AssetEntry) { this.hidden.set(e.id, e); }
  find(category: string, ...words: string[]) {
    if (!this.byCategory.size) return [...this.entries.values()].filter((e) => e.category === category && words.every((w) => e.id.includes(w) || e.subcategory?.includes(w) || e.tags?.includes(w)));
    const out: AssetEntry[] = [];
    for (const { e, hay } of this.byCategory.get(category) ?? []) if (words.every((w) => hay.includes(w))) out.push(e);
    return out;
  }

  private once<T>(k: string, f: () => Promise<T>): Promise<T> {
    let p = this.cache.get(k) as Promise<T> | undefined;
    if (!p) this.cache.set(k, (p = f()));
    return p;
  }

  private kept<T>(k: string, f: () => Promise<T>): Promise<T> {
    return this.once(k, () => { const p: Promise<T> = f().catch((err) => { if (this.cache.get(k) === p) this.cache.delete(k); throw err; }); return p; });
  }

  gltf(id: string, lod = 0, signal?: AbortSignal, rests?: Rests): Promise<GLTF | null> {
    const e = this.get(id);
    if (!e || signal?.aborted) return Promise.resolve(null);
    const alone = rests ?? (watchingImages() && indoorOnly(e));
    const path = e.lods?.filter((l) => l.path && l.level <= lod).pop()?.path ?? e.path;
    const had = this.cache.has(path);
    const load = this.once(path, () => {
      const hold = new ImageHold(alone);
      this.decodes.begin(e, lod, path, hold);
      holdBack(hold, screenOf(signal));
      const p: Promise<GLTF | null> = this.loadGltf(path, this.capOf(e, path), hold, false, this.planOf(e, path)).then((g) => {
        hold.load.signal.throwIfAborted();
        hold.load.finish();
        adapt(e, g.scene); hold.attach(g);
        g.scene.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry) { m.geometry.userData.shared = true; m.castShadow = m.receiveShadow = true; } });
        return g;
      }).catch((err) => {
        hold.load.finish();
        if (!hold.load.signal.aborted) console.warn(`asset ${id}`, err);
        hold.release();
        if (this.cache.get(path) === p) this.cache.delete(path);
        return null;
      });
      this.holds.set(p, hold);
      return p;
    });
    const hold = this.holds.get(load);
    if (!hold) return load;
    this.decodes.join(hold);
    if (had) letThrough(hold);
    return hold.load.join(hold.share(load, (err) => { console.warn(`asset ${id}`, err); return null; }), signal, () => null, () => {
      if (this.cache.get(path) === load) this.cache.delete(path);
      this.holds.delete(load);
      hold.release();
      return true;
    });
  }

  owned(id: string, lod = 0, again = false): Promise<GLTF | null> {
    const e = this.get(id);
    if (!e) return Promise.resolve(null);
    const path = e.lods?.filter((l) => l.path && l.level <= lod).pop()?.path ?? e.path;
    return this.decodes.owned(e, lod, path, () => this.loadGltf(path, this.capOf(e, path), null, again, this.planOf(e, path) ?? planners.get(e.category)?.(e, path))).then((g) => { adapt(e, g.scene); return g; }).catch((err) => { console.warn(`asset ${id}`, err); return null; });
  }

  async release(id: string, lod = 0) {
    const e = this.get(id);
    if (!e) return;
    const path = e.lods?.filter((l) => l.path && l.level <= lod).pop()?.path ?? e.path, p = this.cache.get(path);
    if (!p) return;
    this.cache.delete(path);
    const g = (await p) as GLTF | null;
    for (const scene of g?.scenes ?? []) scene.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (!m.geometry) return;
      m.geometry.dispose();
      m.skeleton?.dispose();
      for (const mat of [m.material].flat()) { for (const v of Object.values(mat)) if ((v as THREE.Texture)?.isTexture) (v as THREE.Texture).dispose(); mat.dispose(); }
    });
    this.decodes.end(this.holds.get(p));
    this.holds.get(p)?.release();
    this.holds.delete(p);
  }

  async model(id: string, lod = 0): Promise<THREE.Object3D | null> {
    const g = await this.gltf(id, lod);
    return g ? cloneSkinned(g.scene) : null;
  }

  hdri(id: string, lod = 0, map?: string): Promise<THREE.DataTexture | null> {
    const e = this.get(id);
    if (!e) return Promise.resolve(null);
    const c = e.lods?.filter((q) => q.path) ?? [], l = c.filter((q) => q.level <= lod).pop() ?? c[0];
    const path = (map && (l?.maps?.[map] ?? e.maps?.[map])) || (l?.path ?? e.path);
    return this.kept(`hdri:${path}`, async () => {
      const r = await this.fetch(path);
      if (!r.ok) throw new Error(`${path}: ${r.status}`);
      return readHdri(await r.arrayBuffer(), path);
    }).then((t) => t, (err) => { console.warn(`asset ${id}`, err); return null; });
  }

  texture(path: string, srgb = false): Promise<THREE.Texture | null> {
    return this.kept(`tex:${path}`, () => this.loadTexture(path).then((t) => {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = this.quality === 'low' ? 2 : this.quality === 'medium' ? 4 : 8;
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      return t;
    })).catch(() => null);
  }
}
