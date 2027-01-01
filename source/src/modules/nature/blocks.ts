
import * as THREE from 'three/webgpu';
import { keepsOnGpu, once } from './once.ts';
import type { Mip } from './pixels.ts';

export function packs(renderer: THREE.WebGPURenderer | null | undefined) {
  try { return keepsOnGpu(renderer) && typeof Worker !== 'undefined' && !!renderer!.hasFeature?.('texture-compression-bc'); } catch { return false; }
}

export function blockTexture(renderer: THREE.WebGPURenderer, levels: Mip[], aniso: number): THREE.Texture {
  const t = new THREE.CompressedTexture(levels as unknown as THREE.CompressedTextureMipmap[], levels[0].width, levels[0].height, THREE.RGBA_BPTC_Format as THREE.CompressedPixelFormat, THREE.UnsignedByteType);
  t.generateMipmaps = false; t.flipY = false;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.anisotropy = aniso; t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return once(renderer, t);
}
