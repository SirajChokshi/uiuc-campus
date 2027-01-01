import type { AssetEntry } from '../../core/assets.ts';
import type { Quality } from '../../core/types.ts';
import type { DecalAnchor, DecalInfo } from './api.ts';

export interface Preset {
    range: number;
    perMetre: number;
    cap: number;
    atlas: number; tall: number; tile: number; density: number;
    relief: boolean;
}
export const PRESETS: Record<Quality, Preset> = {
  low: { range: 35, perMetre: 22, cap: 300, atlas: 1024, tall: 1024, tile: 128, density: 100, relief: false },
  medium: { range: 60, perMetre: 32, cap: 1200, atlas: 2048, tall: 2048, tile: 320, density: 200, relief: true },
  high: { range: 90, perMetre: 45, cap: 3000, atlas: 4096, tall: 2048, tile: 768, density: 300, relief: true },
  ultra: { range: 130, perMetre: 60, cap: 5000, atlas: 4096, tall: 4096, tile: 1024, density: 480, relief: true },
};

export type Orient = 'free' | 'along' | 'upright' | 'fixed';
export type Blend = 'multiply' | 'cover';
export type Side = 'ground' | 'wall';
type Rect = [number, number, number, number];
export interface Maps { base: string; normal?: string; orm?: string; rough?: string; surface?: string }
export interface Source { res: number; maps: Maps }

export interface Decal extends Omit<DecalInfo, 'uv' | 'blend' | 'color'> {
  blend: Blend;
  color: string;
  uv: Rect;
  names: string[];
  orient: Orient;
  opacity: number;
  layer: number;
  explicit: boolean;
  mode: Blend | 'auto';
  turned: boolean;
  dx: boolean;
  solid: boolean;
  spare: boolean;
  only?: Side;
  roughness: number;
  crop: Rect;
  sources: Source[];
  px: Rect;
  state: 'idle' | 'loading' | 'ready' | 'failed';
}

interface AtlasMeta {
  id: string; kind: string; blend: Blend; surface: DecalInfo['surface']; orient: Orient; anchor: DecalAnchor;
  size_m: [number, number]; opacity?: number; tags?: string[]; explicit?: boolean; uv: Rect; avg_color?: string;
}

