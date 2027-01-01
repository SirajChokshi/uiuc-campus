
export const CLASSES = ['ground', 'build', 'hero', 'tree', 'prop', 'grass'] as const;
export type Cls = (typeof CLASSES)[number];

export interface ClassCfg {
  lod: number;
  ease: number;
  skip: number;
  cap: number;
  px: number;
  far: number;
  close: number;
}

export interface CullCfg extends Record<Cls, ClassCfg> {
  tier: string;
  budget: number;
  stretch: number;
  merge: number;
  room: number;
  poolMB: number;
  step: number;
  depth: [number, number];
  reach: number;
  shadow: { lod: number; min: number; reach: number; skip: number };
}

interface Named { name?: string; r?: number }

const GROWTH = /^(lawn|tuft|crack|dandelion|plantain|clover|weed)/;
const TREE = /^u_|impostor|:cast/;

export function classOf(layer: string, model?: Named | null): Cls {
  const name = model?.name ?? '';
  switch (layer) {
    case 'u-road': return model ? 'prop' : 'ground';
    case 'u-facade': return 'build';
    case 'u-shops-hero': return 'hero';
    case 'u-trees': return !model || TREE.test(name) ? 'tree' : 'prop';
    case 'u-detail': return GROWTH.test(name) ? 'grass' : 'prop';
    default: return 'prop';
  }
}

export const chainOf = (name: string | undefined) => (name ?? '').replace(/[:.].*$/, '');

export type Walls = 'merge' | 'keep' | 'none';
export const wallsOf = (layer: string): Walls => (layer === 'u-facade' || layer === 'u-shops-hero' ? 'merge' : layer === 'u-road' ? 'keep' : 'none');

const C = (lod: number, o: Partial<ClassCfg> = {}): ClassCfg => ({ lod, ease: 0, skip: 0, cap: 0, px: 0, far: 0, close: 0, ...o });


export const TIERS: Record<string, Omit<CullCfg, 'tier'>> = {
  low: {
    budget: 310e3, stretch: 2.2, merge: 600, poolMB: 16, room: 1, step: 2, depth: [128, 80], reach: 220, shadow: { lod: 2, min: 1.2, reach: 80, skip: 1 },
    ground: C(3.5),
    build: C(3.5, { skip: 1 }),
    hero: C(3.5, { skip: 1 }),
    tree: C(3.5, { cap: 12000, px: 14, far: 1000 }),
    prop: C(3.5, { cap: 2000, px: 12 }),
    grass: C(8, { far: 0.01 }),
  },
  medium: {
    budget: 750e3, stretch: 1.8, merge: 800, poolMB: 24, room: 1.25, step: 1.5, depth: [160, 96], reach: 300, shadow: { lod: 1.8, min: 1, reach: 120, skip: 1 },
    ground: C(2.75),
    build: C(2.75, { skip: 1, close: 1 }),
    hero: C(2.75, { skip: 1, close: 1 }),
    tree: C(2.75, { cap: 25000, px: 8, far: 1500 }),
    prop: C(2.75, { px: 7 }),
    grass: C(3.5, { far: 9 }),
  },
  high: {
    budget: 1.2e6, stretch: 1.6, merge: 800, poolMB: 32, room: 1.3, step: 1.5, depth: [192, 128], reach: 350, shadow: { lod: 1.7, min: 0.8, reach: 200, skip: 1 },
    ground: C(2.25),
    build: C(2.25),
    hero: C(2.25),
    tree: C(2.25, { cap: 60000, px: 5, far: 2200 }),
    prop: C(2.25, { px: 5 }),
    grass: C(2.5, { far: 15 }),
  },
  ultra: {
    budget: 1.65e6, stretch: 1.6, merge: 800, poolMB: 40, room: 1.3, step: 1.5, depth: [192, 128], reach: 400, shadow: { lod: 1.6, min: 0.6, reach: 300, skip: 1 },
    ground: C(1.5),
    build: C(1.5),
    hero: C(1.5),
    tree: C(1.5, { px: 4 }),
    prop: C(1.5, { px: 4 }),
    grass: C(1.8, { far: 22 }),
  },
};

export type CullOver = { [K in keyof CullCfg]?: CullCfg[K] extends number | number[] | string ? CullCfg[K] : Partial<CullCfg[K]> };

export function settings(tier = 'high', over: CullOver = {}): CullCfg {
  const base = TIERS[tier] ?? TIERS.high, out = { ...base, ...over, tier, shadow: { ...base.shadow, ...over.shadow } } as CullCfg;
  for (const c of CLASSES) out[c] = { ...base[c], ...over[c] };
  return out;
}

export function overrides(q: URLSearchParams, into: CullOver = {}): CullOver {
  const o = into as Record<string, any>;
  for (const [k, v] of q) {
    if (!k.startsWith('glcull.')) continue;
    const [a, b] = k.slice(7).split('.'), n = Number(v);
    if (!Number.isFinite(n)) continue;
    if (b) (o[a] = { ...o[a] })[b] = n; else if (a in TIERS.high && typeof (TIERS.high as any)[a] === 'number') o[a] = n;
  }
  return into;
}

