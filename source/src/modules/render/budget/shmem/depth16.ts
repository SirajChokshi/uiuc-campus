import * as THREE from 'three/webgpu';
import type { N } from '../../tsl.ts';

const on = new WeakSet<object>();

export function useDepth16(renderer: THREE.WebGPURenderer): boolean {
  const b = (renderer as N)?.backend;
  if (b?.isWebGPUBackend !== true || b.compatibilityMode) return false;
  on.add(renderer);
  return true;
}

export const shadowDepthType = (renderer: THREE.WebGPURenderer): THREE.TextureDataType =>
  (on.has(renderer) ? THREE.UnsignedShortType : THREE.UnsignedIntType);
