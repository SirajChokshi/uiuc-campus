import * as THREE from 'three/webgpu';

let hollow: THREE.BufferGeometry | null = null;

interface Loaded { scenes?: THREE.Object3D[]; scene: THREE.Object3D; parser?: unknown }
interface Parsed { cache?: { removeAll(): void }; nodeCache?: object; primitiveCache?: object; extensions?: Record<string, { body?: ArrayBuffer | null }> }

export function forgetSource(g: Loaded, shown: THREE.Object3D) {
  const live = new Set<THREE.BufferGeometry>();
  shown.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry) live.add(m.geometry); });
  hollow ??= new THREE.BufferGeometry();
  for (const s of g.scenes ?? [g.scene]) s.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && m.geometry && !live.has(m.geometry)) m.geometry = hollow!;
  });
  const p = g.parser as Parsed | undefined;
  if (p?.cache) {
    p.cache.removeAll();
    if (p.nodeCache) p.nodeCache = {};
    if (p.primitiveCache) p.primitiveCache = {};
    const bin = p.extensions?.KHR_binary_glTF;
    if (bin) bin.body = null;
  }
}
