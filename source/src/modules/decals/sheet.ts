import * as THREE from 'three/webgpu';

interface Gpu { isWebGPUBackend?: boolean; device?: { queue: { writeTexture(to: object, data: Uint8Array, layout: object, size: object): void } }; get(t: THREE.Texture): { texture?: object } }
export const gpuOf = (r?: THREE.WebGPURenderer) => { const b = r?.backend as unknown as Gpu | undefined; return b?.isWebGPUBackend && b.device && typeof b.get === 'function' ? b : undefined; };

export function flat(c: readonly number[], w: number, h: number) {
  const d = new Uint8Array(w * h * 4);
  if (c.some(Boolean)) new Uint32Array(d.buffer).fill(new Uint32Array(Uint8Array.from(c).buffer)[0]);
  return d;
}

export function bare(t: THREE.DataTexture) {
  (t.image as { data: ArrayBufferView }).data = new Uint8Array(0);
  t.source.dataReady = false;
  return t;
}

export class Sheet {
  protected r: THREE.WebGPURenderer;
  protected t: THREE.DataTexture;
  protected w: number; protected h: number;
  constructor(r: THREE.WebGPURenderer, t: THREE.DataTexture, blank: readonly number[]) {
    this.r = r; this.t = t; this.w = t.image.width; this.h = t.image.height;
    r.initTexture(t);
    if (blank.some(Boolean)) {
      const rows = Math.min(256, this.h), band = flat(blank, this.w, rows);
      for (let y = 0; y < this.h; y += rows) this.put(0, Math.min(y, this.h - rows), band, this.w, rows);
    }
  }
  protected put(x: number, y: number, px: Uint8Array, width: number, height: number) {
    this.r.initTexture(this.t);
    const gpu = gpuOf(this.r)!, texture = gpu.get(this.t).texture;
    if (texture) gpu.device!.queue.writeTexture({ texture, mipLevel: 0, origin: { x, y, z: 0 } }, px, { offset: 0, bytesPerRow: width * 4, rowsPerImage: height }, { width, height, depthOrArrayLayers: 1 });
  }
  write(x: number, y: number, px: Uint8Array, w: number, h: number) { this.put(x, y, px, w, h); }
  async flush() { this.t.needsUpdate = true; }
}
