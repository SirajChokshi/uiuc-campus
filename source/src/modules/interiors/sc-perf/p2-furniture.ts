



import * as THREE from 'three/webgpu';
import type { AssetEntry } from '../../../core/assets.ts';
import { remakeOf, watchingImages } from '../../../core/kept-images.ts';
import { sharedEntry } from '../../../core/shared-images.ts';
import { compressTexture, type Offer } from '../../../core/slim/compress.ts';
import type { Ctx } from '../../../core/types.ts';

type Mat = THREE.MeshStandardNodeMaterial & { transmission?: number };
type Tex = THREE.Texture & { isCompressedTexture?: boolean; isDataTexture?: boolean; isVideoTexture?: boolean };

const LIGHT = /light[_ -]?map|daylight|irradiance|baked[_ -]?light|rgbm|rgbe/i;
const BRIGHTEST = 4;

export const borrowed = (a: Pick<AssetEntry, 'id' | 'category'> | undefined) => !!a && a.category === 'furniture' && a.id.startsWith('furn_home_');

export const restsAlone = (a: Pick<AssetEntry, 'id' | 'category'>) => borrowed(a) && watchingImages();

const custom = (m: Mat) => !!(m.colorNode || m.opacityNode || m.maskNode || m.normalNode || m.roughnessNode || m.metalnessNode || m.aoNode || m.emissiveNode);

function reads(m: Mat, slot: string): number | null {
  switch (slot) {
    case 'map': return m.transparent || m.alphaTest > 0 || m.alphaHash || m.alphaToCoverage || m.transmission || custom(m) ? 15 : 7;
    case 'emissiveMap': case 'normalMap': return custom(m) ? 15 : 7;
    case 'aoMap': return custom(m) ? 15 : 1;
    case 'roughnessMap': case 'metalnessMap': return custom(m) ? 15 : 6;
    case 'alphaMap': case 'bumpMap': case 'clearcoatMap': case 'clearcoatNormalMap': case 'clearcoatRoughnessMap':
    case 'sheenColorMap': case 'sheenRoughnessMap': case 'specularMap': case 'specularColorMap': case 'specularIntensityMap':
    case 'iridescenceMap': case 'iridescenceThicknessMap': case 'anisotropyMap': return 15;
    default: return null;
  }
}

function fits(t: Tex) {
  if (t.isCompressedTexture || t.isDataTexture || t.isVideoTexture || t.isRenderTargetTexture || !t.version || t.mipmaps.length || t.onUpdate) return false;
  if (t.type !== THREE.UnsignedByteType || t.format !== THREE.RGBAFormat || t.mapping !== THREE.UVMapping || !t.generateMipmaps) return false;
  if (t.magFilter === THREE.NearestFilter || t.minFilter !== THREE.LinearMipmapLinearFilter || t.userData.exact || t.userData.keepPixels || LIGHT.test(t.name)) return false;
  const e = sharedEntry(t.source);
  return e ? e.open && !e.fills && !e.file : !!remakeOf(t.source);
}

export function plainMaps(root: THREE.Object3D) {
  const out = new Map<object, { list: Tex[]; offer: Offer }>(), spared = new Set<object>(), seen = new Set<THREE.Material>();
  root.traverse((o) => {
    const mat = (o as THREE.Mesh).material;
    if (!mat) return;
    for (const m of [mat].flat() as Mat[]) {
      if (seen.has(m)) continue;
      seen.add(m);
      for (const slot in m) {
        const t = (m as unknown as Record<string, Tex | null>)[slot];
        if (!t?.isTexture) continue;
        const mask = reads(m, slot);
        if (mask === null || !fits(t) || (slot === 'emissiveMap' && m.emissiveIntensity * Math.max(m.emissive.r, m.emissive.g, m.emissive.b) > BRIGHTEST)) { spared.add(t.source); continue; }
        let had = out.get(t.source);
        if (!had) out.set(t.source, (had = { list: [], offer: { fixed: true, mask: 0 } }));
        had.offer.mask! |= mask;
        if (!had.list.includes(t)) had.list.push(t);
      }
    }
  });
  for (const s of spared) out.delete(s);
  return [...out.values()];
}

export function packPlainMaps(ctx: Pick<Ctx, 'config'>, root: THREE.Object3D, offer: (t: THREE.Texture, o: Offer) => void = compressTexture) {
  if (ctx.config?.params?.get('bc') === 'off') return 0;
  const all = plainMaps(root);
  for (const { list, offer: how } of all) for (const t of list) offer(t, how);
  return all.length;
}
