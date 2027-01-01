import type * as THREE from 'three/webgpu';
import { packedLayers } from '../../core/hillclimb/load/ldrevisit-atlas-layers.ts';
import type { AtlasOpts } from '../../core/hillclimb/load/ldrevisit-atlas.ts';

type Any = any;
type Bytes = Uint8Array | Uint8ClampedArray;
interface Level { data: unknown; width: number; height: number }
interface Sparse {   owed: Map<number, Bytes[]>; blocks: boolean; pack?: ((owed: Map<number, Bytes[]>) => boolean) | null }

const sparse = new WeakMap<THREE.Texture, Sparse>();
let device: Any = null;

const levelsOf = (t: THREE.Texture) => t.mipmaps as unknown as Level[];

function send(d: Any, t: THREE.Texture, s: Sparse) {
  if (!d.texture || !d.textureDescriptorGPU) return;
  if (s.pack?.(s.owed)) { s.owed.clear(); return; }
  const img = t.image as Level, levels = s.blocks ? levelsOf(t) : [img];
  for (const [z, bytes] of s.owed) {
    levels.forEach(({ width, height }, k) => {
      const across = s.blocks ? Math.ceil(width / 4) : width, down = s.blocks ? Math.ceil(height / 4) : height, side = s.blocks ? 4 : 1;
      device.queue.writeTexture({ texture: d.texture, mipLevel: k, origin: { x: 0, y: 0, z } }, bytes[k],
        { offset: 0, bytesPerRow: across * (s.blocks ? 16 : 4), rowsPerImage: down }, { width: across * side, height: down * side, depthOrArrayLayers: 1 });
    });
  }
  if (!s.blocks && s.owed.size) { d.mipmapLayers ??= new Set(); for (const z of s.owed.keys()) d.mipmapLayers.add(z); }
  s.owed.clear();
}

export function useSparseLayers(renderer: THREE.WebGPURenderer | undefined) {
  const b = (renderer as Any)?.backend;
  if (!b?.isWebGPUBackend || !b.device?.queue?.writeTexture || !b.updateTexture || !b.get || b.device === device) return;
  device = b.device;
  const update = b.updateTexture;
  b.updateTexture = function (t: THREE.Texture, o: object) {
    const s = sparse.get(t);
    return s ? send(this.get(t), t, s) : update.call(this, t, o);
  };
}

export function layerWriter<B extends Bytes>(t: THREE.Texture, whole: (i: number, levels: B[]) => void, pack?: AtlasOpts): (i: number, levels: B[]) => void {
  if (!device) return whole;
  const blocks = !!(t as THREE.CompressedTexture).isCompressedTexture, s: Sparse = { owed: new Map(), blocks, pack: pack && packedLayers(t, device, pack) };
  if (blocks) for (const m of levelsOf(t)) m.data = null; else (t.image as Level).data = null;
  sparse.set(t, s);
  return (i, levels) => { s.owed.set(i, levels); t.needsUpdate = true; };
}

function drop(t: THREE.Texture) {
  t.onUpdate = null;
  t.source.dataReady = false;
  const img = t.image as Level;
  if ((t as THREE.CompressedTexture).isCompressedTexture) for (const m of levelsOf(t)) m.data = null; else img.data = null;
}

export function holdOnGpu<X extends THREE.Texture>(t: X): X { t.onUpdate = drop; return t; }

export function refill(t: THREE.DataTexture, px: Bytes) {
  (t.image as Level).data = px;
  t.source.dataReady = true;
  t.needsUpdate = true;
  holdOnGpu(t);
}