const tail = (k: number) => (k > 1 ? Math.sqrt(k) : k);
export function bandAt(d: number, k: number, ease: number) {
  const e = d * k;
  return ease > 0 && e > ease ? ease + (d - ease / k) * tail(k) : e;
}

export function realAt(e: number, k: number, ease: number) {
  if (e <= 0) return 0;
  return ease > 0 && e > ease ? ease / k + (e - ease) / tail(k) : e / k;
}

export function reachOf(S: CullCfg, layer: string, c: { reach?: number; insts?: number; size?: number; tier?: string }) {
  const reach = c.reach ?? 400, cls = classOf(layer);
  if (reach >= 6000) return reach;
  const slack = cls === 'ground' && c.tier !== 'detail' ? Math.min(reach * 0.4, 1.5 * (c.size ?? 128)) : 0;
  const of = (n: Cls) => { const k = S[n]; return k.lod <= 1 && !k.far ? reach : Math.min(k.far || Infinity, slack + realAt(reach - slack, k.lod, k.ease)); };
  let r = of(cls);
  if (c.insts) r = Math.max(r, of('prop'));
  return Math.min(reach, r * 1.08 + 8);
}

export function baseScale(S: CullCfg) {
  let b = Infinity;
  for (const c of CLASSES) { const k = S[c]; if (!k.far || k.far > 100) b = Math.min(b, bandAt(1000, k.lod, k.ease) / 1000); }
  return Math.max(1, Math.floor(b * 100) / 100);
}

export const GIVE: Record<Cls, number> = { ground: 0.8, build: 0.8, hero: 1, tree: 1.3, prop: 1.2, grass: 1.3 };

interface CellMeta { len?: number; tier?: string; id?: string; x: number; z?: number; cz?: number; tris?: number; objects?: [string, number, number][]; insts?: number }

export interface Shed { cells: number; tris: number; opens: Map<string, (x: number, z: number) => boolean> }
export const spot = (x: number, z: number) => `${Math.round(x * 10)},${Math.round(z * 10)}`;

export function shed(S: CullCfg, layers: { name: string; cells?: CellMeta[] }[]): Shed {
  const out: Shed = { cells: 0, tris: 0, opens: new Map() };
  const keys = (c: CellMeta) => (c.objects ?? []).map((o) => o[0]);
  for (const L of layers) {
    const cells = (L.cells ?? []).filter((c) => c.len !== 0), cls = classOf(L.name), k = S[cls];
    const gone = new Set<CellMeta>();
    if (L.name === 'u-facade' && k.skip > 0) {
      const next = new Set(cells.filter((c) => c.tier === 'near').flatMap(keys)), full = cells.filter((c) => c.tier === 'full');
      if (full.length && full.every((c) => !c.insts && keys(c).length && keys(c).every((q) => next.has(q)))) {
        if (!k.close) { full.forEach((c) => gone.add(c)); out.opens.set(L.name, () => true); }
      }
    } else if (L.name === 'u-shops-hero' && !k.close && (k.skip > 0 || k.cap > 0)) {
      const stem = (c: CellMeta) => (typeof c.id === 'string' ? /^(.*)\.(\d)$/.exec(c.id) : null);
      const fine = new Map<string, CellMeta[]>(), coarse = new Map<string, number>();
      for (const c of cells) {
        const m = stem(c); if (!m) continue;
        if (m[2] === '0' && c.tier === 'near') (fine.get(m[1]) ?? fine.set(m[1], []).get(m[1])!).push(c);
        else if (m[2] === '1' && c.tier === 'mid') coarse.set(`${m[1]}@${spot(c.x, c.cz ?? c.z ?? 0)}`, (coarse.get(`${m[1]}@${spot(c.x, c.cz ?? c.z ?? 0)}`) ?? 0) + (c.tris ?? 0));
      }
      const at = new Set<string>();
      for (const [id, cs] of fine) {
        const p = spot(cs[0].x, cs[0].cz ?? cs[0].z ?? 0), tris = cs.reduce((a, c) => a + (c.tris ?? 0), 0), next = coarse.get(`${id}@${p}`);
        if (next && next < tris && (k.skip > 0 || tris > k.cap)) { cs.forEach((c) => gone.add(c)); at.add(p); }
      }
      if (at.size) out.opens.set(L.name, (x, z) => at.has(spot(x, z)));
    } else if (L.name === 'u-detail' && S.grass.far > 0 && S.grass.far < 1) {
      for (const c of cells) if (c.tier === 'growth') gone.add(c);
    }
    if (!gone.size) continue;
    for (const c of gone) { out.cells++; out.tris += c.tris ?? 0; c.len = 0; }
  }
  return out;
}
