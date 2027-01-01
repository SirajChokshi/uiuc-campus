import * as THREE from 'three/webgpu';
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { fitTexture, imageSize, type AssetEntry, type Assets } from '../assets.ts';
import { texelsHeld } from '../hifi.ts';
import { mime } from '../packs.ts';
import { retainOnGpu } from '../kept-images.ts';
import { noteSource } from '../progress.ts';
import { retainImages, sharedEntry } from '../shared-images.ts';
import { zero, type Cost, type LoadScope, type Loaded, type Part, type Resource, type Upload } from './memory.ts';
import { Cancelled, Queue } from './queue.ts';

export function textureBytes(t: THREE.Texture): number {
  const mips = t.mipmaps as { data?: ArrayBufferView | null; width?: number; height?: number }[] | undefined;
  if (mips?.length && (t as THREE.CompressedTexture).isCompressedTexture) {
    const layers = (t.image as { depth?: number } | undefined)?.depth ?? 1;
    return mips.reduce((n, m) => n + (m.data?.byteLength || ((t.source.dataReady === false || m.data === null) && m.width && m.height ? THREE.TextureUtils.getByteLength(m.width, m.height, t.format, t.type) * layers : 0)), 0);
  }
  const img = (Array.isArray(t.image) ? t.image[0] : t.image) as { width?: number; height?: number; depth?: number; data?: ArrayBufferView } | undefined;
  if (!img?.width || !img.height) return 0;
  const per = t.type === THREE.FloatType ? 16 : t.type === THREE.HalfFloatType ? 8 : t.format === THREE.RedFormat ? 1 : 4;
  const base = img.data?.byteLength || img.width * img.height * (img.depth ?? 1) * per * (Array.isArray(t.image) ? t.image.length : 1);
  return Math.round(base * (t.generateMipmaps && t.minFilter !== THREE.NearestFilter && t.minFilter !== THREE.LinearFilter ? 4 / 3 : 1));
}

export function geometryBytes(g: THREE.BufferGeometry, seen = new Set<object>()): number {
  let n = 0;
  const one = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | null) => {
    if (!a?.array) return;
    const il = (a as THREE.InterleavedBufferAttribute).data;
    const id = il ?? a;
    if (seen.has(id)) return;
    seen.add(id); n += a.array.byteLength;
  };
  one(g.index);
  for (const k in g.attributes) one(g.attributes[k]);
  for (const k in g.morphAttributes) for (const a of (g.morphAttributes as Record<string, THREE.BufferAttribute[]>)[k]) one(a);
  return n;
}

export function texturesOf(m: THREE.Material, out = new Set<THREE.Texture>()) {
  const take = (v: unknown) => { const t = v as THREE.Texture | null; if (t?.isTexture && !t.isRenderTargetTexture && !(t as THREE.CubeTexture).isCubeTexture && !(t as THREE.DataTexture).isDataTexture) out.add(t); };
  for (const v of Object.values(m)) take(v);
  return out;
}

export function measure(root: THREE.Object3D) {
  const geometries = new Set<THREE.BufferGeometry>(), textures = new Set<THREE.Texture>(), materials = new Set<THREE.Material>(), seen = new Set<object>(), cost = zero();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.geometry?.attributes) return;
    if (!geometries.has(m.geometry)) { geometries.add(m.geometry); cost.geometry += geometryBytes(m.geometry, seen); }
    for (const mat of [m.material].flat()) if (mat && !materials.has(mat)) { materials.add(mat); texturesOf(mat, textures); }
  });
  for (const t of textures) cost.texture += textureBytes(t);
  return { cost, geometries, textures, materials };
}

export const fileOf = (e: AssetEntry, lod = 0) => e.lods?.filter((l) => l.path && l.level <= lod).pop()?.path ?? e.path;

export const isHifi = (e: AssetEntry) => e.extra?.hifi === true;

