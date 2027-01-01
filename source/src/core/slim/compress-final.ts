import type * as THREE from 'three/webgpu';
import { compressOnGpu } from './compress.ts';

export function compressFinal<T extends THREE.Texture>(t: T, o: { packed?: boolean; mask?: number } = {}): T {
  compressOnGpu(t.source, { ...(o.packed && { apart: 0 }), ...(o.mask !== undefined && { mask: o.mask }) });
  return t;
}
