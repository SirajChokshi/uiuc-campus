import type * as THREE from 'three/webgpu';
import type { Mip } from './pixels.ts';

interface Backend { isWebGPUBackend?: boolean; get(t: THREE.Texture): { texture?: object; textureDescriptorGPU?: object } }

export const keepsOnGpu = (renderer: THREE.WebGPURenderer | null | undefined) => !!(renderer?.backend as unknown as Backend | undefined)?.isWebGPUBackend;

const NONE = new Uint8Array(0);

export function once<T extends THREE.Texture>(renderer: THREE.WebGPURenderer | null | undefined, t: T, then?: (none: Uint8Array<ArrayBuffer>) => void): T {
  if (!keepsOnGpu(renderer)) return t;
  const b = renderer!.backend as unknown as Backend;
  t.onUpdate = () => {
    if (!b.get(t).textureDescriptorGPU) return;
    t.onUpdate = null;
    (t.source as THREE.TextureSource<unknown>).dataReady = false;
    (t.image as Mip).data = NONE;
    for (const m of t.mipmaps as unknown as Mip[]) m.data = NONE;
    then?.(NONE);
  };
  return t;
}
