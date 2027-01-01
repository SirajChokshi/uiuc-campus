import type * as THREE from 'three/webgpu';
import type { Bytes } from '../../../core/memcap/index.ts';

type Any = any;
type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute | null | undefined;

const CODED = 0.35;

export class Meter {
  private map: WeakMap<object, { size: number }> | null;
  private seen = new Set<object>();
  readonly sum: Bytes = { cpu: 0, gpu: 0 };

  constructor(renderer: unknown) {
    const m = (renderer as Any)?.info?.memoryMap;
    this.map = typeof m?.get === 'function' ? m : null;
  }

  begin(fresh = true) { if (fresh) this.seen.clear(); this.sum.cpu = this.sum.gpu = 0; return this; }
  take(): Bytes { return { cpu: this.sum.cpu, gpu: this.sum.gpu }; }

  gpu(o: object) { return this.map?.get(o)?.size ?? 0; }

  attr(a: Attr, cpu = true) {
    if (!a) return;
    const h: Any = (a as THREE.InterleavedBufferAttribute).data ?? a;
    if (this.seen.has(h)) return;
    this.seen.add(h);
    this.sum.gpu += this.gpu(h);
    if (cpu) this.sum.cpu += cpuOf(h);
  }

  geo(g: THREE.BufferGeometry | null | undefined, cpu = true) {
    if (!g) return;
    for (const k in g.attributes) this.attr(g.attributes[k], cpu);
    this.attr(g.index, cpu);
  }

  tex(t: THREE.Texture | null | undefined, cpu = true) {
    if (!t || this.seen.has(t)) return;
    this.seen.add(t);
    this.sum.gpu += this.gpu(t);
    const s = t.source;
    if (!cpu || !s || this.seen.has(s)) return;
    this.seen.add(s);
    this.sum.cpu += pixelsOf(Object.getOwnPropertyDescriptor(s, 'data')?.value);
  }
}

export function cpuOf(h: Any): number {
  const d = Object.getOwnPropertyDescriptor(h, 'array');
  if (!d) return 0;
  if ('value' in d) return d.value?.byteLength ?? 0;
  return (h.count ?? 0) * (h.stride ?? h.itemSize ?? 1) * 4 * CODED;
}

export function pixelsOf(p: Any): number {
  if (!p || typeof p !== 'object') return 0;
  if (typeof p.close === 'function' || typeof p.getContext === 'function') return (p.width || 0) * (p.height || 0) * 4;
  const d = Object.getOwnPropertyDescriptor(p, 'data')?.value;
  return ArrayBuffer.isView(d) ? d.byteLength : 0;
}
