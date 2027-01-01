
import type * as THREE from 'three/webgpu';

const SLOTS = ['map', 'normalMap', 'roughnessMap', 'aoMap', 'emissiveMap'] as const;
export type Authored = Record<string, Record<string, number>>;

export function noteAuthored(into: Authored, m: THREE.MeshStandardMaterial) {
  if (!m.name) return;
  for (const k of SLOTS) {
    const i = m[k]?.image as { width?: number; height?: number } | undefined;
    if (i?.width && i.height) (into[m.name] ??= {})[k] = i.width * i.height;
  }
}
