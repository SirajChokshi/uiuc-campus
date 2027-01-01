import type { Cover } from '../../core/blocks-pixels.ts';

type Json = any;
export interface Guess { srgb: boolean; cover: Cover; name: string }

const merge = (a: Cover, b: Cover): Cover => (a === b ? a : a === 'plain' || b === 'plain' ? 'plain' : 'blend');

export function guessUses(json: Json, skip: (material: string) => boolean = () => false) {
  const out = new Map<number, Guess>(), off = new Set<number>();
  const imageOf = (ref: Json): number | undefined => {
    const t = ref && json.textures?.[ref.index];
    return t ? t.extensions?.EXT_texture_webp?.source ?? t.source : undefined;
  };
  const use = (ref: Json, srgb: boolean, cover: Cover) => {
    const i = imageOf(ref);
    if (i === undefined) return;
    const g = out.get(i);
    if (g) { g.cover = merge(g.cover, cover); g.srgb ||= srgb; return; }
    const t = json.textures[ref.index];
    out.set(i, { srgb, cover, name: `${t.name ?? ''} ${json.images?.[i]?.name ?? ''} ${json.images?.[i]?.uri ?? ''}` });
  };
  const used = new Set<number>();
  for (const m of json.meshes ?? []) for (const p of m.primitives ?? []) if (p.material !== undefined) used.add(p.material);
  for (const k of used) {
    const m = json.materials?.[k];
    if (!m) continue;
    const pbr = m.pbrMetallicRoughness ?? {};
    if (skip(m.name ?? '')) {
      for (const ref of [pbr.baseColorTexture, pbr.metallicRoughnessTexture, m.normalTexture, m.occlusionTexture, m.emissiveTexture]) { const i = imageOf(ref); if (i !== undefined) off.add(i); }
      continue;
    }
    const cut = m.alphaCutoff ?? 0.5;
    use(pbr.baseColorTexture, true, m.alphaMode === 'MASK' && cut > 0 ? Math.min(0.95, cut) : m.alphaMode === 'BLEND' ? 'blend' : 'plain');
    use(m.emissiveTexture, true, 'plain');
    for (const ref of [pbr.metallicRoughnessTexture, m.normalTexture, m.occlusionTexture]) use(ref, false, 'plain');
  }
  for (const i of off) out.delete(i);
  return out;
}
