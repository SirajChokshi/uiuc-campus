import * as THREE from 'three/webgpu';
import type { N } from '../../tsl.ts';

export const STORED = 0x8, COMPUTE = 0x4;

const hooked = new WeakSet<object>();

export function backendOf(r: N): N | null {
  const b = r?.backend;
  if (!b?.isWebGPUBackend || !b.device || b.compatibilityMode) return null;
  const u = b.textureUtils;
  if (typeof b.utils?.getTextureSampleData !== 'function' || typeof b.utils.getCurrentColorFormat !== 'function') return null;
  return typeof u?.createTexture === 'function' && typeof u.generateMipmaps === 'function' ? b : null;
}

function plain(b: N, t: N, o: N) {
  if (t.internalFormat || t.isCubeTexture || t.isArrayTexture || t.isDepthTexture || t.is3DTexture || (o.depth ?? 1) !== 1) return false;
  if (b.utils.getTextureSampleData(t).samples !== 1) return false;
  if (t.isFramebufferTexture) return !!o.renderTarget && b.utils.getCurrentColorFormat(o.renderTarget) === 'rgba16float';
  return o.format === undefined && t.type === THREE.HalfFloatType && t.format === THREE.RGBAFormat;
}

export function allowStorage(b: N) {
  if (hooked.has(b)) return;
  hooked.add(b);
  const u = b.textureUtils, make = u.createTexture;
  u.createTexture = function (t: N, o: N = {}) {
    const wanted = (t.isRenderTargetTexture || t.isFramebufferTexture) && t.generateMipmaps === true;
    if (!wanted || t.isStorageTexture || !plain(b, t, o)) return make.call(this, t, o);
    t.isStorageTexture = true;
    try { return make.call(this, t, o); } finally { delete t.isStorageTexture; }
  };
}

export function guarded<T>(dev: N, make: () => T, fail: (e: N) => void): T {
  dev.pushErrorScope('validation');
  try { return make(); } finally { dev.popErrorScope().then((e: N) => { if (e) fail(e); }, () => {}); }
}

export class Kernel {
  pipe: N = null;
  failed = false;
  constructor(dev: N, label: string, code: string, layouts: N[], now: boolean) {
    const fail = (e: N) => { this.pipe = null; this.failed = true; console.warn(`[fold] ${label} unavailable, drawing passes instead:`, e?.message ?? e); };
    try {
      guarded(dev, () => {
        const desc = { label, layout: dev.createPipelineLayout({ bindGroupLayouts: layouts }), compute: { module: dev.createShaderModule({ label, code }), entryPoint: 'foldMain' } };
        if (now) this.pipe = dev.createComputePipeline(desc);
        else dev.createComputePipelineAsync(desc).then((p: N) => { if (!this.failed) this.pipe = p; }, fail);
      }, fail);
    } catch (e) { fail(e); }
  }
}

const list: N[] = [null];
export function submit(dev: N, enc: N) {
  list[0] = enc.finish();
  dev.queue.submit(list);
  list[0] = null;
}
