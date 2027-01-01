import * as THREE from 'three/webgpu';
import type { N } from '../../tsl.ts';

export const ANISOTROPY = 8;

export function unfiltered(t: N): boolean {
  if (t.anisotropy !== 1 || t.minFilter !== THREE.LinearMipmapLinearFilter || t.magFilter !== THREE.LinearFilter) return false;
  if (t.flipY || t.channel !== 0 || t.mapping !== THREE.UVMapping || t.type !== THREE.UnsignedByteType) return false;
  if (t.constructor === THREE.CompressedTexture) return t.mipmaps.length > 1;
  return t.constructor === THREE.Texture && !t.isRenderTargetTexture && !t.isPMREMTexture && !t.isArrayTexture
    && (t.generateMipmaps === true || t.mipmaps.length > 1);
}

export function filterModels(renderer: THREE.WebGPURenderer, level = ANISOTROPY): boolean {
  const b = (renderer as N)?.backend, u = b?.textureUtils;
  const n = Math.min(level, b?.capabilities?.getMaxAnisotropy?.() ?? 0);
  if (!(n > 1) || !u) return false;
  const lend = (t: N, f: N, a: unknown, c: unknown) => {
    if (!t || !unfiltered(t)) return f.call(u, a, c);
    t.anisotropy = n;
    try { return f.call(u, a, c); } finally { t.anisotropy = 1; }
  };
  if (b.isWebGPUBackend && typeof u.updateSampler === 'function') {
    const stock = u.updateSampler;
    u.updateSampler = (binding: N) => lend(binding.texture, stock, binding, undefined);
    return true;
  }
  if (b.isWebGLBackend && typeof u.setTextureParameters === 'function') {
    const stock = u.setTextureParameters;
    u.setTextureParameters = (type: number, t: N) => lend(t, stock, type, t);
    return true;
  }
  return false;
}
