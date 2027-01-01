
import type * as THREE from 'three/webgpu';
import { codeLater, coding, forget, startCoding, type Holder } from '../../core/slim/geometry.ts';
import type { Ctx } from '../../core/types.ts';

type Attr = THREE.BufferAttribute & { data?: THREE.InterleavedBuffer; isInstancedBufferAttribute?: boolean; isInstancedInterleavedBuffer?: boolean; isStorageBufferAttribute?: boolean; isGLBufferAttribute?: boolean };

export const SETTLE = 8;

interface Watch { since: number; held: Holder[] | null }
const watched = new WeakMap<THREE.Object3D, Watch>();

export function idleArrays(root: THREE.Object3D) {
  const out = new Map<Holder, number>(), seen = new Set<THREE.BufferGeometry>(), read = new Set<Holder>();
  const take = (a: Attr | null | undefined) => {
    if (!a) return;
    const h = (a.data ?? a) as Attr;
    if (out.has(h) || h.isInstancedBufferAttribute || h.isInstancedInterleavedBuffer || h.isStorageBufferAttribute || h.isGLBufferAttribute) return;
    const arr = Object.getOwnPropertyDescriptor(h, 'array')?.value as THREE.TypedArray | undefined;
    if (!arr || !ArrayBuffer.isView(arr)) return;
    if (!a.data && !a.normalized && !(arr instanceof Float32Array)) return;
    out.set(h, (a.data ? a.data.stride : a.itemSize) * arr.BYTES_PER_ELEMENT);
  };
  root.traverse((o) => {
    const m = o as THREE.Mesh, g = m.geometry as THREE.InstancedBufferGeometry | undefined;
    if (!m.isMesh || !g || seen.has(g) || (m as THREE.SkinnedMesh).isSkinnedMesh || g.isInstancedBufferGeometry || Object.keys(g.morphAttributes).length) return;
    seen.add(g);
    const P = g.attributes.position as Attr | undefined;
    if (P) read.add(P.data ?? P);
    for (const k in g.attributes) {
      const a = g.attributes[k] as Attr;
      if (k.startsWith('uber_') && !Object.keys(g.attributes).some((n) => !n.startsWith('uber_') && k.startsWith(`uber_${n.replace(/^_/, '')}_`))) continue;
      take(a);
    }
  });
  for (const h of read) out.delete(h);
  return out;
}

export function restVertices(ctx: Pick<Ctx, 'config' | 'renderer' | 'time'>, root: THREE.Object3D | null | undefined) {
  if (!root || ctx.config?.capture || !ctx.renderer) return;
  const w = watched.get(root);
  if (!w) { watched.set(root, { since: ctx.time, held: null }); return; }
  if (w.held || ctx.time - w.since < SETTLE) return;
  const held: Holder[] = (w.held = []);
  startCoding(ctx.renderer);
  if (!coding()) return;
  for (const [h, stride] of idleArrays(root)) { codeLater(h, stride, 0); held.push(h); }
}

export function dropVertices(root: THREE.Object3D) {
  for (const h of watched.get(root)?.held ?? []) forget(h);
  watched.delete(root);
}
