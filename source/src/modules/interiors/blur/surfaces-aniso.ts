import * as THREE from 'three/webgpu';
import type { Quality } from '../../../core/types.ts';

export const furnitureAniso = (q: Quality) => (q === 'low' ? 2 : q === 'medium' ? 4 : 8);

export function sharpen(textures: Iterable<THREE.Texture>, aniso: number) {
  for (const t of textures) if (t.minFilter === THREE.LinearMipmapLinearFilter && t.magFilter === THREE.LinearFilter) t.anisotropy = aniso;
}
