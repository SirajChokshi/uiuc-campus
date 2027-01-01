
import * as THREE from 'three/webgpu';
import type { LateImage } from '../../core/late-image.ts';
import { isResting, lateImage, withPixels } from '../../core/shared-images.ts';
import type { Quality } from '../../core/types.ts';
import type { Codec, Mip } from './blocks.ts';
import { Lean } from './lean.ts';
import { shareTwins } from './twins.ts';
import { overlap } from './blur/heroview-overlap.ts';
import { Fuse, Health, PATIENCE, bounded, unlink } from './blur/patience.ts';
import { noteTrim, surplus, tail, type Sight } from './slim/texpath-mips.ts';
import { canReside, evict, reside, residentMB } from './resident.ts';

type Role = 'color' | 'normal' | 'data' | 'ao';
const ROLE: Record<string, Role> = { map: 'color', emissiveMap: 'color', normalMap: 'normal', roughnessMap: 'data', metalnessMap: 'data', aoMap: 'data' };

type Caps = Record<Role, [number, number]>;
const PACKED: Record<Quality, Caps> = {
  low: { color: [512, 256], normal: [512, 256], data: [256, 256], ao: [512, 256] },
  medium: { color: [1024, 512], normal: [1024, 512], data: [512, 256], ao: [1024, 512] },
  high: { color: [2048, 512], normal: [2048, 512], data: [512, 256], ao: [2048, 512] },
  ultra: { color: [4096, 1024], normal: [4096, 1024], data: [1024, 512], ao: [4096, 1024] },
};
const PLAIN: Record<Quality, Caps> = {
  low: { color: [512, 256], normal: [256, 256], data: [256, 128], ao: [512, 256] },
  medium: { color: [512, 512], normal: [512, 256], data: [256, 256], ao: [1024, 256] },
  high: { color: [1024, 512], normal: [512, 256], data: [512, 256], ao: [1024, 512] },
  ultra: { color: [2048, 1024], normal: [1024, 512], data: [512, 512], ao: [2048, 512] },
};
const FORMAT: Record<Codec, number> = { bc1: THREE.RGB_S3TC_DXT1_Format, bc4: THREE.RED_RGTC1_Format, bc3: THREE.RGBA_S3TC_DXT5_Format, bc5: THREE.RED_GREEN_RGTC2_Format, r8: THREE.RedFormat, rgba8: THREE.RGBAFormat };

export const singleMB = (t: THREE.Texture) => residentMB(t) ?? ((t as THREE.DataTexture).isDataTexture && t.mipmaps?.length ? (t.mipmaps as unknown as Mip[]).reduce((a, m) => a + m.data.byteLength, 0) / 1048576 : undefined);

const LOADER: Record<Quality, number> = { low: 512, medium: 1024, high: 2048, ultra: 4096 };
const MIX: [Role, number, number][][] = [
  [['color', 2048, 0.44], ['color', 1024, 0.26], ['normal', 2048, 0.15], ['normal', 1024, 0.1], ['data', 512, 0.05]],
  [['color', 1024, 0.7], ['color', 512, 0.22], ['normal', 512, 0.07], ['data', 512, 0.01]],
  [['color', 512, 0.9], ['color', 128, 0.1]],
];
const SHARED_MIX: [Role, number, number][][] = [
  [['color', 1024, 0.45], ['normal', 1024, 0.4], ['data', 512, 0.15]],
  [['color', 512, 0.65], ['color', 1024, 0.18], ['normal', 1024, 0.12], ['data', 512, 0.05]],
];
const BYTES = { bc1: 2 / 3, bc5: 4 / 3, plain: 16 / 3 };

export function fit(w: number, h: number, cap: number): [number, number] {
  while (w * h > cap * cap * 1.1 && w > 4 && h > 4) { w >>= 1; h >>= 1; }
  return [w, h];
}

