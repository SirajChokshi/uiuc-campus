import type * as THREE from 'three/webgpu';
import { writer, type Writer } from '../../gpu-pixels.ts';
import { packAtlas, type AtlasOpts, type Send } from './ldrevisit-atlas.ts';

type Any = any;

const whole = (dev: Any, px: Uint8Array, w: number, h: number): Send => (texture, _x, _y, layer) =>
  dev.queue.writeTexture({ texture, mipLevel: 0, origin: [0, 0, layer] }, px, { bytesPerRow: w * 4, rowsPerImage: h }, [w, h, 1]);

export function packedWriter(renderer: THREE.WebGPURenderer, t: THREE.DataArrayTexture, name: string): Writer | null {
  const { data, width: w, height: h, depth } = t.image as { data: Uint8Array; width: number; height: number; depth: number };
  const out = writer(renderer, t), dev = (renderer as Any)?.backend?.device;
  const a = out && dev && packAtlas(t, { name });
  if (!a) return out;
  const px = new Uint32Array(data.buffer, data.byteOffset, w * h * depth);
  for (let l = 0; l < depth; l++) for (let i = l * w * h, e = i + w * h; i < e; i++) if (px[i]) { a.saw(0, 0, w, h, l); break; }
  return {
    blocks: out!.blocks,
    put(bytes, x, y, pw, ph, level = 0, layer = 0) {
      if (a.put(0, 0, w, h, layer, whole(dev, bytes, w, h))) a.flush();
      else out!.put(bytes, x, y, pw, ph, level, layer);
    },
  };
}

export function packedLayers(t: THREE.Texture, dev: object, o: AtlasOpts) {
  const a = packAtlas(t, o), { width: w, height: h } = t.image as { width: number; height: number };
  if (!a) return null;
  return (owed: Map<number, (Uint8Array | Uint8ClampedArray)[]>) => {
    let took = false;
    for (const [l, [d]] of owed) took = a.put(0, 0, w, h, l, whole(dev, d as Uint8Array, w, h));
    if (took) a.flush();
    return took;
  };
}
