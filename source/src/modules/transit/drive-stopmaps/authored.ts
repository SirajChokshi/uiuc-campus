
import type * as THREE from 'three/webgpu';
import { keepModelOnGpu, watchingImages } from '../../../core/kept-images.ts';
import { compressKept } from '../../../core/slim/compress-share.ts';

export const drawnOnly = () => ({ onGpu: watchingImages() });

export function keepDrawn(g: { scene: THREE.Object3D }, drawn: Iterable<THREE.Texture>, free: () => void): () => void {
  if (!watchingImages()) return free;
  const end = keepModelOnGpu(g);
  compressKept(drawn);
  return () => { free(); end(); };
}
