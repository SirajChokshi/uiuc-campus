
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { N } from '../material.ts';
import type { Texels } from '../texels.ts';

const T: N = TSL;
const { int, max, float, texture, textureLoad, ivec2 } = T;
const LAYERS_MAX = 256;

export interface NoiseTile { data: Uint8Array; n: number }
export type NoiseAt = (uv: N, level: N) => N;

function spread(src: NoiseTile, k: number, out: Uint8Array, at: number) {
  const a = new Uint32Array(src.data.buffer, src.data.byteOffset, src.n * src.n), o = new Uint32Array(out.buffer, at, a.length * k * k), n = src.n * k;
  for (let y = 0; y < n; y++) { const r = Math.floor(y / k) * src.n; for (let x = 0; x < n; x++) o[y * n + x] = a[r + Math.floor(x / k)]; }
}

export const lodOf = (uv: N, n: number): N => lodFor(T.dFdx(uv), T.dFdy(uv), n);
export const lodFor = (dx: N, dy: N, n: number): N => T.log2(max(max(T.length(dx), T.length(dy)).mul(n), 1));

export function packLayers(t: Texels, tiles: NoiseTile[], make: (data: Uint8Array, layers: number) => THREE.DataArrayTexture) {
  const n = t.N, sz = n * n * 4, L = t.layers;
  const shift = 2 * L + tiles.length <= LAYERS_MAX ? L : 0, first = L + shift;
  const all = new Uint8Array(sz * (first + tiles.length));
  all.set(t.alb);
  if (shift) all.set(t.det, sz * L);
  t.alb = all.subarray(0, t.alb.length);
  if (shift) t.det = all.subarray(sz * L, sz * L + t.det.length);
  tiles.forEach((x, i) => spread(x, n / x.n, all, (first + i) * sz));
  const surfaces = make(all, first + tiles.length);
  surfaces.name = 'buildings.surfaces';
  const noise = tiles.map((x, i): NoiseAt => {
    const bias = Math.log2(n / x.n);
    return (uv, level) => texture(surfaces, uv).depth(int(first + i)).level(max(float(level), 0).add(bias));
  });
  return { surfaces, detail: shift ? surfaces : make(t.det, L), shift, noise };
}

export interface Rows { data: Float32Array; count: number; rows: number }
export interface Shelved {   read(s: N, i: number): N;   flush(): void }

export class Shelf {
  private tex: THREE.DataTexture;
  private data: Float32Array;
  private width: number;
  private next: number;
  private top: number;
  private changed: (from: number, to: number) => void;
  constructor(tex: THREE.DataTexture, top: number, changed: (from: number, to: number) => void) {
    this.tex = tex; this.data = tex.image.data as Float32Array; this.width = tex.image.width; this.top = this.next = top; this.changed = changed;
  }
  clear() { this.next = this.top; }
  add(r: Rows): Shelved {
    const { width, data } = this, W = 256, per = width / W, at = this.next, n = Math.min(r.count, W);
    const end = (this.next += Math.ceil(r.rows / per));
    if (this.next > this.tex.image.height) throw new Error('buildings: no room left for lookup rows');
    const flush = () => {
      for (let i = 0; i < r.rows; i++) data.set(r.data.subarray(i * r.count * 4, (i * r.count + n) * 4), ((at + Math.floor(i / per)) * width + (i % per) * W) * 4);
      this.changed(at, end);
    };
    flush();
    return { flush, read: (s, i) => textureLoad(this.tex, (i % per) ? ivec2(s.add(int((i % per) * W)), at + Math.floor(i / per)) : ivec2(s, at + Math.floor(i / per))) };
  }
}

export function layerArray(data: Uint8Array, n: number, layers: number, aniso: number, name: string) {
  const t = new THREE.DataArrayTexture(data, n, n, layers);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.anisotropy = aniso; t.name = name; t.needsUpdate = true;
  return t;
}

export function putLayer(r: THREE.WebGPURenderer, to: THREE.Texture, px: Uint8Array, n: number, i: number) {
  const src = new THREE.DataTexture(px, n, n);
  src.needsUpdate = true;
  r.copyTextureToTexture(src, to, null, new THREE.Vector3(0, 0, i));
  src.dispose();
}

