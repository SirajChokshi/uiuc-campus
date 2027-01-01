
import type * as THREE from 'three/webgpu';
import { dropOnceSent } from '../../../core/gpu-pixels.ts';


type Any = any;

export function onlyOnGpu(renderer: unknown, t: THREE.Texture): () => void {
  const r = renderer as Any, T = r?._textures;
  if (r?.backend?.isWebGPUBackend !== true || typeof T?.has !== 'function' || t.onUpdate) return () => {};
  let sent = -1;
  t.onUpdate = (x) => { sent = x.version; };
  return () => {
    dropOnceSent(t);
    if (sent === t.version && T.has(t) && T.get(t).isDefaultTexture === false) t.onUpdate?.(t);
  };
}
