
import type { AssetEntry } from '../assets.ts';
import type { TexelPlan } from '../texel-fit.ts';

type Obj = Record<string, any>;

export const CHARACTER_EDGE = { normal: 1024, data: 512 } as const;

const EDGE: Record<string, number> = { normalTexture: CHARACTER_EDGE.normal, metallicRoughnessTexture: CHARACTER_EDGE.data, occlusionTexture: CHARACTER_EDGE.data };
const KEPT_NAME = /hair|brow|lash|beard|strand|fringe|eye|cornea|iris/i;
const KEPT_SURFACE = new Set(['hair', 'cards', 'fringe', 'lashes', 'cornea', 'wet', 'shade', 'iris', 'eye']);

export function fitsCharacter(e: AssetEntry, path: string) {
  if (e?.category !== 'characters') return false;
  const x = e.extra ?? {}, role = [x.role, e.subcategory].find((r) => typeof r === 'string') as string | undefined;
  if (role ? role.includes('player') : e.tags?.includes('player')) return false;
  if (x.default_player) return false;
  const levels = (e.lods ?? []).filter((l) => l.path);
  if (levels.length < 2) return false;
  const far = levels.find((l) => l.level === x.crowd_lod) ?? levels.reduce((a, b) => (b.level > a.level ? b : a));
  return path !== far.path && levels.some((l) => l.path === path);
}

const imageOf = (g: Obj, i: number): unknown => { const t = g.textures?.[i]; return t?.extensions?.EXT_texture_webp?.source ?? t?.extensions?.EXT_texture_avif?.source ?? t?.source; };

export function characterCaps(g: Obj, cap: number): number[] {
  const caps: number[] = [];
  const walk = (o: Obj, keep: boolean) => {
    for (const k of Object.keys(o)) {
      const v = o[k];
      if (!v || typeof v !== 'object' || Array.isArray(v) || k === 'extras') continue;
      if (typeof v.index !== 'number' || !/texture$/i.test(k)) { walk(v, keep); continue; }
      const i = imageOf(g, v.index);
      if (typeof i !== 'number') continue;
      const edge = keep || !Object.prototype.hasOwnProperty.call(EDGE, k) ? cap : Math.min(cap, EDGE[k]);
      caps[i] = Math.max(caps[i] ?? 0, edge);
    }
  };
  for (const m of Array.isArray(g.materials) ? g.materials : []) {
    if (!m || typeof m !== 'object') continue;
    const x: Obj = m.extras ?? {};
    const keep = KEPT_NAME.test(String(m.name ?? '')) || KEPT_SURFACE.has(x.surface) || KEPT_SURFACE.has(x.role) || x.packed === 'orc' || (m.alphaMode ?? 'OPAQUE') !== 'OPAQUE';
    walk(m, keep);
  }
  return caps;
}

export const characterPlan: TexelPlan = (parser, cap) => {
  let caps: number[] = [];
  try { caps = characterCaps(parser.json as Obj, cap); } catch {   }
  return { caps, start: () => null, done: () => null };
};
