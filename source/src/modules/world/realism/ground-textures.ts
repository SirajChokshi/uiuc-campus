import * as THREE from 'three/webgpu';
import type { AssetEntry, Assets } from '../../../core/assets.ts';
import { Watch, after, retryDelay } from '../../../core/texture-retry.ts';
import type { Quality } from '../../../core/types.ts';
import { layerWriter } from '../sparse-layers.ts';
import type { MaterialsService } from '../../materials/api.ts';
import { run, type PackJob, type Packed } from './ground-pack.ts';

export interface SliceSpec {
  id: string;
  key?: string;
  match?: boolean;
  asset?: string;
  depth: number;
  flatten?: number;
}

export const SLICES: SliceSpec[] = [
  { id: 'grass', key: 'grass', match: true, depth: 0.02 },
  { id: 'asphalt', key: 'asphalt', depth: 0.008 },
  { id: 'concrete', key: 'concrete', depth: 0.005, flatten: 0.6 },
  { id: 'grass_patchy', asset: 'mat_grass_dry', depth: 0.02, flatten: 0.6 },
  { id: 'pavers', key: 'pavers', depth: 0.012, flatten: 0.6 },
  { id: 'dirt', key: 'dirt', depth: 0.02, flatten: 0.7 },
  { id: 'street_brick', depth: 0.012 },
  { id: 'pavers_grey', depth: 0.01 },
  { id: 'gravel', key: 'gravel', depth: 0.018 },
  { id: 'mulch', key: 'mulch', depth: 0.025 },
  { id: 'sand', key: 'sand', depth: 0.01 },
];

export interface Slice { index: number; spec: SliceSpec; entry: AssetEntry; own: boolean; tile: [number, number]; depth: number; mean: THREE.Color; state: 'idle' | 'loading' | 'ready' | 'failed';   misses?: number }

export function pick(spec: SliceSpec, assets: Assets, lib: MaterialsService): { entry: AssetEntry; own: boolean } | null {
  const tagged = assets.find('materials').filter((e) => e.extra?.ground_layer === spec.id && e.maps?.basecolor);
  if (tagged.length) return { entry: tagged[tagged.length - 1], own: true };
  const id = spec.key ? lib.info?.(spec.key)?.asset : spec.asset;
  const e = id ? assets.get(id) : undefined;
  return e?.maps?.basecolor ? { entry: e, own: false } : null;
}

function mapsFor(e: AssetEntry, n: number) {
  const l = (e.lods ?? []).filter((q) => q.maps?.basecolor && q.resolution).sort((p, q) => p.resolution! - q.resolution!);
  return (l.find((q) => q.resolution! >= n) ?? l[l.length - 1])?.maps ?? e.maps!;
}

export const canCompress = (r: THREE.WebGPURenderer) => {
  const b = r.backend as { isWebGPUBackend?: boolean; extensions?: { has(n: string): boolean } };
  return b.isWebGPUBackend ? r.hasFeature('texture-compression-bc') : r.hasFeature('texture-compression-s3tc') && !!b.extensions?.has('WEBGL_compressed_texture_s3tc_srgb');
};

export const sizeFor = (q: Quality, bc3: boolean) => (bc3 ? (q === 'medium' ? 512 : 1024) : q === 'ultra' ? 1024 : q === 'high' ? 512 : 256);

type Layered = THREE.CompressedArrayTexture | THREE.DataArrayTexture;

export class Scans {
  slices: Slice[];
  size: number; bc3: boolean;
  tex: Layered;
  bytes: number;
  loaded = 0;
  onSlice: (s: Slice) => void = () => {};
  private queue: Slice[] = [];
  private lanes = 0;
  private watch = new Watch();
  private put: (i: number, levels: Uint8Array[]) => void;
  private assets: Assets; private lib: MaterialsService;

