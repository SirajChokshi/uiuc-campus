import * as THREE from 'three/webgpu';
import type { Indices, Series, Shape } from './hero-arrays.ts';

export type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;

function scaleOf(a: Attr): number | null {
  const c = a.constructor, A = a.array;
  if (c !== THREE.BufferAttribute && c !== THREE.Float32BufferAttribute && c !== THREE.InstancedBufferAttribute) return null;
  if (A instanceof Float32Array) return 0;
  if (!a.normalized) return null;
  return A instanceof Uint16Array ? 65535 : A instanceof Uint8Array ? 255 : A instanceof Int16Array ? 32767 : null;
}

const upto = <T extends Series['a'] | Indices>(a: T, n: number) => (a.length === n ? a : a.subarray(0, n)) as T;

export function seriesOf(a: Attr, size: 2 | 3): Series {
  const k = a.itemSize === size ? scaleOf(a) : null;
  if (k !== null) return { a: upto(a.array as Series['a'], a.count * size), size, ...(k > 0 && { scale: k }) };
  const out = new Float64Array(a.count * size);
  for (let i = 0, o = 0; i < a.count; i++) { out[o++] = a.getX(i); out[o++] = a.getY(i); if (size === 3) out[o++] = a.getZ(i); }
  return { a: out, size };
}

function indicesOf(a: THREE.BufferAttribute): Indices {
  const A = a.array;
  if (!a.normalized && !(a as unknown as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute && (A instanceof Uint16Array || A instanceof Uint32Array)) return upto(A, a.count);
  return Uint32Array.from({ length: a.count }, (_, i) => a.getX(i));
}

export class Pack {
  readonly series: Series[] = [];
  readonly index: Indices[] = [];
  private two = new Map<Attr, number>(); private three = new Map<Attr, number>(); private ix = new Map<object, number>();

  s(a: Attr, size: 2 | 3) {
    const m = size === 2 ? this.two : this.three;
    let n = m.get(a);
    if (n === undefined) { m.set(a, (n = this.series.length)); this.series.push(seriesOf(a, size)); }
    return n;
  }
  shape(g: THREE.BufferGeometry): Shape {
    const p = this.s(g.attributes.position, 3), x = g.index;
    if (!x) return { p, i: -1 };
    let i = this.ix.get(x);
    if (i === undefined) { this.ix.set(x, (i = this.index.length)); this.index.push(indicesOf(x)); }
    return { p, i };
  }
}
