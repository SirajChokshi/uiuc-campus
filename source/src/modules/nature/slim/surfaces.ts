
import type * as THREE from 'three/webgpu';
import { compressTexture } from '../../../core/slim/compress.ts';

export function packColour<X extends THREE.Texture>(t: X): X {
  compressTexture(t, { fixed: true });
  return t;
}
