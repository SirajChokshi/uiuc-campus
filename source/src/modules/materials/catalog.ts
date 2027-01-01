import * as THREE from 'three/webgpu';
import type { AssetEntry } from '../../core/assets.ts';
import { MATERIAL_KEYS, type MaterialKey } from './api.ts';
import { exactKey, isCore, normalizeKey, resolveKey } from './aliases.ts';
import { buildingsOf, businessesOf, fromHifi, indexAssets, isIndoor, isScan, isSurface, maxResOf, placementOf, streamPaths, tileOf, type Slot } from './authored.ts';
import { facadeSet, pickFacade } from './facade-pick.ts';
import { hashStr } from './gen.ts';
import { SURFACES } from './surface.ts';
import type { SurfaceFamily, SurfaceInfo, SurfaceQuery, SurfaceStructure } from './surface-api.ts';
import { isBold } from './tune.ts';

const FAMILY: Record<MaterialKey, SurfaceFamily> = {
  asphalt: 'paving', sidewalk: 'paving', pavers: 'paving', gravel: 'ground', dirt: 'ground', grass: 'ground', mulch: 'ground', sand: 'ground', snow: 'ground', water: 'other',
  concrete: 'concrete', brick_red: 'brick', brick_brown: 'brick', brick_tan: 'brick', limestone: 'stone', sandstone: 'stone', granite: 'stone', terracotta: 'stone',
  stucco: 'plaster', siding: 'cladding', metal_panel: 'cladding', glass: 'other', glass_dark: 'other',
  roof_slate: 'roof', roof_shingle: 'roof', roof_membrane: 'roof', roof_metal: 'roof', roof_copper: 'roof', wood: 'wood', bark: 'bark', steel: 'metal', paint: 'other', fabric: 'cloth',
  floor_wood: 'floor', floor_tile: 'floor', floor_carpet: 'floor', floor_terrazzo: 'floor', wall_paint: 'plaster', ceiling_tile: 'other',
};
const FAMILIES = new Set<string>(Object.values(FAMILY));

const DEPTH: Partial<Record<MaterialKey, number>> = {
  asphalt: 0.004, concrete: 0.003, sidewalk: 0.01, pavers: 0.01, gravel: 0.015, dirt: 0.015, grass: 0.015, mulch: 0.02, sand: 0.008, snow: 0.02, water: 0,
  brick_red: 0.012, brick_brown: 0.012, brick_tan: 0.012, limestone: 0.008, sandstone: 0.03, granite: 0.006, stucco: 0.004, siding: 0.01, metal_panel: 0.015, terracotta: 0.008,
  glass: 0, glass_dark: 0, roof_slate: 0.012, roof_shingle: 0.01, roof_membrane: 0.01, roof_metal: 0.03, roof_copper: 0.03, bark: 0.03,
};

const NAMED: [RegExp, SurfaceFamily][] = [[/clay_tile|roof/, 'roof'], [/leav|turf/, 'ground'], [/leather/, 'cloth'], [/painted_brick|brick_painted/, 'brick'], [/timber_half/, 'cladding']];

function structureOf(name: string, key: MaterialKey): SurfaceStructure {
  if (isBold(name) || /herringbone|basket|half_timber/.test(name)) return 'fixed';
  if (SURFACES[key].shuffle || /^(concrete|stucco|wall_paint|paint|bark|track|carpet)$|curb|trim|cast_stone|gravel|turf|carpet|leav|broadloom/.test(name)) return 'loose';
  const s = SURFACES[key].layout;
  if (s) return s;
  if (/precast|composite|tile/.test(name) || key === 'sidewalk' || key === 'metal_panel' || key === 'ceiling_tile') return 'grid';
  return FAMILY[key] === 'brick' || ['limestone', 'sandstone', 'granite', 'terracotta', 'siding'].includes(key) ? 'courses' : 'fixed';
}

