
import * as THREE from 'three/webgpu';
import { compressStats, shapeOf } from '../../../core/slim/compress.ts';
import { bytesOf } from '../../../core/slim/compress-gpu.ts';
import { blocks } from '../../../core/slim/compress-share.ts';
import { textureBytes } from '../../../core/stream/content.ts';


type Any = any;

export const PATIENCE = 15000;

export class GpuBytes {
  private be: Any;
  private able: boolean;
  private plain = new WeakMap<object, number>();
  private now: () => number;

  constructor(renderer: unknown, live = true, now: () => number = () => performance.now()) {
    const r = renderer as Any, be = (this.be = r?.backend);
    this.now = now;
    this.able = live && !!be?.isWebGPUBackend && !!be.device?.features?.has?.('texture-compression-bc') && typeof r._textures?.has === 'function';
  }

  get packing() { return this.able && (compressStats.on || !compressStats.failed); }

  of(t: THREE.Texture): number {
    const raw = textureBytes(t);
    if (!raw || !this.packing || (t as THREE.CompressedTexture).isCompressedTexture) return raw;
    const data = this.be.has?.(t) ? this.be.get(t) : null;
    if (!data?.texture || !(data.version > 0)) return this.expect(t, raw);
    const held = blocks.get(data.texture);
    if (held) return bytesOf(held.shape, true);
    const shape = shapeOf(t, data.textureDescriptorGPU);
    if (!shape) return raw;
    const since = this.plain.get(data.texture);
    if (since !== undefined && this.now() - since > PATIENCE) return raw;
    if (!compressStats.on || compressStats.waiting) this.plain.delete(data.texture);
    else if (since === undefined) this.plain.set(data.texture, this.now());
    return bytesOf(shape, true);
  }

  private expect(t: THREE.Texture, raw: number) {
    const img = t.image as { width: number; height: number; depth?: number; data?: unknown };
    if (Array.isArray(t.image) || img.data || t.type !== THREE.UnsignedByteType || t.format !== THREE.RGBAFormat) return raw;
    const mips = t.generateMipmaps && t.minFilter !== THREE.NearestFilter && t.minFilter !== THREE.LinearFilter;
    const shape = shapeOf(t, { dimension: '2d', format: 'rgba8unorm', size: { width: img.width, height: img.height }, mipLevelCount: mips ? Math.floor(Math.log2(Math.max(img.width, img.height))) + 1 : 1 });
    return shape ? bytesOf(shape, true) : raw;
  }
}
