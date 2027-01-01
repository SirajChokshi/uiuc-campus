
import * as THREE from 'three/webgpu';
import { isBlocks } from '../slim/compress-share.ts';

type Any = any;

export interface Footprint { bytes: number; cpu: number; gpu: number; peak: number }

const clean = (n: number | undefined) => (n !== undefined && Number.isFinite(n) && n > 0 ? Math.round(n) : 0);

export function footprint(cpu: number, gpu: number, peak = 0): Footprint {
  cpu = clean(cpu); gpu = clean(gpu);
  return { bytes: cpu + gpu, cpu, gpu, peak: Math.max(cpu + gpu, clean(peak)) };
}

export const BLOCK_TEXEL = 4 / 3, PLAIN_TEXEL = 16 / 3;
const MESH = 3000, MATERIAL = 12000;

let renderer: Any = null;
export function measureOn(r: unknown) { renderer = r ?? null; }

type Tex = THREE.Texture & { isCompressedTexture?: boolean; isDataTexture?: boolean; isVideoTexture?: boolean };
type Img = { width?: number; height?: number; depth?: number; data?: ArrayBufferView | null; close?: unknown; getContext?: unknown };

const mipped = (t: Tex) => t.generateMipmaps && t.minFilter !== THREE.NearestFilter && t.minFilter !== THREE.LinearFilter;
const level = (w: number, h: number, t: Tex) => { try { return THREE.TextureUtils.getByteLength(w, h, t.format, t.type); } catch { return w * h * 4; } };

export class Tally {
  cpu = 0; gpu = 0;
  private bufs = new Set<ArrayBufferLike>();
  private seen = new Set<object>();

  private first(o: object) { if (this.seen.has(o)) return false; this.seen.add(o); return true; }

  array(a: ArrayBufferView | null | undefined) {
    if (!a || !ArrayBuffer.isView(a) || this.bufs.has(a.buffer)) return;
    this.bufs.add(a.buffer); this.cpu += a.buffer.byteLength;
  }

  private attr(a: Any) {
    const arr = a?.array as ArrayBufferView | undefined;
    if (!arr || !this.first(a.data ?? a)) return;
    this.gpu += arr.byteLength;
    this.array(arr);
  }

  texture(t: Tex | null | undefined) {
    if (!t?.isTexture || !this.first(t) || t.isVideoTexture) return;
    const img = (Array.isArray(t.image) ? t.image[0] : t.image) as Img | null | undefined;
    if (!img?.width || !img.height) return;
    const { width: w, height: h } = img, layers = (img.depth ?? 1) * (Array.isArray(t.image) ? t.image.length : 1);
    const first = this.first(t.source ?? img);
    const be = renderer?.backend, webgpu = be ? be.isWebGPUBackend === true : true;
    if (t.isCompressedTexture && t.mipmaps?.length) {
      for (const m of t.mipmaps as { data?: ArrayBufferView | null; width: number; height: number }[]) {
        const kept = m.data?.byteLength ?? 0;
        this.gpu += kept || level(m.width, m.height, t) * layers;
        if (first && !webgpu) this.cpu += kept;
      }
      return;
    }
    if (t.isDataTexture || img.data) {
      const n = img.data?.byteLength || level(w, h, t) * layers;
      this.gpu += mipped(t) ? (n * 4) / 3 : n;
      if (first) this.cpu += n;
      return;
    }
    const on = be?.isWebGPUBackend && be.has?.(t) ? be.get(t).texture : null, px = w * h * layers;
    this.gpu += px * (on && isBlocks(on) ? BLOCK_TEXEL : mipped(t) ? PLAIN_TEXEL : 4);
    if (first && (on || !webgpu) && (typeof img.close === 'function' || typeof img.getContext === 'function')) this.cpu += px * 4;
  }

  private material(m: Any) {
    if (!m || !this.first(m)) return;
    this.cpu += MATERIAL;
    for (const k in m) { const v = m[k]; if (v !== null && typeof v === 'object' && v.isTexture === true) this.texture(v); }
  }

  tree(root: THREE.Object3D) {
    root.traverse((o) => {
      const m = o as Any, g = m.geometry;
      if (g?.attributes && this.first(g)) {
        this.cpu += MESH;
        this.attr(g.index);
        for (const k in g.attributes) this.attr(g.attributes[k]);
      }
      if (m.instanceMatrix) { this.attr(m.instanceMatrix); this.attr(m.instanceColor); }
      if (Array.isArray(m.material)) for (const x of m.material) this.material(x); else this.material(m.material);
    });
    return this;
  }

  done() { return footprint(this.cpu, this.gpu); }
}

export function measureTree(root: THREE.Object3D, more?: Iterable<THREE.Texture>): Footprint {
  const t = new Tally().tree(root);
  if (more) for (const x of more) t.texture(x);
  return t.done();
}
