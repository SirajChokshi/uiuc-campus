
import type * as THREE from 'three/webgpu';
import { sharedEntry } from '../../core/shared-images.ts';

type Slots = Record<string, unknown>;
interface Twin { t: THREE.Texture; users: number }

const pools = new WeakMap<object, Map<string, Twin>>();
const laying = (t: THREE.Texture) =>
  [t.repeat.x, t.repeat.y, t.offset.x, t.offset.y, t.center.x, t.center.y, t.rotation, t.channel, t.colorSpace, t.wrapS, t.wrapT, t.magFilter, t.minFilter, +t.generateMipmaps, +t.flipY, +t.premultiplyAlpha].join();

export function shareTwins(mats: Iterable<THREE.Material>) {
  const mine = new Map<Twin, string>();
  let back: [Slots, string, THREE.Texture, THREE.Texture][] | null = [];
  const of = new Map<THREE.Texture, Twin | null>();
  for (const mat of mats) {
    const m = mat as unknown as Slots;
    for (const k of Object.keys(m)) {
      const t = m[k] as THREE.Texture | null;
      if (!t?.isTexture) continue;
      let w = of.get(t);
      if (w === undefined) {
        w = null;
        if (t.matrixAutoUpdate && t.version > 0 && !(t as THREE.CompressedTexture).isCompressedTexture && (t.image as ImageBitmap | null)?.width && sharedEntry(t.source)) {
          let pool = pools.get(t.source);
          if (!pool) pools.set(t.source, (pool = new Map()));
          const key = laying(t);
          w = pool.get(key)!;
          if (!w) { const c = t.clone(); c.needsUpdate = true; pool.set(key, (w = { t: c, users: 0 })); }
          if (!mine.has(w)) { w.users++; mine.set(w, key); }
        }
        of.set(t, w);
      }
      if (w) { m[k] = w.t; back!.push([m, k, t, w.t]); }
    }
  }
  return () => {
    if (!back) return;
    for (const [m, k, t, c] of back) if (m[k] === c) m[k] = t;
    back = null;
    for (const [w, key] of mine) if (--w.users === 0) { pools.get(w.t.source)?.delete(key); w.t.dispose(); }
    mine.clear();
  };
}