interface Traits { kind: string; re: RegExp; surface: DecalInfo['surface']; orient: Orient; anchor?: DecalAnchor; dark?: boolean; layer?: number }
const G = 'ground', W = 'wall', A = 'any';
const TRAITS: Traits[] = [
  { kind: 'drain', re: /(^|_)(storm_)?(drain|drains|grate|gully|scupper)(_|$)/, surface: G, orient: 'fixed', layer: 1.5 },
  { kind: 'hatch', re: /(^|_)(hatch|vault)(_|$)/, surface: G, orient: 'fixed', layer: 1.5 },
  { kind: 'manhole', re: /manhole|(utility|access)_cover/, surface: G, orient: 'fixed', layer: 1.5 },
  { kind: 'crosswalk', re: /cross_?walk|zebra|pedestrian_crossing/, surface: G, orient: 'fixed', layer: 1.2 },
  { kind: 'lane_line_double', re: /double.*(yellow|line)|line.*double/, surface: G, orient: 'fixed', layer: 1.2 },
  { kind: 'lane_arrow', re: /(lane|road|turn|street)_?arrow|^arrow/, surface: G, orient: 'fixed', layer: 1.2 },
  { kind: 'lane_line', re: /lane_?(line|marking|stripe|dash)|stop_(line|bar)|road_?line/, surface: G, orient: 'fixed', layer: 1.2 },
  { kind: 'bike_symbol', re: /(bike|bicycle|cycle).*symbol|sharrow/, surface: G, orient: 'fixed', layer: 1.2 },
  { kind: 'broken_slab', re: /(broken|cracked)_?(slab|sidewalk)|(slab|sidewalk)_?(crack|break)/, surface: G, orient: 'upright', dark: true, layer: 1 },
  { kind: 'patch', re: /(road|asphalt|repair|tar|tarmac)_?patch|patch_?(repair|asphalt)/, surface: G, orient: 'upright', layer: 0.5 },
  { kind: 'scuff', re: /scuff|scrape|abrasion/, surface: A, orient: 'free', dark: true, layer: 1.5 },
  { kind: 'poster_remnant', re: /remnant|(paper|poster|glue)_(scrap|residue)|torn_paper/, surface: W, orient: 'upright', layer: 2 },
  { kind: 'poster_cluster', re: /(poster|flyer).*(cluster|group|stack|collage|overlap|mashup)|(cluster|group).*(poster|flyer)/, surface: W, orient: 'fixed' },
  { kind: 'poster', re: /poster|flyer|flier|placard|(^|_)notice|^sign_paper/, surface: W, orient: 'fixed' },
  { kind: 'leaves_edge', re: /(leaf|leaves).*(edge|gutter|curb|kerb|line|strip)|(edge|gutter|curb|kerb).*(leaf|leaves)/, surface: G, orient: 'along', layer: 4 },
  { kind: 'leaves_pile', re: /(leaf|leaves).*(pile|heap|dense|cluster)|(pile|heap).*(leaf|leaves)/, surface: G, orient: 'free', layer: 4 },
  { kind: 'leaves', re: /(^|_)(leaf|leaves)|foliage|litter_fall/, surface: G, orient: 'free', layer: 4 },
  { kind: 'gum', re: /(^|_)gum|chewing/, surface: G, orient: 'free', layer: 2 },
  { kind: 'tyre_curve', re: /(tire|tyre|skid|drift).*(curv|turn|(^|_)arc|donut)|(curv|donut).*(tire|tyre|skid)/, surface: G, orient: 'free', dark: true, layer: 0 },
  { kind: 'tyre_mud', re: /(tire|tyre).*(mud|dirt|dust|print|tread|rut|soil|sand)|(mud|dirt|dust).*(tire|tyre)|^rut/, surface: G, orient: 'along', dark: true, layer: 0 },
  { kind: 'tyre_wear', re: /(tire|tyre|wheel|lane|road)_?wear|wheel_path/, surface: G, orient: 'along', dark: true, layer: 0 },
  { kind: 'tyre', re: /tire|tyre|skid|burnout|brak(e|ing)|rubber_mark/, surface: G, orient: 'along', dark: true, layer: 0 },
  { kind: 'crack_seal', re: /(crack|asphalt|joint)_?seal|seal(ed|ant)?_?crack|(^|_)tar(_|$|line|snake)|crack_?fill|overband/, surface: G, orient: 'along', dark: true, layer: 0 },
  { kind: 'crack_web', re: /crack.*(web|net|alligator|patch|map|craze|cluster|field|fatigue)|(web|net|patch|fatigue).*crack|alligator|crazing/, surface: G, orient: 'free', dark: true, layer: 0 },
  { kind: 'pothole', re: /pothole|pot_hole|spall|(asphalt|road|concrete)_?damage/, surface: G, orient: 'free', layer: 1 },
  { kind: 'crack', re: /crack|fissure|fracture/, surface: A, orient: 'along', dark: true, layer: 0 },
  { kind: 'leak_base', re: /rising|(^|_)damp(_|$|ness)|(base|bottom|splash|splashback)_?(grime|dirt|stain|leak|wear)|(leak|grime|dirt|stain)_?(base|bottom)|splash_?back/, surface: W, orient: 'upright', anchor: 'bottom', dark: true, layer: 0 },
  { kind: 'leak_salt', re: /(leak|drip|streak|runoff).*(salt|efflor|lime|mineral|calc)|(salt|efflor|lime|mineral).*(leak|drip|streak|runoff)|^efflor/, surface: W, orient: 'upright', anchor: 'top', layer: 0 },
  { kind: 'leak_drip', re: /(leak|rust|streak).*(single|thin|narrow|pipe)|(pipe|thin|narrow)_?(leak|drip|streak)|rust_?drip|^drips?(_|$)/, surface: W, orient: 'upright', anchor: 'top', dark: true, layer: 0 },
  { kind: 'leak', re: /leak|streak|run_?off|seep|drips?(_|$)|rain_stain|water_?mark|window_stain|sill_stain/, surface: W, orient: 'upright', anchor: 'top', dark: true, layer: 0 },
  { kind: 'stain_oil', re: /(^|_)(oil|grease|fuel|petrol|diesel)/, surface: G, orient: 'free', dark: true, layer: 0 },
  { kind: 'stain_moss', re: /moss|algae|lichen|mold|mould|mildew/, surface: A, orient: 'free', layer: 0 },
  { kind: 'stain_salt', re: /(^|_)(salt|chalk|lime(scale)?(_|$)|mineral|efflor|dust|calcium)/, surface: A, orient: 'free', layer: 0 },
  { kind: 'stain_dirt', re: /dirt|grime|(^|_)mud|soot|filth|muck|smudge|weather(ing|ed)/, surface: A, orient: 'free', dark: true, layer: 0 },
  { kind: 'stain', re: /stain|spill|splat|splash|(^|_)(wet|spots?|marks?)(_|$)|smear|blotch|water/, surface: A, orient: 'free', dark: true, layer: 0 },
];
const BY_KIND = new Map(TRAITS.map((t) => [t.kind, t]));
const norm = (s: unknown) => (typeof s === 'string' ? s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') : '');
const traits = (name: string) => BY_KIND.get(name) ?? TRAITS.find((t) => t.re.test(name));
export const canonical = (name: string) => traits(norm(name))?.kind;
const family = (kind: string) => kind.split('_')[0];
const GENERAL = new Set(['stain', 'stain_dirt', 'crack', 'leak', 'tyre', 'leaves', 'poster']);
const VAGUE = /^((decals?|generic|misc|other|default|general|weathering|damage|wear|ground|wall|road|street|surface|grunge|overlay|wall_decal)_?)+$/;

function classify(given: string, id: string, words: string): Traits | undefined {
  const t = given ? traits(given) : undefined, own = traits(id);
  if (!t) return given ? undefined : own;
  if (!GENERAL.has(t.kind)) return t;
  for (const text of [id, words]) {
    if (!text) continue;
    const f = traits(`${given}_${text}`), g = traits(text);
    for (const c of [f, g]) {
      if (!c || c.kind === t.kind || c.kind === 'stain') continue;
      const exact = family(c.kind) === family(t.kind) && !GENERAL.has(c.kind);
      const filed = family(t.kind) === 'stain' && (family(c.kind) === 'stain' || family(c.kind) === 'leak' || c.kind === 'scuff');
      if (exact || filed) return c;
    }
  }
  return t;
}

const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const pickMap = (m: Record<string, string>, ...k: string[]) => k.map((n) => m[n]).find((v) => typeof v === 'string' && v);
function mapsOf(m?: Record<string, string>): Maps | null {
  const base = m && pickMap(m, 'basecolor', 'base_color', 'baseColor', 'albedo', 'diffuse', 'color', 'diff', 'rgba');
  const dxn = m && !pickMap(m, 'normal', 'normal_gl', 'normalgl', 'nor_gl') && pickMap(m, 'normal_dx', 'nor_dx');
  return base ? { base, normal: dxn || pickMap(m, 'normal', 'normal_gl', 'normalgl', 'nor_gl'), orm: pickMap(m, 'orm', 'arm', 'occlusionRoughnessMetallic', 'metallicRoughness', 'metallic_roughness'), rough: pickMap(m, 'roughness'), surface: pickMap(m, 'surface') } : null;
}
const IMAGE = /\.(png|webp|jpe?g|avif)$/i;
function sourcesOf(e: AssetEntry): Source[] {
  const out: Source[] = [], top = mapsOf(e.maps) ?? (IMAGE.test(e.path ?? '') ? { base: e.path } : null);
  for (const [i, l] of (e.lods ?? []).entries()) {
    let maps = mapsOf(l.maps);
    if (maps && top && i === 0 && Object.values(maps).filter(Boolean).length === 1) maps = { ...top, base: maps.base };
    if (!maps && l.path && IMAGE.test(l.path)) maps = { ...(i === 0 ? top : null), ...mapsOf({ ...l.maps, basecolor: l.path }) } as Maps;
    if (maps) out.push({ res: num(l.resolution, 0), maps });
  }
  if (top && !out.some((s) => s.maps.base === top.base)) out.unshift({ res: 0, maps: top });
  return out.every((s) => s.res) ? out.sort((a, b) => b.res - a.res) : out;
}
export const sourceFor = (d: Decal, need: number) => [...d.sources].reverse().find((s) => s.res * Math.max(d.crop[2], d.crop[3]) >= need * 0.8) ?? d.sources[0];

const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
const FULL: Rect = [0, 0, 1, 1];
const fresh = () => ({ uv: [0, 0, 0, 0] as Rect, px: [0, 0, 0, 0] as Rect, state: 'idle' as const });

function single(e: AssetEntry): Decal | null {
  const x = e.extra ?? {}, sources = sourcesOf(e);
  if (!sources.length) return null;
  const sc = e.scale as { tile_size_m?: unknown; size_m?: number[] } | undefined, ts = sc?.tile_size_m ?? x.size_m;
  let size: [number, number] = typeof ts === 'number' ? [ts, ts] : Array.isArray(ts) ? [ts[0], ts[1] ?? ts[0]]
    : Array.isArray(sc?.size_m) ? [sc.size_m[0], Math.max(sc.size_m[1] ?? 0, sc.size_m[2] ?? 0) || sc.size_m[0]] : [1, 1];
  if (!(size[0] > 0 && size[1] > 0)) size = [1, 1];
  const id = norm(e.id).replace(/^(mat_)?decals?_|_?\d+[a-z]?$|_?(v|var|variant)$/g, '');
  const tags = strs(e.tags).map(norm).filter((s) => s && !['decal', 'decals', G, W, A].includes(s));
  const stated = [norm(x.kind), norm(e.subcategory)].find((k) => k && !VAGUE.test(k)), given = stated ?? id;
  let t = classify(stated ?? '', id, norm(e.name));
  const where = norm(x.surface), swap = (k: string) => { t = BY_KIND.get(k); }, text = `${given}_${id}`;
  const asked = /^(ground|floor|road|horizontal)$/.test(where) ? G : /^(walls?|vertical|facade)$/.test(where) ? W : /^(any|both|all)$/.test(where) ? A : undefined;
  const k = t?.kind ?? '', tall = size[1] / size[0];
  if (asked === G && family(k) === 'leak') swap(/(^|_)oil/.test(text) ? 'stain_oil' : k === 'leak_salt' ? 'stain_salt' : k === 'leak_base' ? 'stain_dirt' : 'stain');
  else if (!t && /(^|_)rust/.test(text)) swap(asked === G || tall < 1.4 ? 'stain' : tall > 1.8 ? 'leak_drip' : 'leak');
  else if (asked === W && (k === 'stain' || k === 'stain_dirt') && tall > 1.8) swap('leak');
  else if (k === 'leak' && tall > 2.2) swap('leak_drip');
  const surface = asked ?? t?.surface ?? A;
  let orient: Orient = t?.orient ?? 'fixed';
  if (surface === W && orient === 'free' && (t?.surface === G || k === 'scuff')) orient = 'upright';
  const long = Math.max(size[0], size[1]) / Math.min(size[0], size[1]);
  const edge = t?.kind === 'leaves_edge';
  const strip = orient === 'along';
  if (t?.kind === 'crack' && long < 1.4) orient = 'free';
  const said = x.axis === 'u' || x.axis === 'v' ? x.axis as 'u' | 'v' : undefined, span = said ?? (long < 1.4 ? undefined : size[0] > size[1] ? 'u' : 'v');
  const turned = strip && orient === 'along' && span === (edge ? 'v' : 'u');
  if (turned) size = [size[1], size[0]];
  const relief = num(x.relief_m, num(x.height_depth_m, 0)), wallHeight = num(x.height_m, 0);
  const alpha = norm(x.alpha_mode), how = norm(x.blend), cut = alpha === 'mask' || alpha === 'cutout';
  const blend = how === 'multiply' || alpha === 'multiply' ? 'multiply' : how === 'cover' || how === 'blend' || cut ? 'cover' : t?.dark && !coloured(given, id, tags) ? 'auto' : 'cover';
  const dx = /directx|^dx|normal_dx/i.test(String(x.normal_convention ?? '')) || (!!e.maps && !pickMap(e.maps, 'normal', 'normal_gl', 'normalgl', 'nor_gl') && !!pickMap(e.maps, 'normal_dx', 'nor_dx'));
  const names = [norm(x.kind) || given, ...strs(x.aliases).map(norm)].filter(Boolean);
  return {
    id: e.id, kind: t?.kind ?? (given || e.id), names, tags, size, surface, blend: blend === 'auto' ? 'cover' : blend, mode: blend,
    anchor: (['top', 'bottom', 'center'] as const).find((a) => a === x.anchor) ?? (surface === G ? 'center' : t?.anchor ?? 'center'),
    color: typeof x.avg_color === 'string' ? x.avg_color : '#808080', orient, opacity: Math.min(1, Math.max(0, num(x.opacity, 1))), layer: num(x.layer, t?.layer ?? 3),
    explicit: x.explicit === true || x.default === false || /graffiti/.test(`${given}_${norm(e.id)}`), turned, dx, spare: false, solid: alpha === 'opaque' || t?.kind === 'poster',
    suits: strs(typeof x.suits === 'string' ? [x.suits] : x.suits).map(norm).filter(Boolean),
    ...optional(turned ? (span === 'u' ? 'v' : 'u') : span, wallHeight, relief),
    roughness: num(x.avg_roughness, 0.8), crop: FULL, sources, ...fresh(),
  };
}
const optional = (axis: 'u' | 'v' | undefined, wallHeight: number, relief: number) => ({ ...(axis && { axis }), ...(wallHeight > 0 && { wallHeight }), ...(relief > 0 && { relief }) });
const coloured = (kind: string, id: string, tags: string[]) => /(^|_)(moss|mossy|algae|lichen|rust|rusty)(_|$)/.test([kind, id, ...tags].join('_'));


const OFF_SEASON = /^leaves|_salt$/;

function sheet(e: AssetEntry): Decal[] {
  const list = (e.extra?.decal_atlas as { decals?: AtlasMeta[] } | undefined)?.decals, sources = sourcesOf(e);
  if (!Array.isArray(list) || !sources.length) return [];
  const spare = !!e.extra?.fallback;
  return list.filter((m) => m?.id && m.uv?.length === 4 && !(spare && OFF_SEASON.test(m.kind))).map((m0) => {
    const m = spare && m0.kind === 'stain' && m0.tags?.includes('scuff') ? { ...m0, kind: 'scuff' } : m0, l = m.size_m[0] / m.size_m[1];
    return {
    id: m.id, kind: m.kind, names: [], tags: m.tags ?? [], size: m.size_m, surface: m.surface, blend: m.blend, mode: m.blend, anchor: m.anchor,
    color: m.avg_color ?? '#808080', orient: m.orient, opacity: m.opacity ?? 1, layer: BY_KIND.get(m.kind)?.layer ?? 3, explicit: !!m.explicit,
    suits: [], ...optional(Math.max(l, 1 / l) < 1.4 ? undefined : l > 1 ? 'u' : 'v', 0, 0),
    turned: false, dx: false, solid: false, spare, roughness: 0.85, crop: m.uv, sources, ...fresh(),
  };
  });
}

const SAME: Record<string, string> = { tire: 'tyre', tires: 'tyre', tyres: 'tyre', skid: 'tyre', leaf: 'leaves', cracks: 'crack', leaks: 'leak', stains: 'stain', posters: 'poster', flyer: 'poster', oil: 'stain_oil', moss: 'stain_moss' };

const PER_KIND = 8, MAX_DECALS = 128;
const LIKE: [RegExp, string][] = [[/sidewalk|cement|concrete|render|stucco/, 'concrete'], [/limestone|granite|sandstone|stone/, 'stone'], [/brick/, 'brick'], [/paving|paver|cobble/, 'pavers'], [/asphalt|tarmac/, 'asphalt'], [/plaster|stucco|render/, 'plaster']];
const alike = (m: string) => [m, ...LIKE.filter(([re]) => re.test(m)).map(([, k]) => k)];
export function fits(d: DecalInfo, material: string) {
  if (!d.suits.length || !material) return true;
  const m = alike(norm(material));
  return d.suits.some((s) => alike(s).some((k) => m.includes(k)));
}
export function fitting<D extends DecalInfo>(l: readonly D[], material: string | undefined) {
  if (!material) return l;
  const f = l.filter((d) => fits(d, material));
  return f.length ? f : l;
}
const suits = (d: Decal, on: Side) => (d.only ? d.only === on : d.surface === on || d.surface === A);
function isShared(e: AssetEntry) {
  const x = e.extra ?? {};
  if (e.id === 'roadwear_textures' || x.private === true) return false;
  return !!x.decal_atlas || typeof x.kind === 'string' || typeof x.surface === 'string' || /^(mat_)?decal_/.test(e.id);
}
const isDecal = (e: AssetEntry) => (e.category === 'decals' && isShared(e)) || (e.category === 'materials' && !!e.extra?.hifi && /decal/.test(e.id) && typeof e.extra.kind === 'string' && typeof e.extra.surface === 'string');

export class Catalog {
  readonly all: Decal[];
  private ids = new Map<string, Decal>();
  private gone = new Map<string, string>();
  private picks = new Map<string, Decal[]>();

  constructor(entries: Iterable<AssetEntry>) {
    const own: Decal[] = [], spare: Decal[] = [], perKind = new Map<string, number>(), covered = new Set<string>();
    const list = [...entries].filter(isDecal).sort((a, b) => (a.id < b.id ? -1 : 1));
    for (const e of list) {
      if (e.extra?.decal_atlas) (e.extra.fallback ? spare : own).push(...sheet(e));
      else {
        const d = single(e), key = `${d?.kind}|${d?.surface}`, n = perKind.get(key) ?? 0;
        if (d && n < PER_KIND) { own.push(d); perKind.set(key, n + 1); }
      }
    }
    for (const d of own) if (!d.explicit) for (const on of [G, W] as const) if (suits(d, on)) covered.add(`${d.kind}|${on}`);
    const kept = [...own];
    for (const d of spare) {
      const serves = ([G, W] as const).filter((on) => suits(d, on)), left = serves.filter((on) => !covered.has(`${d.kind}|${on}`));
      if (!left.length) { this.gone.set(d.id, d.kind); continue; }
      if (left.length < serves.length) d.only = left[0];
      kept.push(d);
    }
    const nth = new Map<string, number>(), rank = kept.map((d) => { const n = nth.get(d.kind) ?? 0; nth.set(d.kind, n + 1); return { d, n: n + (d.explicit ? 0.5 : 0) + (d.spare ? 0.25 : 0) }; });
    this.all = rank.sort((p, q) => p.n - q.n).slice(0, MAX_DECALS).map((r) => r.d);
    for (const d of this.all) this.ids.set(d.id, d);
  }

  exactly(kind: string, on: Side): readonly Decal[] {
    const key = `${on}=${kind}`;
    let l = this.picks.get(key);
    if (!l) this.picks.set(key, (l = this.find(kind, on).filter((d) => d.kind === kind && suits(d, on))));
    return l;
  }

  find(kind: string, on?: Side): readonly Decal[] {
    const key = on ? `${on}:${kind}` : kind;
    let l = this.picks.get(key);
    if (l) return l;
    const one = this.ids.get(kind);
    if (one) l = [one];
    else {
      const k = this.gone.get(kind) ?? norm(kind), open = this.all.filter((d) => !d.explicit), alias = canonical(k);
      const by = (...tries: ((d: Decal) => boolean)[]) => {
        for (const f of tries) {
          const r = open.filter(f);
          if (!r.length) continue;
          if (!on) return r;
          const fit = r.filter((d) => suits(d, on)), pool = fit.length ? fit : r, fresh = pool.filter((d) => !d.spare);
          return fresh.length ? fresh : pool;
        }
        return [];
      };
      const known = BY_KIND.get(alias ?? '')?.kind, fam = known && family(known);
      l = k ? by((d) => d.kind === k, (d) => d.names.includes(k), (d) => d.kind === SAME[k], (d) => d.tags.includes(k), (d) => d.kind === alias,
        (d) => d.kind === fam && !/^(tyre_mud|crack_seal|leak_base)$/.test(known!), (d) => !!known && known === fam && d.kind.startsWith(`${fam}_`) && /_(drip|oil|dirt|web|cluster)$/.test(d.kind)) : [];
    }
    this.picks.set(key, l);
    return l;
  }
}

export const gutter = (atlas: number) => atlas / 256;

const SHARP: Record<string, number> = { poster: 2, poster_cluster: 1.5, crack: 1.2, crack_web: 1.1, leaves: 1.2, leaves_pile: 1.2, stain_dirt: 0.6, tyre_wear: 0.6, stain_moss: 0.8, manhole: 1.4, drain: 1.4 };

export function layout(all: Decal[], q: Preset, share?: (want: { d: Decal; long: number }[], fill: number) => void): [number, number] {
  if (!all.length) return [0, 0];
  const pad = gutter(q.atlas), most = q.atlas * q.tall, snap = (v: number) => Math.max(32, Math.ceil(v / 16) * 16);
  const want = all.map((d) => ({
    d, aspect: Math.min(18, Math.max(1 / 18, d.crop === FULL ? d.size[0] / d.size[1] : d.crop[2] / d.crop[3])),
    long: Math.min(q.tile * 1.25, Math.max(64, d.sources[0].res * Math.max(d.crop[2], d.crop[3]) || Infinity), Math.min(q.tile, Math.max(q.tile * 0.45, Math.max(...d.size) * q.density)) * (SHARP[d.kind] ?? (d.mode === 'cover' ? 1 : 0.8))),
  }));
  const dims = (k: number) => want.map(({ d, aspect, long }) => ({ d, w: snap(long * k * Math.min(1, aspect)), h: snap((long * k) / Math.max(1, aspect)) }));
  const areaOf = (l: { w: number; h: number }[]) => l.reduce((s, i) => s + (i.w + 2 * pad) * (i.h + 2 * pad), 0) * 1.2;
  share?.(want, areaOf(dims(1)) / most);
  for (let k = Math.min(1, Math.sqrt(most / areaOf(dims(1)))); ; k *= 0.92) {
    const items = dims(k).sort((a, b) => b.h - a.h || b.w - a.w), area = areaOf(items);
    let W = 512, H = 512;
    while (W * H < area && W * H < most) { if (W > H && H < q.tall) H *= 2; else W *= 2; }
    const cell = 8, sky = new Float64Array(W / cell);
    let top = 0;
    for (const i of items) {
      const bw = (i.w + 2 * pad) / cell, bh = i.h + 2 * pad; let bx = 0, by = Infinity;
      for (let x = 0; x + bw <= sky.length; x++) {
        let y = 0; for (let j = x; j < x + bw && y < by; j++) y = Math.max(y, sky[j]);
        if (y < by) { by = y; bx = x; }
      }
      sky.fill(by + bh, bx, bx + bw); top = Math.max(top, by + bh);
      i.d.px = [bx * cell + pad, by + pad, i.w, i.h];
    }
    if (top > H) { if (H < q.tall && W * H * 2 <= most && top <= 2 * H) H *= 2; else continue; }
    for (const d of all) d.uv = [d.px[0] / W, d.px[1] / H, d.px[2] / W, d.px[3] / H];
    return [W, H];
  }
}
