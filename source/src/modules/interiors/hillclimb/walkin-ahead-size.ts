import * as THREE from 'three/webgpu';
import type { Load } from '../hero.ts';

type Any = any;

export function weightOf(t: THREE.Texture): number {
  const x = t as Any, img = (Array.isArray(x.image) ? x.image[0] : x.image) as Any;
  const w = img?.width ?? x.mipmaps?.[0]?.width ?? 0, h = img?.height ?? x.mipmaps?.[0]?.height ?? 0;
  if (!(w > 0 && h > 0)) return 0;
  const layers = (img?.depth ?? 1) * (Array.isArray(x.image) ? x.image.length : 1);
  if (x.isCompressedTexture) {
    let n = 0;
    for (const m of x.mipmaps ?? []) n += m.data?.byteLength || THREE.TextureUtils.getByteLength(Math.max(4, m.width ?? 4), Math.max(4, m.height ?? 4), t.format, t.type) * layers;
    return n || (w * h * 4) / 3;
  }
  const base = img?.data?.byteLength || w * h * layers * (t.type === THREE.FloatType ? 16 : t.type === THREE.HalfFloatType ? 8 : t.format === THREE.RedFormat ? 1 : 4);
  return Math.round(base * (t.generateMipmaps && t.minFilter !== THREE.NearestFilter && t.minFilter !== THREE.LinearFilter ? 4 / 3 : 1));
}

const drawnOnly = (t: Any) => t?.isTexture === true && !t.isRenderTargetTexture && !t.isDepthTexture && !t.isFramebufferTexture && !t.isStorageTexture && !t.isVideoTexture && !t.isExternalTexture && !t.isCubeTexture && !t.isHTMLTexture;

export function texturesIn(mat: THREE.Material, out = new Set<THREE.Texture>()): Set<THREE.Texture> {
  for (const k in mat) {
    const v = (mat as Any)[k];
    if (!v || typeof v !== 'object') continue;
    if (v.isTexture) { if (drawnOnly(v)) out.add(v); }
    else if (v.isNode && typeof v.traverse === 'function') {
      try { v.traverse((n: Any) => { const t = n.isTextureNode ? n.value : null; if (drawnOnly(t)) out.add(t); }); } catch {   }
    }
  }
  return out;
}

const materialsOf = (m: THREE.Mesh): THREE.Material[] => (Array.isArray(m.material) ? m.material : [m.material]);

export function weigh(root: THREE.Object3D, extra: (m: THREE.Material, out: Set<THREE.Texture>) => void = () => {}) {
  const bufs = new Set<object>(), mats = new Set<THREE.Material>(), tex = new Set<THREE.Texture>();
  let geometry = 0, texture = 0;
  const buf = (a: Any) => { const b = a?.isInterleavedBufferAttribute ? a.data : a; if (!b || bufs.has(b)) return; bufs.add(b); geometry += b.array?.byteLength ?? 0; };
  root.traverse((o) => {
    const m = o as THREE.InstancedMesh;
    if (!m.isMesh || !m.geometry?.attributes) return;
    buf(m.geometry.index); buf(m.instanceMatrix);
    for (const k in m.geometry.attributes) buf(m.geometry.attributes[k]);
    for (const mat of materialsOf(m)) if (mat && !mats.has(mat)) { mats.add(mat); texturesIn(mat, tex); extra(mat, tex); }
  });
  for (const t of tex) texture += weightOf(t);
  return { geometry, texture, total: geometry + texture };
}

function litTextures(m: THREE.Material, out: Set<THREE.Texture>) {
  const rig = (m as unknown as { look?: { layers?: { rig?: { field?: THREE.Texture; night?: { field?: THREE.Texture | null } | null } } } }).look?.layers?.rig;
  if (rig?.field) out.add(rig.field);
  if (rig?.night?.field) out.add(rig.night.field);
}

export const weightOfLoad = (l: Pick<Load, 'group' | 'v' | 'i'>) => weigh(l.group, litTextures).total + l.v.byteLength + l.i.byteLength;
