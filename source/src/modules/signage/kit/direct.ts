import type * as THREE from 'three/webgpu';

interface Dst { texture: object; mipLevel: number; origin: { x: number; y: number; z: number } }
interface Layout { offset: number; bytesPerRow: number; rowsPerImage: number }
interface Size { width: number; height: number; depthOrArrayLayers: number }
interface Held { texture?: object; mipmapLayers?: Set<number> }
interface Backend { isWebGPUBackend?: boolean; device?: { queue: { writeTexture(dst: Dst, data: ArrayBufferView, layout: Layout, size: Size): void } }; get?(t: THREE.Texture): Held }

export type PutTexels = (px: Uint32Array, c: { layer: number; x: number; y: number; w: number; h: number }) => void;

export function writesDirect(r: THREE.WebGPURenderer | undefined) {
  const b = r?.backend as unknown as Backend | undefined;
  return !!b?.isWebGPUBackend && typeof b.device?.queue?.writeTexture === 'function' && typeof b.get === 'function';
}

export function keepOnGpu(r: THREE.WebGPURenderer, t: THREE.DataArrayTexture): PutTexels | undefined {
  const b = r.backend as unknown as Backend;
  t.source.dataReady = false;
  t.needsUpdate = true;
  r.initTexture(t);
  const d = b.get!(t);
  if (!d.texture) { t.dispose(); return; }
  const touched = (d.mipmapLayers = new Set<number>()), q = b.device!.queue;
  const dst: Dst = { texture: d.texture, mipLevel: 0, origin: { x: 0, y: 0, z: 0 } }, layout: Layout = { offset: 0, bytesPerRow: 0, rowsPerImage: 0 }, size: Size = { width: 0, height: 0, depthOrArrayLayers: 1 };
  return (px, c) => {
    dst.origin.x = c.x; dst.origin.y = c.y; dst.origin.z = c.layer;
    layout.bytesPerRow = c.w * 4; layout.rowsPerImage = c.h;
    size.width = c.w; size.height = c.h;
    q.writeTexture(dst, px, layout, size);
    touched.add(c.layer);
    t.needsUpdate = true;
  };
}
