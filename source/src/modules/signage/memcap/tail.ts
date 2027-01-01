
import * as THREE from 'three/webgpu';
import { uploadsOwed } from '../../../core/held-uploads.ts';


type Any = any;

export interface Tail {
  stored(t: THREE.Texture): boolean;
  cut(t: THREE.Texture, k: number): THREE.Texture | null;
}

export function tailOf(renderer: unknown): Tail | null {
  const r = renderer as Any, be = r?.backend, T = r?._textures, dev = be?.device;
  if (!be?.isWebGPUBackend || !dev?.createCommandEncoder || typeof be.get !== 'function' || typeof T?.has !== 'function' || typeof r.initTexture !== 'function') return null;
  const stored = (t: THREE.Texture) => T.has(t) && T.get(t).isDefaultTexture === false && !!be.get(t)?.texture;
  return {
    stored,
    cut(t, k) {
      if (!stored(t) || uploadsOwed()) return null;
      const d = be.get(t), desc = d.textureDescriptorGPU, img = t.image as { width: number; height: number };
      const levels = desc?.mipLevelCount ?? 0;
      if (!desc || k < 1 || k >= levels || !/^rgba8unorm/.test(desc.format ?? '')) return null;
      if (d.texture.format && d.texture.format !== desc.format) return null;
      const w = img.width >> k, h = img.height >> k;
      if (w < 1 || h < 1) return null;
      const out = new THREE.CanvasTexture({ width: w, height: h } as unknown as HTMLCanvasElement);
      out.name = 'signage.tail';
      out.colorSpace = t.colorSpace; out.anisotropy = t.anisotropy;
      out.generateMipmaps = true; out.minFilter = t.minFilter; out.magFilter = t.magFilter;
      out.mipmapsAutoUpdate = false;
      out.source.dataReady = false;
      r.initTexture(out);
      const o = stored(out) ? be.get(out) : null, od = o?.textureDescriptorGPU;
      if (!od || od.format !== desc.format || od.mipLevelCount !== levels - k) { out.dispose(); return null; }
      const enc = dev.createCommandEncoder();
      for (let i = 0; i < levels - k; i++) enc.copyTextureToTexture({ texture: d.texture, mipLevel: k + i }, { texture: o.texture, mipLevel: i }, [Math.max(1, w >> i), Math.max(1, h >> i), 1]);
      dev.queue.submit([enc.finish()]);
      return out;
    },
  };
}