  constructor(assets: Assets, lib: MaterialsService, q: Quality, bc3: boolean, aniso: number) {
    this.assets = assets; this.lib = lib; this.bc3 = bc3; this.size = sizeFor(q, bc3);
    this.slices = [];
    for (const spec of SLICES) {
      const f = pick(spec, assets, lib);
      if (!f) continue;
      const x = f.entry.extra ?? {}, t = f.entry.scale?.tile_size_m;
      this.slices.push({
        index: this.slices.length, spec, entry: f.entry, own: f.own, state: 'idle',
        tile: t?.[0] ? [t[0], t[1] || t[0]] : [2, 2],
        depth: f.own && typeof x.height_depth_m === 'number' ? x.height_depth_m : spec.depth,
        mean: new THREE.Color(typeof x.avg_color === 'string' ? x.avg_color : '#808080'),
      });
    }
    const count = this.slices.length * 2, n = this.size;
    let bytes = 0, t: Layered;
    if (bc3) {
      const mips = [];
      for (let s = n; s >= 1; s >>= 1) { const len = Math.max(1, s >> 2) ** 2 * 16 * count; bytes += len; mips.push({ data: new Uint8Array(len), width: s, height: s }); }
      t = new THREE.CompressedArrayTexture(mips as unknown as { data: Uint8Array<ArrayBuffer>; width: number; height: number }[], n, n, count, THREE.RGBA_S3TC_DXT5_Format, THREE.UnsignedByteType);
      t.generateMipmaps = false;
    } else { t = new THREE.DataArrayTexture(new Uint8Array(n * n * 4 * count), n, n, count); t.generateMipmaps = true; bytes += (n * n * 16 * count) / 3; }
    Object.assign(t, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: aniso });
    t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    this.tex = t;
    this.bytes = bytes;
    this.put = layerWriter<Uint8Array>(t, (i, levels) => this.store(i, levels));
  }

  get busy() { return this.lanes > 0; }
  get(id: string) { const s = this.slices.find((q) => q.spec.id === id); return s?.state === 'ready' ? s : undefined; }

  private store(i: number, levels: Uint8Array[]) {
    const t = this.tex;
    if (this.bc3) levels.forEach((d, k) => ((t.mipmaps[k] as { data: Uint8Array }).data.set(d, i * d.length)));
    else ((t.image as { data: Uint8Array }).data.set(levels[0], i * levels[0].length));
    t.addLayerUpdate(i); t.needsUpdate = true;
  }

  want(id: string) {
    const s = this.slices.find((q) => q.spec.id === id);
    if (!s || s.state !== 'idle') return;
    s.state = 'loading'; this.queue.push(s);
    this.queue.sort((p, q) => p.index - q.index);
    if (this.lanes < 3) void this.lane();
  }

  private async fetch(p: string | undefined) {
    if (!p) return undefined;
    const r = await this.assets.fetch(p);
    if (!r.ok) { if (r.status === 404) return undefined; throw new Error(`${p}: ${r.status}`); }
    const b = await r.arrayBuffer(); this.loaded += b.byteLength; return b;
  }

  private async lane() {
    this.lanes++;
    await Promise.resolve();
    let w: Worker | null = null;
    try { w = new Worker(new URL('./ground-worker.ts', import.meta.url), { type: 'module' }); } catch {   }
    const pack = (id: number, job: PackJob) => (w ? new Promise<Packed>((ok, no) => {
      w!.onmessage = (e) => { if (e.data.id !== undefined && e.data.id !== id) return; if (e.data.err) no(new Error(e.data.err)); else ok(e.data.p); };
      w!.onerror = (e) => { e.preventDefault(); w?.terminate(); w = null; run(job).then(ok, no); };
      w!.postMessage({ id, job });
    }) : run(job));
    for (let s = this.queue.shift(); s; s = this.queue.shift()) {
      const slice = s;
      try {
        const m = mapsFor(s.entry, this.size), blue = s.entry.extra?.orm_blue === 'height';
        const p = await this.watch.guard((async () => {
          const [color, normal, orm, height] = await Promise.all([m.basecolor, m.normal, m.orm, blue ? undefined : m.height].map((p) => this.fetch(p)));
          if (!color) throw new Error(`missing ${m.basecolor}`);
          const want = slice.spec.match && slice.spec.key ? this.lib.info(slice.spec.key).color : null;
          return pack(slice.index, { size: this.size, bc3: this.bc3, color, normal, orm, height, blueHeight: blue, target: want ? [want.r, want.g, want.b] : undefined, flatten: slice.own ? 0 : slice.spec.flatten });
        })(), m.basecolor);
        this.put(s.index, p.color); this.put(s.index + this.slices.length, p.relief);
        s.mean.setRGB(...p.mean); s.state = 'ready';
        this.onSlice(s);
      } catch (err) {
        s.state = 'failed'; console.warn(`[world] ground scan ${s.entry.id}`, err);
        if (String((err as Error)?.message).startsWith('missing ')) continue;
        after(retryDelay((s.misses = (s.misses ?? 0) + 1) - 1), () => { slice.state = 'idle'; this.want(slice.spec.id); });
      }
    }
    (w as Worker | null)?.terminate();
    this.lanes--;
  }
}
