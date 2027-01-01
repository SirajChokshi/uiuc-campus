import { clone as cloneSkinned } from 'three/addons/utils/SkeletonUtils.js';
import type * as THREE from 'three/webgpu';
import type { Assets } from '../../../core/assets.ts';
import { keepModelOnGpu, watchingImages } from '../../../core/kept-images.ts';
import { compressKept } from '../../../core/slim/compress-share.ts';

function texturesOf(root: THREE.Object3D) {
  const out = new Set<THREE.Texture>();
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    if (!m) return;
    for (const mat of Array.isArray(m) ? m : [m]) for (const v of Object.values(mat) as THREE.Texture[]) if (v?.isTexture) out.add(v);
  });
  return out;
}

export async function drawnModel(assets: Pick<Assets, 'gltf'>, id: string, lod: number): Promise<THREE.Object3D | null> {
  const g = await assets.gltf(id, lod, undefined, watchingImages());
  if (!g) return null;
  const o = cloneSkinned(g.scene);
  keepModelOnGpu(g);
  compressKept(texturesOf(o));
  return o;
}
