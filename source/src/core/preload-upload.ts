import type * as THREE from 'three/webgpu';
import { uploadable } from './kept-images.ts';
import type { Preload } from './preload-pace.ts';

type Any = any;
const VERTEX = 1, INDEX = 2;
const SLOTS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap', 'lightMap', 'bumpMap', 'specularMap', 'specularIntensityMap', 'specularColorMap',
  'clearcoatMap', 'clearcoatNormalMap', 'clearcoatRoughnessMap', 'sheenColorMap', 'sheenRoughnessMap', 'transmissionMap', 'thicknessMap', 'iridescenceMap', 'anisotropyMap'];

export function canUpload(renderer: unknown) {
  const r = renderer as Any, G = r?._geometries;
  return r?.backend?.isWebGPUBackend === true && r._initialized !== false && typeof r.initTexture === 'function' && typeof r._textures?.has === 'function'
    && typeof G?.initGeometry === 'function' && typeof G.updateAttribute === 'function' && typeof r.backend.getBufferAttribute === 'function';
}

export interface UploadPlan {
  extra?: Iterable<THREE.Texture>;
  skip?: (m: THREE.Mesh) => boolean;
  hold?: (t: THREE.Texture) => boolean;
  geometry?: number;
}

export function texturesUnder(root: THREE.Object3D, skip?: (m: THREE.Mesh) => boolean) {
  return [...new Set(slotsUnder(root, new Set(), skip).map(([m, k]) => m[k] as THREE.Texture))];
}
function slotsUnder(root: THREE.Object3D, geos: Set<THREE.BufferGeometry>, skip?: (m: THREE.Mesh) => boolean) {
  const slots: [Any, string][] = [], mats = new Set<THREE.Material>();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || !m.geometry || (m as THREE.SkinnedMesh).isSkinnedMesh || skip?.(m)) return;
    geos.add(m.geometry);
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) {
      if (!mat || mats.has(mat)) continue;
      mats.add(mat);
      for (const k of SLOTS) if ((mat as Any)[k]?.isTexture) slots.push([mat, k]);
    }
  });
  return slots;
}

const bytesOf = (t: Any) => (t.image?.data?.byteLength ?? (t.image?.width ?? 0) * (t.image?.height ?? 0) * 4) as number;
const stored = (T: Any, t: THREE.Texture) => T.has(t) && T.get(t).isDefaultTexture === false;
const sendable = (t: Any) => t?.isTexture === true && t.version > 0 && t.source?.dataReady !== false && !t.isRenderTargetTexture && !t.isCompressedTexture && !t.isCubeTexture && !t.isVideoTexture && !t.isStorageTexture && !t.onUpdate && t.image?.width > 0
  && (t.isDataTexture ? t.image.data?.byteLength > 0 : uploadable(t));

export async function uploadAhead(renderer: unknown, root: THREE.Object3D, pace: Preload, plan: UploadPlan = {}): Promise<number> {
  if (!canUpload(renderer)) return 0;
  const r = renderer as Any, G = r._geometries, A = G.attributes, T = r._textures;
  const geos = new Set<THREE.BufferGeometry>(), slots = slotsUnder(root, geos, plan.skip), seen = new Set<THREE.Texture>();
  for (const t of plan.extra ?? []) slots.push([{ t }, 't']);

  let total = 0;
  const send = async (f: () => void, bytes: number) => {
    await pace.run(() => { if (pace.dropped) return; try { f(); total += bytes; } catch (err) { console.warn('[preload] upload', err); } }, bytes);
  };
  try {
    for (const g of geos) {
      if (pace.dropped) return total;
      const list: [Any, number][] = Object.values(g.attributes).map((a) => [a, VERTEX]);
      if (g.index) list.push([g.index, INDEX]);
      for (const [a, type] of list) {
        const b = r.backend.getBufferAttribute(a), n = b?.array?.byteLength ?? 0;
        if (!n || b.isStorageBufferAttribute || b.isStorageInstancedBufferAttribute || (A?.has?.(b) && A.get(b).version !== undefined)) continue;
        await send(() => {
          if (!G.has(g)) G.initGeometry(g);
          G.updateAttribute(a, type);
        }, n * (plan.geometry ?? 1));
      }
    }
    for (const [m, k] of slots) {
      if (pace.dropped) return total;
      const t: THREE.Texture = m[k];
      if (!t || seen.has(t)) continue;
      seen.add(t);
      if (stored(T, t) || !sendable(t) || plan.hold?.(t)) continue;
      await send(() => { if (m[k] === t && !stored(T, t) && sendable(t) && !plan.hold?.(t)) r.initTexture(t); }, bytesOf(t));
    }
  } catch (err) { console.warn('[preload] upload', err); }
  return total;
}

export async function uploadOne(renderer: unknown, t: THREE.Texture, pace: Preload) {
  if (!canUpload(renderer)) return;
  const r = renderer as Any, T = r._textures;
  if (stored(T, t) || !sendable(t)) return;
  await pace.run(() => { if (!pace.dropped && !stored(T, t) && sendable(t)) try { r.initTexture(t); } catch (err) { console.warn('[preload] upload', err); } }, bytesOf(t));
}
