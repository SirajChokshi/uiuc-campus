
import * as THREE from 'three/webgpu';
import type { Cut, Indices } from '../modules/characters/crowds/simplify.ts';

export const keepOn = !/(?:^|[?&])steadysped=0(?:&|$)/.test(globalThis.location?.search ?? '');

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
type Vertices = Omit<Cut, 'index'>;

export interface KeepAsk { keep?: number; kept?: number; index?: Indices }

const MOST = 4;

export class KeptVertices {
  private held = new Map<number, Vertices>();
  hold(id: number, { index: _, ...v }: Cut) {
    this.held.delete(id); this.held.set(id, v);
    if (this.held.size > MOST) this.held.delete(this.held.keys().next().value!);
  }
  cut(id: number, index: Indices): Cut | null {
    const v = this.held.get(id);
    if (!v) return null;
    this.held.delete(id); this.held.set(id, v);
    return { ...v, index };
  }
}

export class KeptIds {
  private ids = new Map<object, { id: number; stamp: unknown[] }>();
  private next = 1;
  find(key: object, stamp: unknown[]) {
    const k = this.ids.get(key);
    if (!k || k.stamp.length !== stamp.length || k.stamp.some((s, i) => s !== stamp[i])) return 0;
    this.ids.delete(key); this.ids.set(key, k);
    return k.id;
  }
  add(key: object, stamp: unknown[]) {
    const id = this.next++;
    this.ids.delete(key); this.ids.set(key, { id, stamp });
    if (this.ids.size > MOST) this.ids.delete(this.ids.keys().next().value!);
    return id;
  }
  forget(key: object) { this.ids.delete(key); }
  clear() { this.ids.clear(); }
}

const inner = (a: Attr) => ((a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute ? (a as THREE.InterleavedBufferAttribute).data : undefined);
export function stampOf(g: THREE.BufferGeometry, ...more: unknown[]) {
  const out = more;
  for (const k of ['position', 'normal', 'uv', 'aBones', 'aSurf']) {
    const a = g.attributes[k];
    out.push(a, a && (inner(a) ?? (a as THREE.BufferAttribute)).version, a?.count);
  }
  return out;
}

export function copyFloats(a: Attr, k: number): Float32Array | null {
  const b = inner(a), from = b ? b.array : a.array;
  if (!(from instanceof Float32Array) || a.normalized) return null;
  if (a.getComponent !== (b ? THREE.InterleavedBufferAttribute.prototype.getComponent : THREE.BufferAttribute.prototype.getComponent)) return null;
  const size = a.itemSize, stride = b ? b.stride : size, off = b ? (a as THREE.InterleavedBufferAttribute).offset : 0, n = a.count, w = Math.min(k, size);
  if (stride === k && size === k && !off) return from.slice(0, n * k);
  const out = new Float32Array(n * k);
  for (let i = 0, o = 0, s = off; i < n; i++, o += k, s += stride) for (let c = 0; c < w; c++) out[o + c] = from[s + c];
  return out;
}