const FACADES = new Set<SurfaceFamily>(['brick', 'stone', 'concrete', 'plaster', 'cladding']);
const borrowed = (e: AssetEntry) => e.extra?.hifi === true && !fromHifi(e) && e.extra.default === false && typeof e.extra.variant !== 'number' && !e.tags?.includes('facade_variant');
const STRUCTURES: readonly unknown[] = ['loose', 'courses', 'grid', 'fixed'];
const PLACEMENTS: readonly unknown[] = ['ground', 'floor', 'wall', 'ceiling', 'roof'];
const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const strip = (id: string) => normalizeKey(id).replace(/^(mat|material|mtl|tex|texture|pbr)_/, '');
const declared = (e: AssetEntry) => { const k = e.extra?.variant_of ?? e.extra?.material_key; return typeof k === 'string' ? normalizeKey(k) : undefined; };

export interface Catalogued {
  info: SurfaceInfo;
  asset?: AssetEntry;
  tune: string;
  slot?: Slot;
  scoped?: boolean;
  lazy?: boolean;
}

export interface Resident { name: string; key: MaterialKey; mean: readonly [number, number, number]; roughness: number; metalness: number; tile: [number, number]; size: number }

function describe(id: string, group: string, key: MaterialKey, r: Resident, e?: AssetEntry): SurfaceInfo {
  const x = e?.extra ?? {}, s = SURFACES[key], tile = (e && tileOf(e)) ?? r.tile;
  const indoor = e ? (typeof x.indoor === 'boolean' ? x.indoor : isIndoor(e) ?? !!s.dry) && !s.kind : !!s.dry;
  const u = x.units as { cols?: unknown; rows?: unknown; phase?: unknown } | undefined, rows = num(u?.rows, 0), ph = Array.isArray(u?.phase) ? u.phase : [];
  const place = e && placementOf(e), space = s.space;
  return {
    id, title: e?.name ?? id, group, key, variant: 0, asset: e?.id,
    family: typeof x.family === 'string' && FAMILIES.has(x.family) ? (x.family as SurfaceFamily) : NAMED.find(([re]) => re.test(id))?.[1] ?? FAMILY[key],
    scanned: !!e && isScan(e),
    tileSize: [tile[0], tile[1]],
    color: typeof x.avg_color === 'string' && e ? new THREE.Color(x.avg_color) : new THREE.Color().setRGB(...r.mean),
    roughness: num(x.avg_roughness, r.roughness), metalness: num(x.avg_metalness, r.metalness),
    depth: Math.max(0, num(x.height_depth_m, DEPTH[key] ?? 0.001)),
    meanHeight: Math.min(1, Math.max(0, num(x.height_mean, 0.5))),
    structure: STRUCTURES.includes(x.structure) ? (x.structure as SurfaceStructure) : structureOf(id, key),
    ...(rows > 0 && { units: { cols: num(u?.cols, 0), rows, phase: [num(ph[0], 0), num(ph[1], 0)] as const } }),
    maxResolution: e ? maxResOf(e) || r.size : r.size,
    tintable: x.tintable === true, indoor,
    placement: PLACEMENTS.includes(x.placement) ? (x.placement as SurfaceInfo['placement']) : place ?? (space === 'ground' ? (FAMILY[key] === 'roof' ? 'roof' : 'ground') : space === 'wall' ? 'wall' : undefined),
    tags: e?.tags ?? [],
  };
}

const opp = (c: THREE.Color) => { const r = Math.cbrt(c.r), g = Math.cbrt(c.g), b = Math.cbrt(c.b); return [(r + g + b) / 3, (r - g) * 1.6, ((r + g) / 2 - b) * 1.2]; };

const normals = new Map<string, string>(), colors = new Map<unknown, THREE.Color>();
const normal = (k: string) => { let n = normals.get(k); if (n === undefined) normals.set(k, (n = normalizeKey(k))); return n; };
const colorFor = (c: THREE.ColorRepresentation) => { if (typeof c === 'object') return new THREE.Color(c); let o = colors.get(c); if (!o) colors.set(c, (o = new THREE.Color(c))); return o; };