type LodInfo = NonNullable<AssetEntry['lods']>[number] & { bytes?: number; draw_calls?: number; texels?: number; texels_at?: Record<string, number>; gpu_bytes?: Partial<Cost> };

export function estimate(e: AssetEntry, lod: number, edge = 1024, cap = 0): Cost {
  const l = e.lods?.filter((q) => q.path && q.level <= lod).pop() as LodInfo | undefined;
  const tris = l?.triangles ?? 5000, level = l?.level ?? 0;
  const side = Math.max(256, edge / 2 ** Math.min(level, 2)), maps = Math.min(12, Math.max(1, l?.draw_calls ?? 1) * (level > 1 ? 1 : 2));
  let texture = side * side * 4 * 1.33 * maps;
  if (l?.bytes && l.path?.endsWith('.glb')) texture = Math.min(texture * 2, Math.max(0, l.bytes - tris * 30) * 10);
  if (l?.texels !== undefined) texture = texelsHeld(l, cap) * 5.33;
  return { texture: l?.gpu_bytes?.texture ?? texture, geometry: l?.gpu_bytes?.geometry ?? tris * 40 };
}

type Library = Pick<Assets, 'get' | 'gltf' | 'release' | 'texture' | 'fetch'> & Partial<Pick<Assets, 'capOf'>>;

export class ModelFiles {
  private src: Library;
  private get: Library['gltf'];
  private drop: Library['release'] | undefined;
  private outside = new Set<string>();
  private refs = new Map<string, number>();
  private leaving = new Map<string, Promise<void>>();

  constructor(src: Library) {
    this.src = src;
    this.get = src.gltf.bind(src);
    if (typeof src.release === 'function') this.drop = src.release.bind(src);
    src.gltf = ((id: string, lod = 0, ...more: unknown[]) => {
      const e = src.get(id);
      if (e) this.outside.add(fileOf(e, lod));
      return (this.get as (...a: unknown[]) => Promise<GLTF | null>)(id, lod, ...more);
    }) as Library['gltf'];
    if (this.drop) src.release = async (id, lod = 0) => {
      const e = src.get(id), f = e && fileOf(e, lod);
      if (f) this.outside.delete(f);
      if (f && this.refs.has(f)) return;
      await this.drop!(id, lod);
    };
  }

  async take(id: string, lod: number, signal?: AbortSignal, rests: Parameters<Library['gltf']>[3] = false) {
    const e = this.src.get(id);
    if (!e) return null;
    const f = fileOf(e, lod);
    this.refs.set(f, (this.refs.get(f) ?? 0) + 1);
    await this.leaving.get(f);
    const g = await (rests ? this.get(id, lod, signal, true) : signal ? this.get(id, lod, signal) : this.get(id, lod));
    if (signal?.aborted) { this.give(id, lod); throw new Cancelled(f); }
    if (!g) this.give(id, lod);
    return g;
  }
  inUse(id: string, lod: number) {
    const e = this.src.get(id), f = e && fileOf(e, lod);
    return !!f && (this.refs.has(f) || this.outside.has(f) || !this.drop);
  }
  give(id: string, lod: number) {
    const e = this.src.get(id);
    if (!e) return;
    const f = fileOf(e, lod), n = (this.refs.get(f) ?? 1) - 1;
    if (n > 0) { this.refs.set(f, n); return; }
    this.refs.delete(f);
    if (this.outside.has(f) || !this.drop) return;
    const p = Promise.resolve(this.drop(id, lod)).catch(() => {}).finally(() => this.leaving.delete(f));
    this.leaving.set(f, p);
  }
}

export interface ContentOptions {
  upload?: (t: THREE.Texture) => void;
  edge?: (e: AssetEntry) => number;
  anisotropy?: number;
}

export interface ModelOptions { group?: string;   warm?: boolean }
export interface Derived<T> extends Omit<Loaded<T>, 'cost'> { cost?: Partial<Cost>;   textures?: Iterable<THREE.Texture>; keepSource?: boolean;
    onGpu?: Iterable<THREE.Texture> }
