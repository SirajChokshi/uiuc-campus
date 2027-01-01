
import type * as THREE from 'three/webgpu';
import type { Bytes } from '../../../core/memcap/index.ts';


type Any = any;

const CODED = 0.4;

const stored = (o: Any, k: string): Any => (o ? Object.getOwnPropertyDescriptor(o, k)?.value : undefined);
const bitmap = (d: Any) => (typeof ImageBitmap !== 'undefined' ? d instanceof ImageBitmap : typeof d.close === 'function');
const canvas = (d: Any) => (typeof HTMLCanvasElement !== 'undefined' && d instanceof HTMLCanvasElement) || (typeof OffscreenCanvas !== 'undefined' && d instanceof OffscreenCanvas);

export class Tally implements Bytes {
  cpu = 0; gpu = 0;
  private seen = new Set<object>();
  private map: { get(o: object): { size?: number } | undefined } | undefined;

  constructor(renderer?: unknown) { this.map = (renderer as Any)?.info?.memoryMap; }

  private first(o: object | null | undefined): boolean {
    if (!o || this.seen.has(o)) return false;
    this.seen.add(o);
    return true;
  }
  private onGpu(o: object) { const n = this.map?.get(o)?.size ?? 0; this.gpu += n; return n; }

  array(a: ArrayBufferView | ArrayBuffer | null | undefined) {
    if (!a) return this;
    const b = ArrayBuffer.isView(a) ? a.buffer : a;
    if (this.first(b)) this.cpu += b.byteLength;
    return this;
  }

  attribute(a: Any) {
    if (!a) return this;
    const h = a.data ?? a;
    if (!this.first(h)) return this;
    this.onGpu(h);
    const d = Object.getOwnPropertyDescriptor(h, 'array');
    if (d?.value) this.array(d.value);
    else if (d?.get) this.cpu += (h.count ?? 0) * (h.stride ?? h.itemSize ?? 0) * 4 * CODED;
    return this;
  }

  geometry(g: THREE.BufferGeometry | null | undefined) {
    if (!g || !this.first(g)) return this;
    for (const k in g.attributes) this.attribute(g.attributes[k]);
    this.attribute(g.index);
    return this;
  }

  texture(t: THREE.Texture | null | undefined) {
    const x = t as Any;
    if (!x?.isTexture || !this.first(x)) return this;
    this.onGpu(x);
    if (x.isRenderTargetTexture || x.isDepthTexture || x.renderTarget) return this;
    const mips = stored(x, 'mipmaps');
    if (Array.isArray(mips) && mips.length) {
      for (const m of mips) { const d = stored(m, 'data'); if (d && ArrayBuffer.isView(d)) this.array(d); }
      return this;
    }
    const img = x.source?.data;
    if (!img || typeof img !== 'object') return this;
    const d = Object.getOwnPropertyDescriptor(img, 'data');
    if (d) { if (d.value && ArrayBuffer.isView(d.value)) this.array(d.value); return this; }
    if (img.width > 0 && img.height > 0 && (bitmap(img) || canvas(img)) && this.first(img)) this.cpu += img.width * img.height * 4;
    return this;
  }

  material(m: THREE.Material | THREE.Material[] | null | undefined) {
    if (Array.isArray(m)) { for (const q of m) this.material(q); return this; }
    if (!m || !this.first(m)) return this;
    const o = m as Any;
    for (const k in o) {
      if (k === 'userData' || k === '_listeners') continue;
      const v = o[k];
      if (v !== null && typeof v === 'object' && v.isTexture === true) this.texture(v);
    }
    return this;
  }

  object(root: THREE.Object3D | null | undefined) {
    root?.traverse((o) => {
      const m = o as THREE.InstancedMesh;
      if (!m.geometry) return;
      this.geometry(m.geometry);
      if (m.isInstancedMesh) { this.attribute(m.instanceMatrix); this.attribute(m.instanceColor); }
      this.material(m.material);
    });
    return this;
  }
}

export class Kept {
  private at = -Infinity;
  private of: unknown = null;
  private now: Bytes = { cpu: 0, gpu: 0 };
  private every: number;
  constructor(every = 3000) { this.every = every; }

  get(of: unknown, take: () => Bytes): Bytes {
    const t = performance.now();
    if (of !== this.of || t - this.at > this.every) { this.of = of; this.at = t; const b = take(); this.now = { cpu: b.cpu, gpu: b.gpu }; }
    return this.now;
  }
  drop() { this.of = null; this.at = -Infinity; this.now = { cpu: 0, gpu: 0 }; }
}