export class Catalog {
  readonly all: Catalogued[] = [];
  private byId = new Map<string, Catalogued>();
  private byName = new Map<string, Catalogued>();
  private groups = new Map<string, SurfaceInfo[]>();
  private routes = new Map<string, Catalogued>();
  private facades?: SurfaceInfo[];
  private offered = (i: SurfaceInfo) => { const e = this.byId.get(i.id)?.asset; return !!e && fromHifi(e) && isScan(e); };
  private neutral: Catalogued;
  private resolve: (k: string) => Resident | undefined;

  constructor(assets: Iterable<AssetEntry>, resident: ReadonlyMap<string, Resident>, resolve: (k: string) => Resident | undefined) {
    this.resolve = resolve;
    const every = [...assets].filter((e) => isSurface(e)), scoped = every.filter((e) => businessesOf(e).length);
    const list = every.filter((e) => !buildingsOf(e).length && !businessesOf(e).length), slots = indexAssets(list);
    const add = (c: Catalogued) => {
      this.all.push(c); this.byId.set(c.info.id, c); this.byName.set(c.asset?.id ?? c.info.key, c);
      if (c.asset) this.routes.set(normalizeKey(c.asset.id), c);
      const g = this.groups.get(c.info.group) ?? [];
      c.info.variant = g.length; g.push(c.info); this.groups.set(c.info.group, g);
    };
    const fresh: [Catalogued, number][] = [];
    const used = new Set(slots.map((s) => s.asset));
    const coreOf = (k: MaterialKey) => resident.get(this.groups.get(k)?.[0]?.asset ?? k);

    const pending: Slot[] = [];
    for (const k of MATERIAL_KEYS) {
      const s = slots.find((q) => q.tier === 0 && q.base === k), r = resident.get(s?.asset.id ?? k) ?? resident.get(k);
      if (!r) continue;
      const own = s && resident.has(s.asset.id) ? s : undefined;
      add({ info: describe(own ? strip(own.asset.id) : k, k, k, r, own?.asset), asset: own?.asset, tune: k, slot: own });
    }
    for (const s of slots) if (s.tier > 0) pending.push(s);

    const root = (k: string | undefined): MaterialKey | undefined => (k && (isCore(k) ? k : exactKey(k) ?? resolveKey(k))) || undefined;
    const classOf = (s: Slot): string => {
      const d = declared(s.asset);
      if (s.asset.extra?.variant_of && d) return d;
      if (!SURFACES[s.base].kind && s.tier === 1 && typeof s.asset.extra?.fallback !== 'string' && exactKey(s.name) === s.base && ['brick', 'concrete', 'stone'].includes(FAMILY[s.base]) && !/marble|polished|sealed|painted_block/.test(s.name)) return s.base;
      return s.tier === 2 && d ? d : s.name;
    };
    const owner = new Map(pending.flatMap((s) => [...s.aliases, strip(s.asset.id), s.name].map((n): [string, Slot] => [n, s])));
    const classes = new Map(pending.map((s) => [s, classOf(s)]));
    for (const e of list) {
      const d = e.extra?.variant_of ? declared(e) : undefined, s = d && !isCore(d) ? owner.get(d) : undefined;
      if (s && !s.asset.extra?.variant_of && isCore(classes.get(s)!)) classes.set(s, s.name);
    }
    for (const s of pending) {
      const r = resident.get(s.asset.id);
      if (r && classes.get(s) === s.name) add({ info: describe(s.name, s.name, s.base, r, s.asset), asset: s.asset, tune: s.name, slot: s });
    }
    for (const s of pending) {
      const r = resident.get(s.asset.id) ?? coreOf(s.base);
      if (!r || this.byName.has(s.asset.id) || (!resident.has(s.asset.id) && !streamPaths(s.asset, 256))) continue;
      const g = classes.get(s)!;
      fresh.push([{ info: describe(s.name, g, s.base, r, s.asset), asset: s.asset, tune: s.name, slot: s }, num(s.asset.extra?.variant, 500)]);
    }
    for (const e of list.filter((q) => !used.has(q) && streamPaths(q, 256)).sort((a, b) => a.id.localeCompare(b.id))) {
      let id = typeof e.extra?.variant_of === 'string' && typeof e.extra.material_key === 'string' && e.extra.material_key !== e.extra.variant_of ? normalizeKey(e.extra.material_key) : strip(e.id);
      const own = e.extra?.streamed === true || e.extra?.hifi === true;
      if (this.byId.has(id) || fresh.some(([c]) => c.info.id === id) || (own && (isCore(id) || exactKey(id)))) id = normalizeKey(e.id);
      const d = declared(e) ?? (e.extra?.hifi === true && !borrowed(e) ? root(id) ?? (e.subcategory ? root(normalizeKey(e.subcategory)) : undefined) : undefined) ?? id, fb = typeof e.extra?.fallback === 'string' ? root(e.extra.fallback) : undefined;
      const o = owner.get(d)?.asset.id, head = this.groups.get(d)?.[0] ?? fresh.find(([c]) => c.info.id === d || (o !== undefined && c.asset?.id === o))?.[0].info;
      const key = fb ?? head?.key ?? root(d) ?? root(id) ?? 'concrete', r = coreOf(key);
      if (!r) continue;
      const group = head ? head.group : e.extra?.variant_of || isCore(d) ? d : exactKey(d) ?? d;
      const aliases = (Array.isArray(e.extra?.aliases) ? e.extra.aliases : []).filter((a): a is string => typeof a === 'string').map(normalizeKey);
      const slot: Slot = { name: id, base: key, asset: e, aliases, tier: 2 };
      fresh.push([{ info: describe(id, group, key, r, e), asset: e, tune: id, slot, lazy: own }, num(e.extra?.variant, 1000)]);
    }
    for (const e of scoped.filter((q) => streamPaths(q, 256))) {
      const d = declared(e) ?? strip(e.id), fallback = typeof e.extra?.fallback === 'string' ? e.extra.fallback : undefined;
      const key = root(fallback) ?? this.groups.get(d)?.[0]?.key ?? root(d) ?? root(strip(e.id)) ?? (placementOf(e) === 'wall' ? 'wall_paint' : 'floor_tile');
      const r = coreOf(key), id = normalizeKey(e.id);
      if (!r || this.byId.has(id) || this.groups.has(id)) continue;
      const info = describe(id, id, key, r, e);
      add({ info: { ...info, indoor: true }, asset: e, tune: typeof e.extra?.material_key === 'string' && !isCore(normalizeKey(e.extra.material_key)) ? normalizeKey(e.extra.material_key) : id, slot: { name: id, base: key, asset: e, aliases: [], tier: 2 }, scoped: true });
    }
    for (const [c] of fresh.sort((a, b) => a[1] - b[1])) {
      add(c);
      if (c.asset && !resident.has(c.asset.id)) for (const a of c.slot!.aliases) if (!this.routes.has(a) && !exactKey(a)) this.routes.set(a, c);
    }
    this.neutral = this.entry(this.groups.get('wall_paint')![0]);
  }

