
import * as THREE from 'three/webgpu';
import type { Mip } from './blocks.ts';

type Any = any;
interface Kept { bytes: number; gpu: Any; r: Any }

const kept = new WeakMap<object, Kept>();
const NONE = new Uint8Array(0);

export const residency = { textures: 0, bytes: 0 };

export function residentMB(t: THREE.Texture) {
  const k = kept.get(t.source);
  return k && k.bytes / 1048576;
}

export const canReside = (r: THREE.WebGPURenderer | undefined): r is THREE.WebGPURenderer => {
  const x = r as Any;
  return !!x?.backend?.isWebGPUBackend && typeof x.backend.get === 'function' && typeof x.initTexture === 'function' && x._initialized !== false;
};

function copyLevels(r: Any, from: Any, to: Any) {
  const block = /^bc|^etc|^eac/.test(from.format) ? 4 : 1, enc = r.backend.device.createCommandEncoder();
  const n = Math.min(from.mipLevelCount, to.mipLevelCount);
  for (let i = 0; i < n; i++) {
    const w = Math.ceil(Math.max(1, from.width >> i) / block) * block, h = Math.ceil(Math.max(1, from.height >> i) / block) * block;
    enc.copyTextureToTexture({ texture: from, mipLevel: i }, { texture: to, mipLevel: i }, [w, h, 1]);
  }
  r.backend.device.queue.submit([enc.finish()]);
}

function clone(this: THREE.Texture) {
  const k = kept.get(this.source), c = new (this.constructor as new () => THREE.Texture)().copy(this) as Any;
  if (!k) return c;
  c.clone = clone;
  const filled = new WeakSet<object>();
  c.onUpdate = () => {
    const to = k.r.backend.get(c).texture;
    if (!to || filled.has(to) || kept.get(this.source) !== k) return;
    filled.add(to); copyLevels(k.r, k.gpu, to);
  };
  return c;
}

export function reside(r: THREE.WebGPURenderer, t: THREE.Texture, mips: Mip[]) {
  try { r.initTexture(t); } catch (e) { console.warn('[heroes] upload', e); return; }
  const d = (r as Any).backend.get(t);
  if (!d.texture || !d.textureDescriptorGPU || !t.version) return;
  let bytes = 0;
  for (const m of mips) { bytes += m.data.byteLength; m.data = NONE; }
  const img = t.image as { data?: Uint8Array };
  if (img?.data) img.data = NONE;
  t.source.dataReady = false;
  kept.set(t.source, { bytes, gpu: d.texture, r });
  residency.textures++; residency.bytes += bytes;
  t.dispose = () => {};
  t.clone = clone as THREE.Texture['clone'];
}

export function evict(t: THREE.Texture) {
  const k = kept.get(t.source);
  if (k) {
    kept.delete(t.source);
    residency.textures--; residency.bytes -= k.bytes;
    delete (t as Any).dispose;
  }
  THREE.Texture.prototype.dispose.call(t);
}
