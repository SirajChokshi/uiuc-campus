import type * as THREE from 'three/webgpu';
import { dropOnceSent } from '../../gpu-pixels.ts';


type Any = any;

export const droppedStats = { bytes: 0, textures: 0 };

export function dropFinal<X extends THREE.Texture>(renderer: unknown, t: X): X {
  const r = renderer as Any, b = r?.backend, T = r?._textures;
  if (!b?.isWebGPUBackend || typeof b.has !== 'function' || typeof b.get !== 'function' || typeof T?.has !== 'function' || t.onUpdate || !t.source.dataReady) return t;
  const sent = () => {
    if (!T.has(t) || !b.has(t)) return false;
    const o = T.get(t), d = b.get(t);
    return o.isDefaultTexture === false && d.version === t.version && !!d.texture && !!d.textureDescriptorGPU;
  };
  dropOnceSent(t);
  const drop = t.onUpdate!;
  t.onUpdate = () => {
    if (!sent()) return;
    const levels = (t.mipmaps.length ? t.mipmaps : [t.image]) as { data?: ArrayBufferView }[];
    for (const l of levels) droppedStats.bytes += l.data?.byteLength ?? 0;
    droppedStats.textures++;
    drop.call(t, t);
  };
  if (sent()) t.onUpdate(t);
  return t;
}
