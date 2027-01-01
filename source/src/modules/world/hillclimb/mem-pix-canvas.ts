import type * as THREE from 'three/webgpu';
import { uploadsOwed, uploadsSettled } from '../../../core/held-uploads.ts';


type Any = any;

export function dropCanvasOnceSent<X extends THREE.CanvasTexture>(renderer: unknown, t: X): X {
  const b = (renderer as Any)?.backend;
  if (!b?.isWebGPUBackend || typeof b.has !== 'function' || typeof b.get !== 'function') return t;
  t.onUpdate = () => {
    const d = b.has(t) ? b.get(t) : null;
    if (!d?.texture || !d.textureDescriptorGPU) return;
    const cv = t.image as HTMLCanvasElement;
    t.onUpdate = null;
    (t.source as THREE.TextureSource<unknown>).data = { width: cv.width, height: cv.height };
    t.source.dataReady = false;
    const clear = () => { cv.width = cv.height = 0; };
    if (uploadsOwed()) void uploadsSettled().then(clear); else clear();
  };
  return t;
}
