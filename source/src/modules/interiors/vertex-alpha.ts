
import type * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';

const T: any = TSL;
const faded = new WeakSet<THREE.Material>();

export function noteVertexAlpha(m: THREE.Mesh) {
  const C = m.geometry.attributes.color;
  if (C?.itemSize !== 4) return;
  for (const q of Array.isArray(m.material) ? m.material : [m.material]) {
    if (!q.vertexColors || !(q.alphaTest > 0) || faded.has(q)) continue;
    for (let i = 0; i < C.count; i++) if (C.getW(i) < 0.995) { faded.add(q); break; }
  }
}

export const fadesVertices = (src: THREE.Material) => faded.has(src);

export function keepVertexAlpha(src: THREE.Material, m: THREE.MeshStandardNodeMaterial) {
  if (!faded.has(src)) return;
  const a = T.attribute('color', 'vec4').a;
  m.opacityNode = a.mul(m.opacityNode ?? src.opacity);
  m.alphaTest = src.alphaTest;
}
