import type * as THREE from 'three/webgpu';

interface Buf { array: THREE.TypedArray; data?: Buf }
interface Owner {
  backend: { isWebGPUBackend?: boolean; has(b: Buf): boolean; get(b: Buf): { buffer?: unknown } };
  _geometries?: { has(g: THREE.BufferGeometry): boolean; initGeometry?(g: THREE.BufferGeometry): void; updateAttribute?(b: Buf, type: number): void };
}
const VERTEX = 1;

export function reside(renderer: THREE.WebGPURenderer | undefined, g: THREE.BufferGeometry, names: readonly string[]) {
  const r = renderer as unknown as Owner | undefined, G = r?._geometries;
  if (!r?.backend?.isWebGPUBackend || typeof r.backend.get !== 'function' || typeof G?.initGeometry !== 'function' || typeof G.updateAttribute !== 'function') return;
  for (const name of names) {
    const a = g.attributes[name] as Buf | undefined;
    if (!a?.array.length) continue;
    const b = a.data ?? a;
    if (!G.has(g)) G.initGeometry(g);
    G.updateAttribute(b, VERTEX);
    if (!r.backend.has(b) || !r.backend.get(b).buffer) continue;
    b.array = new (b.array.constructor as new (n: number) => THREE.TypedArray)(0);
  }
}