export function codecs(r: THREE.WebGPURenderer): { bc1: boolean; bc5: boolean } {
  const b = r.backend as { isWebGPUBackend?: boolean; extensions?: { has(n: string): boolean } } | undefined;
  if (!b || typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') return { bc1: false, bc5: false };
  if (b.isWebGPUBackend) { const on = r.hasFeature('texture-compression-bc'); return { bc1: on, bc5: on }; }
  return { bc1: !!b.extensions?.has('WEBGL_compressed_texture_s3tc') && !!b.extensions?.has('WEBGL_compressed_texture_s3tc_srgb'), bc5: !!b.extensions?.has('EXT_texture_compression_rgtc') };
}

type From = { image: ImageBitmap } | { late: LateImage; to: [number, number] };
type Packed = Mip[] | null | false;
const rescaled = (img: ImageBitmap, w: number, h: number) => (w === img.width && h === img.height ? img : createImageBitmap(img, { resizeWidth: w, resizeHeight: h, resizeQuality: 'high', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }));

interface Held { key: string; edge: number; made: Promise<THREE.Texture | null>; users: number }
interface Lane { w: Worker; jobs: Map<number, (m: Packed) => void>; fuse: Fuse }
const discard = (t: THREE.Texture) => { evict(t); if (t.image instanceof ImageBitmap) t.image.close(); };

const plainUse = (t: THREE.Texture) => t.rotation === 0 && t.offset.x === 0 && t.offset.y === 0 && t.repeat.x === 1 && t.repeat.y === 1;

export class Textures {
  private lean: Lean | null;
  private held = new WeakMap<object, Held[]>();
  private workers: Lane[] = [];
  private lanes: number;
  private next = 0;
  private idle: ReturnType<typeof setTimeout> | undefined;
  private health = new Health();
  private get broken() { return this.health.down; }
  private caps: Caps;
  private can: { bc1: boolean; bc5: boolean };
  private loaded: number;
  private gpu: THREE.WebGPURenderer | null;
  constructor(q: Quality, can: { bc1: boolean; bc5: boolean }, gpu?: THREE.WebGPURenderer) {
    this.gpu = canReside(gpu) ? gpu : null;
    this.can = can; this.caps = { ...((can.bc1 ? PACKED : PLAIN)[q] ?? PLAIN.high), ao: ((can.bc5 ? PACKED : PLAIN)[q] ?? PLAIN.high).ao };
    this.loaded = LOADER[q] ?? LOADER.high;
    this.lean = can.bc1 ? Lean.open(gpu) : null;
    this.lanes = Math.max(1, Math.min(3, ((typeof navigator !== 'undefined' && navigator.hardwareConcurrency) || 4) - 2));
  }

  scale(tier: number, far: boolean, shared = false) {
    let sum = 0;
    for (const [role, edge, share] of (shared && SHARED_MIX[tier]) || (MIX[tier] ?? MIX[2])) {
      const e = Math.min(edge, this.loaded), [w, h] = fit(e, e, this.caps[role][far ? 1 : 0]);
      const on = !this.health.never && w * h >= 256 * 256;
      const each = on && role === 'color' && this.can.bc1 ? BYTES.bc1 : on && role === 'normal' && this.can.bc5 ? BYTES.bc5 : on && role === 'data' && this.lean ? BYTES.bc5 : BYTES.plain;
      sum += (share * (w * h) * each) / (edge * edge * BYTES.plain);
    }
    return sum;
  }

  private pack(from: From, codec: Codec, srgb: boolean, cut = 0, skip = 0): Promise<Packed> {
    if (this.broken) { this.health.lost++; return Promise.resolve(null); }
    clearTimeout(this.idle);
    let lane = this.workers.reduce<(typeof this.workers)[number] | undefined>((a, l) => (!a || l.jobs.size < a.jobs.size ? l : a), undefined);
    if (!lane || (lane.jobs.size && this.workers.length < this.lanes)) {
      try {
        const l: Lane = { w: new Worker(new URL('./pack-worker.ts', import.meta.url), { type: 'module' }), jobs: new Map<number, (m: Packed) => void>(), fuse: new Fuse(PATIENCE.worker, () => this.lose(l)) };
        l.w.onmessage = (e: MessageEvent<{ id: number; mips?: Mip[] | null; err?: string }>) => {
          if (e.data.err) this.health.bad(); else this.health.good();
          l.jobs.get(e.data.id)?.(e.data.mips === undefined && !e.data.err ? false : e.data.mips ?? null); l.jobs.delete(e.data.id);
          l.fuse.off(); if (l.jobs.size) l.fuse.arm();
          clearTimeout(this.idle);
          this.idle = setTimeout(() => this.stop(), 15000);
        };
        l.w.onerror = (e) => { e.preventDefault(); this.lose(l); };
        this.workers.push(l); lane = l;
      } catch { this.health.bad(); return Promise.resolve(null); }
    }
    const id = this.next++, l = lane;
    return new Promise((done) => {
      l.jobs.set(id, done); l.fuse.arm();
      try { l.w.postMessage({ id, ...from, codec, srgb, cut, skip }); } catch { l.jobs.delete(id); if (!l.jobs.size) l.fuse.off(); done(null); }
    });
  }
  private lose(l: Lane) {
    if (!this.workers.includes(l)) return;
    this.health.bad();
    unlink(this.workers, l);
    l.fuse.off(); l.w.terminate();
    for (const f of l.jobs.values()) f(null);
    l.jobs.clear();
  }
  private stop(now = false) {
    if (!now && this.workers.some((l) => l.jobs.size)) return;
    for (const l of this.workers) { l.fuse.off(); l.w.terminate(); for (const f of l.jobs.values()) f(null); l.jobs.clear(); }
    this.workers = [];
  }

  private async make(t: THREE.Texture, img: ImageBitmap, w: number, h: number, codec: Codec | null, cut = 0, drop = 0): Promise<THREE.Texture | null> {
    const big = w * h >= 256 * 256 && ((w % 4 === 0 && h % 4 === 0 && img.width % 4 === 0 && img.height % 4 === 0) || codec === 'r8');
    if (codec === 'bc4' && !big) codec = 'r8';
    if (codec === 'bc3' && !big) codec = 'rgba8';
    const raw = codec === 'r8' || codec === 'rgba8', srgb = t.colorSpace === THREE.SRGBColorSpace;
    const src = t.source, same = w === img.width && h === img.height;
    const resize = async () => (same ? img : withPixels(src, img, (px) => rescaled(px, w, h)));
    const packs = !!codec && (big || raw);
    const skip = cut > 0 ? Math.round(Math.log2(img.width / w)) : 0, [tw, th] = cut > 0 ? [img.width, img.height] : [w, h];
    const late = packs && !this.broken ? lateImage(src) : undefined;
    let mips: Packed = late ? await this.pack({ late, to: [tw, th] }, codec!, srgb, cut, skip) : false;
    const sized = mips !== false || cut > 0 ? img : await resize();
    let out: THREE.Texture | null = null;
    if (codec && packs) {
      if (mips === false) mips = await (sized === img ? withPixels(src, img, (image) => this.pack({ image }, codec!, srgb, cut, skip)) : this.pack({ image: sized }, codec!, srgb, cut, skip));
      if (mips) {
        if (sized !== img) sized.close();
        const kept = tail(mips, drop), trimmed = kept !== mips;
        mips = kept;
        if (raw) { out = new THREE.DataTexture(mips[0].data as Uint8Array<ArrayBuffer>, mips[0].width, mips[0].height, FORMAT[codec] as THREE.PixelFormat, THREE.UnsignedByteType); out.mipmaps = mips as unknown as THREE.CompressedTextureMipmap[]; out.unpackAlignment = 1; }
        else out = new THREE.CompressedTexture(mips as THREE.CompressedTextureMipmap[], trimmed ? mips[0].width : w, trimmed ? mips[0].height : h, FORMAT[codec] as THREE.CompressedPixelFormat, THREE.UnsignedByteType);
        if (trimmed) noteTrim(out, w, h);
        out.generateMipmaps = false; out.minFilter = THREE.LinearMipmapLinearFilter; out.magFilter = THREE.LinearFilter;
      }
    }
    if (!out) {
      const fitImg = sized === img ? await resize() : sized;
      if (fitImg === img) return null;
      out = new THREE.Texture(fitImg); out.minFilter = t.minFilter; out.magFilter = t.magFilter;
    }
    out.flipY = false; out.wrapS = t.wrapS; out.wrapT = t.wrapT; out.colorSpace = t.colorSpace; out.channel = t.channel; out.name = t.name;
    out.needsUpdate = true;
    if (this.gpu && out.mipmaps.length) reside(this.gpu, out, out.mipmaps as unknown as Mip[]);
    return out;
  }

  async dress(mats: Iterable<THREE.Material>, far: boolean, sharp?: RegExp, sight?: Sight): Promise<() => void> {
    if (typeof ImageBitmap === 'undefined') return () => {};
    const use = new Map<object, { role: Role | null; t: THREE.Texture; alpha: boolean; ao: boolean; cut: number; near?: boolean; at: [Record<string, unknown>, string][] }>();
    for (const m of mats as Iterable<THREE.MeshStandardMaterial>) for (const [slot, v] of Object.entries(m)) {
      const t = v as THREE.Texture | null;
      if (!t?.isTexture || (t as THREE.CompressedTexture).isCompressedTexture || !(t.image instanceof ImageBitmap || isResting(t.source)) || !(t.image as ImageBitmap).width) continue;
      const role = ROLE[slot] ?? null, u = use.get(t.source) ?? { role, t, alpha: false, ao: true, cut: 0, at: [] };
      if (slot !== 'aoMap') u.ao = false;
      if (sharp?.test(m.name)) u.near = true;
      use.set(t.source, u);
      if (role !== u.role || !plainUse(t) || t.flipY || t.wrapS !== u.t.wrapS || t.wrapT !== u.t.wrapT || t.channel !== u.t.channel || t.colorSpace !== u.t.colorSpace) u.role = null;
      if (slot === 'map' && (m.transparent || m.alphaTest > 0 || m.alphaHash)) u.alpha = true;
      if (slot === 'map' && m.alphaTest > 0 && (m as THREE.Material & { leaf?: unknown }).leaf) u.cut = m.alphaTest;
      u.at.push([m as unknown as Record<string, unknown>, slot]);
    }
    const mine: [object, Held][] = [];
    const fitting = Promise.all([...use].map(async ([src, u]) => {
      if (!u.role) return;
      const can = !this.broken && typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined', lone = u.ao && can, cut = can ? u.cut : 0;
      const img = u.t.image as ImageBitmap, [w, h] = fit(img.width, img.height, this.caps[lone ? 'ao' : u.role][far && !u.near ? 1 : 0]);
      const codec: Codec | null = lone ? (this.can.bc5 ? 'bc4' : 'r8') : cut ? (this.can.bc1 ? 'bc3' : 'rgba8') : u.alpha ? null : u.role === 'color' && this.can.bc1 ? 'bc1' : u.role === 'normal' && this.can.bc5 ? 'bc5' : null;
      const packs = !!codec && codec !== 'r8' && codec !== 'rgba8' && !cut && w * h >= 256 * 256 && w % 4 === 0 && h % 4 === 0 && img.width % 4 === 0 && img.height % 4 === 0;
      const drop = sight && packs && !u.near ? surplus(w, h, sight(src)) : 0;
      const key = `${codec}|${cut}|${u.t.wrapS}|${u.t.wrapT}|${u.t.channel}|${u.t.colorSpace}`, edge = (w * h) / 4 ** drop;
      const list = this.held.get(src) ?? [];
      this.held.set(src, list);
      let e = list.find((x) => x.key === key && x.edge >= edge);
      if (!e) {
        if (!codec && w === img.width) return;
        const lost = this.health.lost;
        let made = this.make(u.t, img, w, h, codec, cut, drop).catch(() => null);
        if (codec) made = made.then((t) => { if (this.health.lost !== lost && !t?.mipmaps.length) unlink(list, fresh); return t; });
        const fresh: Held = (e = { key, edge, users: 0, made: bounded(made, this.health, () => unlink(list, fresh), discard) });
        list.push(e);
      }
      e.users++; mine.push([src, e]);
      const t = await e.made;
      if (t) for (const [m, slot] of u.at) m[slot] = t;
    }));
    const unpack = await overlap(this.lean, mats, fitting, mine.map(([src]) => src), sight);
    const untwin = shareTwins(mats);
    return () => {
      untwin();
      unpack?.();
      for (const [src, e] of mine.splice(0)) {
        if (--e.users > 0) continue;
        const list = this.held.get(src);
        if (list) { const i = list.indexOf(e); if (i >= 0) list.splice(i, 1); }
        void e.made.then((t) => { if (t) discard(t); });
      }
    };
  }
}