  entry(info: SurfaceInfo) { return this.byId.get(info.id)!; }

  exact(k: string): Catalogued | undefined { return typeof k === 'string' ? this.byId.get(k) ?? this.routes.get(normalizeKey(k)) : undefined; }

  find(k: string): { c: Catalogued; whole: boolean } | undefined {
    if (typeof k !== 'string') return undefined;
    const n = normalizeKey(k), g = this.groups.get(n);
    if (g) return { c: this.entry(g[0]), whole: true };
    const own = this.exact(k);
    if (own) return { c: own, whole: false };
    const r = this.resolve(k), c = r && this.byName.get(r.name);
    return c && { c, whole: c.info.variant === 0 };
  }

  list(which?: string | { family: SurfaceFamily } | { facade: true }): readonly SurfaceInfo[] {
    if (which === undefined) return this.all.map((c) => c.info);
    if (which && typeof which === 'object' && 'facade' in which) return (this.facades ??= facadeSet(this.all.map((c) => c.info), this.offered));
    if (typeof which === 'object') return this.family(which?.family);
    const f = this.find(which);
    return f ? this.groups.get(f.c.info.group)! : [];
  }

  private family(f: SurfaceFamily) { return this.all.filter((c) => c.info.family === f && !c.scoped).map((c) => c.info); }