type GpuTex = { width: number };
interface Gpu {
  isWebGPUBackend?: boolean;
  get(t: THREE.Texture): { texture?: GpuTex; mipmapLayers?: Set<number> };
  device?: {
    queue: { writeTexture(to: object, data: Uint8Array, layout: object, size: object): void; submit(l: unknown[]): void };
    createCommandEncoder(): { copyTextureToTexture(a: object, b: object, size: number[]): void; finish(): unknown };
  };
}

export class Pool {
  readonly n: number;
  readonly fixed: number;
  readonly node: N;
  tex: THREE.DataArrayTexture;
  private data: Uint8Array | null;
  private gpu: Gpu | null;
  private r: THREE.WebGPURenderer;
  private aniso: number;

  constructor(r: THREE.WebGPURenderer, n: number, fixed: number, aniso: number) {
    this.r = r; this.n = n; this.fixed = fixed; this.aniso = aniso;
    const b = r.backend as unknown as Gpu | undefined;
    this.gpu = b?.isWebGPUBackend && b.device && fixed ? b : null;
    this.data = this.gpu ? null : new Uint8Array(n * n * 4 * fixed);
    this.tex = this.data ? this.make(this.data, fixed) : this.store(fixed);
    this.node = texture(this.tex);
    this.node.mergeable = false;
  }

  private make(d: Uint8Array, k: number) { return layerArray(d, this.n, k, this.aniso, `buildings.pool${this.n}`); }
  private store(k: number) { const t = this.make(new Uint8Array(0), k); t.source.dataReady = false; this.r.initTexture(t); return t; }
  private get size() { return this.n * this.n * 4; }
  private get grown() { return this.tex.image.depth > this.fixed; }

  private moved(k: number) {
    const gpu = this.gpu!, dev = gpu.device!, t = this.store(k);
    this.r.initTexture(this.tex);
    const from = gpu.get(this.tex).texture, to = gpu.get(t).texture, enc = dev.createCommandEncoder();
    if (from && to) for (let l = 0, s = this.n; s >= 1; l++, s >>= 1) enc.copyTextureToTexture({ texture: from, mipLevel: l }, { texture: to, mipLevel: l }, [s, s, this.fixed]);
    dev.queue.submit([enc.finish()]);
    return t;
  }

  put(i: number, px: Uint8Array) {
    if (!this.data) {
      this.r.initTexture(this.tex);
      const held = this.gpu!.get(this.tex), n = this.n;
      if (!held.texture) return;
      this.gpu!.device!.queue.writeTexture({ texture: held.texture, mipLevel: 0, origin: { x: 0, y: 0, z: i } }, px, { offset: 0, bytesPerRow: n * 4, rowsPerImage: n }, { width: n, height: n, depthOrArrayLayers: 1 });
      (held.mipmapLayers ??= new Set()).add(i);
      this.tex.mipmapsAutoUpdate = true; this.tex.needsUpdate = true;
      return;
    }
    this.data.set(px, i * this.size);
    if (this.grown) putLayer(this.r, this.tex, px, this.n, i);
    else { this.tex.addLayerUpdate(i); this.tex.needsUpdate = true; }
  }

  grow(k: number): THREE.DataArrayTexture {
    if (this.grown) return this.tex;
    if (!this.data) { const t = this.moved(this.fixed + k); this.swap(t); return t; }
    const t = this.make(new Uint8Array(4), this.fixed + k);
    t.source.dataReady = false;
    this.r.initTexture(t);
    t.mipmapsAutoUpdate = false;
    for (let i = 0; i < this.fixed; i++) {
      t.mipmapsAutoUpdate = i === this.fixed - 1;
      putLayer(this.r, t, this.data.subarray(i * this.size, (i + 1) * this.size), this.n, i);
    }
    this.swap(t);
    return t;
  }

  shrink() { if (this.grown) this.swap(this.data ? this.make(this.data, this.fixed) : this.moved(this.fixed)); }

  private swap(t: THREE.DataArrayTexture) { const old = this.tex; this.tex = t; this.node.value = t; old.dispose(); }
}

export interface Masks { n: number; layers: number; data: Uint8Array; host(at: (i: number, uv: N, dx: N, dy: N) => N): void }
