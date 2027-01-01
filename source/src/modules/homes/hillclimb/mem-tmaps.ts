
import type * as THREE from 'three/webgpu';
import { sharedEntry } from '../../../core/shared-images.ts';
import { compressTexture } from '../../../core/slim/compress.ts';

const BRIGHTEST = 4;

function reads(m: THREE.MeshStandardMaterial, slot: string) {
  switch (slot) {
    case 'map': return m.transparent || m.alphaTest > 0 || m.alphaHash || m.alphaToCoverage ? 15 : 7;
    case 'normalMap': case 'emissiveMap': return 7;
    case 'aoMap': return 1;
    case 'roughnessMap': return 2;
    case 'metalnessMap': return 4;
    default: return 15;
  }
}

export function farMaps(o: THREE.Object3D) {
  const out = new Map<THREE.Texture['source'], { t: THREE.Texture; mask: number }>(), bright = new Set<THREE.Texture['source']>();
  o.traverse((n) => {
    const mesh = n as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    for (const m of [mesh.material].flat() as THREE.MeshStandardMaterial[]) {
      for (const slot in m) {
        const t = (m as unknown as Record<string, THREE.Texture | null>)[slot];
        if (!t?.isTexture || (t as THREE.CompressedTexture).isCompressedTexture) continue;
        if (slot === 'emissiveMap' && m.emissiveIntensity * Math.max(m.emissive.r, m.emissive.g, m.emissive.b) > BRIGHTEST) bright.add(t.source);
        const had = out.get(t.source);
        if (had) had.mask |= reads(m, slot); else out.set(t.source, { t, mask: reads(m, slot) });
      }
    }
  });
  for (const s of bright) out.delete(s);
  for (const s of out.keys()) if (sharedEntry(s)?.fills) out.delete(s);
  return [...out.values()];
}

export function packFar(o: THREE.Object3D) { for (const { t, mask } of farMaps(o)) compressTexture(t, { fixed: true, mask }); }