export interface DerivedOptions { group?: string; estimate?: Cost;   stack?: Resource['stack'];   warm?: boolean;   onGpu?: boolean }
export interface TextureOptions {
  group?: string;
  size?: number;
  srgb?: boolean;
  flipY?: boolean;
  clamp?: boolean;
  warm?: boolean;
}

export class Content {
  readonly files: ModelFiles;
  decodeOther?: (data: Blob, path: string, size: number) => Promise<THREE.Texture | null>;
  private src: Library;
  private o: ContentOptions;
  private made = new Map<string, Resource>();
  private gate = new Queue({ slots: 4 });
  private outliving = new Map<THREE.Texture, number>();

  private outlive(id: string, lod: number, list: Iterable<THREE.Texture>) {
    const mine = new Set([...list].filter((t) => t?.isTexture && sharedEntry(t.source)));
    for (const t of mine) this.outliving.set(t, (this.outliving.get(t) ?? 0) + 1);
    return () => {
      const used = this.files.inUse(id, lod);
      for (const t of mine) {
        const n = this.outliving.get(t)! - 1;
        if (n > 0) { this.outliving.set(t, n); continue; }
        this.outliving.delete(t);
        if (!used) t.dispose();
      }
      mine.clear();
    };
  }

  constructor(src: Library, o: ContentOptions = {}) { this.src = src; this.o = o; this.files = new ModelFiles(src); }

  private memo<T>(key: string, make: () => Resource<T>): Resource<T> {
    let r = this.made.get(key);
    if (!r) this.made.set(key, (r = make()));
    return r;
  }

  parts(textures: Iterable<THREE.Texture>, warm = false) {
    const parts: Part[] = [], uploads: Upload[] = [];
    for (const t of new Set(textures)) {
      const bytes = textureBytes(t);
      parts.push({ id: t, cost: { texture: bytes, geometry: 0 } });
      const up = this.o.upload;
      if (warm && up && bytes) uploads.push({ bytes, run: () => up(t) });
    }
    return { parts, uploads };
  }

  private guess(e: AssetEntry, lod: number) { return estimate(e, lod, this.o.edge?.(e), this.src.capOf?.(e, fileOf(e, lod))); }
  private sourced<T>(r: Resource<T>, file: string): Resource<T> { noteSource(r, file); return r; }

  model(id: string, lod = 0, o: ModelOptions = {}): Resource<GLTF> | null {
    const e = this.src.get(id);
    if (!e) return null;
    const key = `model:${fileOf(e, lod)}`;
    return this.memo(key, () => this.sourced({
      key, group: o.group ?? e.category, family: `${e.category}:${Math.min(lod, 2)}`, estimate: this.guess(e, lod),
      load: async (scope) => {
        const g = await this.files.take(id, lod, scope.signal);
        if (!g) throw new Error(`cannot load ${id} level ${lod}`);
        const m = measure(g.scene);
        return { value: g, cost: { texture: 0, geometry: m.cost.geometry }, ...this.parts(m.textures, o.warm), drawn: { textures: m.textures, later: true }, free: () => this.files.give(id, lod) };
      },
    }, fileOf(e, lod)));
  }

