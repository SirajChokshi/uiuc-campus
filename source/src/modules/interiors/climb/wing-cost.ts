import * as THREE from 'three/webgpu';
import type { WingCost } from './wing-spec.ts';

export interface Measured { draws: number; triangles: number; images: Map<object, number> }

function textureBytes(t: THREE.Texture) {
  const mips = t.mipmaps as { data?: ArrayBufferView | null; width?: number; height?: number }[] | undefined;
  const img = (Array.isArray(t.image) ? t.image[0] : t.image) as { width?: number; height?: number; depth?: number; data?: ArrayBufferView } | undefined;
  const layers = img?.depth ?? 1;
  if (mips?.length && (t as THREE.CompressedTexture).isCompressedTexture) {
    return mips.reduce((n, m) => n + (m.data?.byteLength || (m.width && m.height ? THREE.TextureUtils.getByteLength(m.width, m.height, t.format, t.type) * layers : 0)), 0);
  }
  if (!img?.width || !img.height) return 0;
  const per = t.type === THREE.FloatType ? 16 : t.type === THREE.HalfFloatType ? 8 : t.format === THREE.RedFormat ? 1 : 4;
  const base = img.data?.byteLength || img.width * img.height * layers * per;
  return Math.round(base * (t.generateMipmaps && t.minFilter !== THREE.NearestFilter && t.minFilter !== THREE.LinearFilter ? 4 / 3 : 1));
}
const isMap = (t: THREE.Texture | null | undefined): t is THREE.Texture => !!t?.isTexture && !t.isRenderTargetTexture && !(t as THREE.CubeTexture).isCubeTexture && !(t as THREE.DataTexture).isDataTexture;

export function measure(roots: readonly THREE.Object3D[], pics: Iterable<THREE.Texture> = []): Measured {
  const out: Measured = { draws: 0, triangles: 0, images: new Map() }, seen = new Set<THREE.Object3D>();
  const tex = (t: THREE.Texture) => { const k = (t.source?.data ?? t.source ?? t) as object; if (!out.images.has(k)) out.images.set(k, textureBytes(t)); };
  const visit = (o: THREE.Object3D) => {
    if (seen.has(o) || o.name === 'casters') return;
    seen.add(o);
    const m = o as THREE.Mesh;
    if (m.isMesh && m.geometry) {
      const g = m.geometry, n = (m as THREE.InstancedMesh).isInstancedMesh ? (m as THREE.InstancedMesh).count : 1;
      const count = Math.min(g.index?.count ?? g.attributes.position?.count ?? 0, g.drawRange.count);
      out.draws += Array.isArray(m.material) ? Math.max(1, g.groups.length) : 1;
      out.triangles += Math.round(count / 3) * n;
      for (const s of [m.material].flat()) if (s) for (const t of Object.values(s) as THREE.Texture[]) if (isMap(t)) tex(t);
    }
    for (const c of o.children) visit(c);
  };
  for (const r of roots) visit(r);
  for (const t of pics) tex(t);
  return out;
}

export function measuredCost(list: Iterable<Measured>): WingCost {
  const out = { draws: 0, triangles: 0, textureMB: 0 }, images = new Map<object, number>();
  for (const m of list) {
    out.draws += m.draws; out.triangles += m.triangles;
    for (const [k, b] of m.images) images.set(k, b);
  }
  for (const b of images.values()) out.textureMB += b / 1e6;
  return out;
}
