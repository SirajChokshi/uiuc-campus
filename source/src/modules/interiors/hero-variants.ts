import type * as THREE from 'three/webgpu';

export function dropSources(g: THREE.BufferGeometry, day: boolean) {
  g.deleteAttribute('_LAMPS');
  if (day) g.deleteAttribute('_DAYLIGHT');
}

export function perCopyLight(g: THREE.BufferGeometry): 'both' | 'lamps' | null {
  const A = g.attributes as Record<string, THREE.InstancedBufferAttribute | undefined>;
  if (A.bakelight?.isInstancedBufferAttribute !== true) return null;
  return A.skylight?.isInstancedBufferAttribute === true ? 'both' : 'lamps';
}