  derive<T>(key: string, id: string, lod: number, build: (g: GLTF, scope: LoadScope) => Derived<T> | Promise<Derived<T>>, o: DerivedOptions = {}): Resource<T> | null {
    const e = this.src.get(id);
    if (!e) return null;
    return this.sourced({
      key, group: o.group ?? e.category, stack: o.stack, family: `${o.group ?? e.category}:derived:${Math.min(lod, 2)}`, estimate: o.estimate ?? this.guess(e, lod),
      load: async (scope) => {
        const g = await this.files.take(id, lod, scope.signal, o.onGpu);
        if (!g) throw new Error(`cannot load ${id} level ${lod}`);
        try {
          if (!scope.wanted()) throw new Cancelled(key);
          const b = await build(g, scope), kept = [...(b.textures ?? [])], tex = this.parts(kept, o.warm);
          const held = b.keepSource === false ? [...kept, ...(b.parts ?? []).map((p) => p.id)] : null;
          const drawn = held && b.onGpu ? [...b.onGpu] : null;
          const letGo = !held ? undefined : drawn ? retainOnGpu(drawn, held) : retainImages(held);
          const unload = held ? this.outlive(id, lod, [...kept, ...(drawn ?? [])]) : undefined;
          if (b.keepSource === false) this.files.give(id, lod);
          return {
            value: b.value, cost: { ...zero(), ...b.cost }, parts: [...tex.parts, ...(b.parts ?? [])], uploads: [...tex.uploads, ...(b.uploads ?? [])],
            drawn: { textures: drawn ? [...kept, ...drawn] : kept, later: !held },
            free: () => { b.free(); unload?.(); if (letGo) letGo(); else this.files.give(id, lod); },
          };
        } catch (err) { this.files.give(id, lod); throw err; }
      },
    }, fileOf(e, lod));
  }

  texture(path: string, o: TextureOptions = {}): Resource<THREE.Texture> {
    const size = o.size ?? 1024, key = `tex:${path}|${size}|${+!!o.srgb}${+!!o.flipY}${+!!o.clamp}`;
    return this.memo(key, () => this.sourced({
      key, group: o.group ?? 'textures', estimate: { texture: Math.round((size * size * 16) / 3), geometry: 0 },
      load: async (scope) => {
        let t: THREE.Texture | null = null, own = true;
        if (/\.(jpe?g|png|webp|avif)$/i.test(path)) {
          const blob = await scope.read(path);
          t = await this.gate.run(scope.priority, () => this.decode(blob, path, size, !!o.flipY));
        } else if (this.decodeOther) t = await this.decodeOther(await scope.read(path), path, size);
        else { t = await this.src.texture(path, !!o.srgb); own = false; }
        if (!t) throw new Error(`cannot decode ${path}`);
        if (own) {
          if (o.srgb) t.colorSpace = THREE.SRGBColorSpace;
          t.wrapS = t.wrapT = o.clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
          t.anisotropy = this.o.anisotropy ?? 8; t.name = path;
        }
        const tex = t, bytes = textureBytes(tex), up = this.o.upload;
        return {
          value: tex, cost: { texture: bytes, geometry: 0 }, drawn: { textures: [tex] }, uploads: up && o.warm ? [{ bytes, run: () => up(tex) }] : [],
          free: () => { tex.dispose(); if (own && typeof ImageBitmap !== 'undefined' && tex.image instanceof ImageBitmap) tex.image.close(); },
        };
      },
    }, path));
  }

  private async decode(blob: Blob, path: string, size: number, flipY: boolean) {
    const opts: ImageBitmapOptions = { premultiplyAlpha: 'none', colorSpaceConversion: 'none', imageOrientation: flipY ? 'flipY' : 'from-image', resizeQuality: 'high' };
    const src = blob.type ? blob : new Blob([blob], { type: mime(path) });
    const dim = imageSize(new Uint8Array(await src.slice(0, 65536).arrayBuffer()));
    let img: ImageBitmap;
    if (dim) {
      const [w, h] = fitTexture(dim[0], dim[1], size);
      img = await createImageBitmap(src, w === dim[0] ? opts : { ...opts, resizeWidth: w, resizeHeight: h });
    } else {
      img = await createImageBitmap(src, opts);
      const [w, h] = fitTexture(img.width, img.height, size);
      if (w !== img.width) { const full = img; img = await createImageBitmap(full, { resizeWidth: w, resizeHeight: h, resizeQuality: 'high', premultiplyAlpha: 'none' }); full.close(); }
    }
    const t = new THREE.Texture(img);
    t.flipY = false; t.needsUpdate = true;
    return t;
  }
}