  private info = (id: string) => this.byId.get(id)?.info;
  private shared?: Map<string, SurfaceInfo[]>;
  private named = new Map<string, { c: Catalogued; whole: boolean } | null>();
  private sharable(g: string) { const l = this.groups.get(g)!.filter((i) => i.tags.includes('facade_variant') || this.offered(i)); this.shared!.set(g, l); return l; }

  pick(k: string, q: SurfaceQuery & { variant?: number | string } = {}): Catalogued {
    if (typeof q.variant === 'string') { const c = this.find(q.variant)?.c; if (c) return c; }
    let hit = q.building ? this.named.get(k) : undefined;
    if (q.building && hit === undefined) this.named.set(k, (hit = this.find(k) ?? null));
    const f = q.building ? hit ?? undefined : this.find(k);
    if (q.building && typeof q.building === 'object' && q.variant === undefined) {
      const base = f?.c ?? this.neutral;
      return this.entry(pickFacade(normal(String(k ?? '')), q.building, q.color === undefined || q.color === null || q.color === '' ? undefined : colorFor(q.color), base.info, this.info, f?.whole ? (this.shared ??= new Map(), this.shared.get(base.info.group) ?? this.sharable(base.info.group)) : undefined, this.offered));
    }
    if (!f) return this.neutral;
    const g = this.groups.get(f.c.info.group)!;
    if (typeof q.variant === 'number' && Number.isFinite(q.variant)) return this.entry(g[((Math.trunc(q.variant) % g.length) + g.length) % g.length]);
    const asks = q.family || q.color !== undefined || q.tags?.length || q.structure || q.seed !== undefined;
    if (!asks) return f.c;
    const me = f.c.info;
    const open = (i: SurfaceInfo) => { const e = this.entry(i).asset; return i === me || !e || !borrowed(e) || !!q.tags?.some((t) => i.tags.includes(t) && !me.tags.includes(t)); };
    const fits = (i: SurfaceInfo) => i.indoor === me.indoor && (!FACADES.has(me.family) || i.group === me.group || i.placement === me.placement) && open(i);
    let pool = q.family ? this.family(me.family).filter(fits) : f.whole ? g.filter(open) : [me];
    if (q.structure) { const p = pool.filter((i) => i.structure === q.structure); if (p.length) pool = p; }
    const want = q.color !== undefined ? opp(new THREE.Color(q.color)) : undefined;
    const seed = q.seed === undefined ? undefined : String(q.seed);
    let best = pool[0] ?? f.c.info, low = Infinity;
    for (const i of pool) {
      let cost = i.variant * 0.004;
      if (want) { const o = opp(i.color); cost += Math.hypot(o[0] - want[0], o[1] - want[1], o[2] - want[2]) * (i.tintable ? 0.3 : 1) + (i.tintable ? 0.25 : 0); }
      for (const t of q.tags ?? []) if (!i.tags.includes(t)) cost += 0.5;
      if (seed !== undefined) cost += (hashStr(`${seed}|${i.id}`) / 4294967296) * 0.06;
      if (cost < low) { low = cost; best = i; }
    }
    return this.entry(best);
  }
}
