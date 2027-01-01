
import type * as THREE from 'three/webgpu';
import { compressTexture } from '../../../core/slim/compress.ts';

type Slots = Record<string, unknown>;
type Tex = THREE.Texture & { isCompressedTexture?: boolean; isDataTexture?: boolean; isRenderTargetTexture?: boolean };
interface Twin { t: THREE.Texture; pool: Map<string, Twin>; key: string; users: number }

const pools = new WeakMap<object, Map<string, Twin>>();
const adopted = new WeakMap<THREE.Object3D, () => void>();

const laying = (t: THREE.Texture) => [t.repeat.x, t.repeat.y, t.offset.x, t.offset.y, t.center.x, t.center.y, t.rotation, t.channel, t.colorSpace,
  t.wrapS, t.wrapT, t.magFilter, t.minFilter, t.anisotropy, t.mapping, t.format, t.type, +t.generateMipmaps, +t.flipY, +t.premultiplyAlpha].join();

const shareable = (t: Tex) => t.matrixAutoUpdate && t.version > 0 && !t.isCompressedTexture && !t.isDataTexture && !t.isRenderTargetTexture
  && !t.mipmaps.length && !t.onUpdate && !!(t.image as { width?: number } | null)?.width;

function materialsOf(root: THREE.Object3D) {
  const out = new Set<THREE.Material>();
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material;
    if (Array.isArray(m)) for (const x of m) out.add(x); else if (m) out.add(m);
  });
  return out;
}

export function slimModel<T extends THREE.Object3D | null>(root: T): T {
  if (!root || adopted.has(root)) return root;
  const mine = new Set<Twin>(), back: [Slots, string, THREE.Texture, THREE.Texture][] = [];
  for (const mat of materialsOf(root)) {
    const m = mat as unknown as Slots;
    for (const k of Object.keys(m)) {
      const t = m[k] as Tex | null;
      if (!t?.isTexture || !shareable(t)) continue;
      let pool = pools.get(t.source);
      if (!pool) pools.set(t.source, (pool = new Map()));
      const key = laying(t);
      let w = pool.get(key);
      if (!w) {
        const c = t.clone();
        c.needsUpdate = true;
        pool.set(key, (w = { t: c, pool, key, users: 0 }));
        compressTexture(c, { fixed: true });
      }
      if (!mine.has(w)) { mine.add(w); w.users++; }
      m[k] = w.t;
      back.push([m, k, t, w.t]);
    }
  }
  adopted.set(root, () => {
    for (const [m, k, t, c] of back) if (m[k] === c) m[k] = t;
    for (const w of mine) if (--w.users === 0) { w.pool.delete(w.key); w.t.dispose(); }
  });
  return root;
}

export function unslimModel(root: THREE.Object3D) {
  adopted.get(root)?.();
  adopted.delete(root);
}
