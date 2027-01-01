
import type * as THREE from 'three/webgpu';

type Tex = THREE.Texture & { isCompressedTexture?: boolean; isDataTexture?: boolean; isRenderTargetTexture?: boolean };
type Slots = Record<string, Tex | null>;

const laying = (t: THREE.Texture) => [t.channel, t.colorSpace, t.wrapS, t.wrapT, t.magFilter, t.minFilter, t.anisotropy, t.mapping, t.format, t.type, t.internalFormat,
  +t.generateMipmaps, +t.flipY, +t.premultiplyAlpha, t.rotation, t.offset.x, t.offset.y, t.repeat.x, t.repeat.y, t.center.x, t.center.y,
  t.matrixAutoUpdate ? '' : t.matrix.elements.join()].join('|');

const plain = (t: Tex) => !t.isCompressedTexture && !t.isDataTexture && !t.isRenderTargetTexture && !t.mipmaps?.length && !t.onUpdate && t.version > 0;

export function shareTwins<M extends THREE.Object3D | null>(root: M): M {
  if (!root) return root;
  const first = new Map<THREE.Texture['source'], Map<string, Tex>>(), mats = new Set<THREE.Material>();
  root.traverse((o) => { const m = (o as THREE.Mesh).material; if (m) for (const x of [m].flat()) mats.add(x); });
  for (const m of mats) {
    const slots = m as unknown as Slots;
    for (const k of Object.keys(m)) {
      const t = slots[k];
      if (t?.isTexture !== true || !plain(t)) continue;
      let by = first.get(t.source);
      if (!by) first.set(t.source, (by = new Map()));
      const key = laying(t), one = by.get(key);
      if (!one) by.set(key, t); else if (one !== t) slots[k] = one;
    }
  }
  return root;
}
