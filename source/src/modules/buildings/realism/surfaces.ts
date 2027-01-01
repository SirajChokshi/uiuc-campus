
import type { Building, Facade } from '../../../core/data.ts';
import type { Ctx, Quality } from '../../../core/types.ts';
import type { FacadeOf, MaterialsService, SurfaceInfo, SurfacePixels } from '../../materials/api.ts';
import { SURF as S, isBrick, isLimestone, moreBrick, moreLimestone, type Surf } from '../mesh.ts';
import type { Model } from '../model.ts';
import { material as surfOf } from '../style.ts';
import { fillTrueWalls, planTrueWalls, withTrueWalls } from './fvl/true-walls/index.ts';
import { recipe, type TextureJob } from '../texels.ts';
import type { ScopedLayer } from '../textures.ts';
import { fillPalette, paletteLayers, paletteLikes, planPalette, withPalette } from './mf-palette-layers.ts';
import { dressed } from './mf-palette.ts';
import { setRemap } from './surfaces-remap.ts';
import { owePalette, paletteOn, seatedAt } from './mf-palette-layers.ts';

export const VARIANT_LAYERS: Record<Quality, number> = { low: 0, medium: 10, high: 12, ultra: 32 };

const WALLS = new Map<number, number>([
  [S.brick, 0.75], [S.brick2, 0.75], [S.brick3, 0.75], [S.brick_orange, 0.75], [S.brick_deep_red, 0.75], [S.brick_charcoal, 0.75], [S.brick_painted, 0.6],
  [S.stone, 0.75], [S.sandstone, 0.75], [S.stone_rough, 0.75], [S.terracotta, 0.6], [S.concrete, 0.75], [S.block, 0.75], [S.stucco, 0.75],
  [S.siding, 0.6], [S.shingle_wood, 0.75], [S.panel, 0.55], [S.panel_composite, 0.55],
]);
const RECORDED = new Set<number>([S.concrete, S.panel, S.terracotta]);
const kindOf = (s: number) => (s === S.brick2 || s === S.brick3 ? S.brick : s);

type Rec = { material?: string; color?: string } | undefined;
const NONE: Surf = { s: -1, c: 0 };

export interface FacadeLib { matchSurface: MaterialsService['matchSurface']; surfaces: MaterialsService['surfaces']; surfacePixels: MaterialsService['surfacePixels'] }
interface Planned { s: number; info: SurfaceInfo; like: number }

const resolved = new Map<string, Surf>();
const surfaceOf = (m: string, c?: string) => {
  const k = `${m}|${c ?? ''}`;
  let r = resolved.get(k);
  if (!r) resolved.set(k, (r = surfOf(m, c, NONE)));
  return r;
};

function records(b: Building, f: (material: string, color: string | undefined) => void) {
  const one = (r: Rec) => { if (r && typeof r.material === 'string' && r.material) f(r.material, typeof r.color === 'string' ? r.color : undefined); };
  const add = (q: Partial<Facade> | undefined) => {
    if (!q || typeof q !== 'object') return;
    one(q); one(q.accent); one(q.plinth); add(q.ground); add(q.top);
    if (q.sides && typeof q.sides === 'object') for (const k in q.sides) { one(q.sides[k]); one(q.sides[k]?.accent); }
  };
  add(b.facade);
  if (Array.isArray(b.parts)) for (const p of b.parts) add(p?.facade);
}
const finish = (w: Surf) => (w.s === S.brick && pale(w.c) ? S.brick3 : w.s);

export class FacadePlan {
  readonly layers: Planned[] = [];
  private offered: Set<string>;
  private layerOf = new Map<string, number>();
  private built: Map<string, Building>;
  private cache = new Map<string, Map<number, number>>();
  private lib: FacadeLib;
  private who: (id: string) => FacadeOf | undefined;

  constructor(lib: FacadeLib, buildings: readonly Building[], limit: number, first: number, who: (id: string) => FacadeOf | undefined) {
    this.lib = lib; this.who = who;
    this.built = new Map(buildings.map((b) => [b.id, b]));
    this.offered = new Set(lib.surfaces({ facade: true }).map((i) => i.id));
    const demand = new Map<string, { info: SurfaceInfo; like: number; n: number }>();
    const step = buildings.length > 1500 ? 3 : 1;
    buildings.forEach((b, at) => {
      const seen = new Set<string>();
      records(b, (m, c) => {
        const w = surfaceOf(m, c);
        if (!WALLS.has(w.s)) return;
        const s = finish(w);
        if (COMMON.has(s) && at % step) return;
        const id = this.choose(b, s, w.c);
        if (!id || seen.has(id.id)) return;
        seen.add(id.id);
        const n = COMMON.has(s) ? step : 1, d = demand.get(id.id);
        if (d) d.n += n; else demand.set(id.id, { info: id, like: s, n });
      });
    });
    const pool = [...demand.values()], held = new Map<string, typeof pool>();
    const worth = (d: (typeof pool)[number]) => { const g = group(d), h = held.get(g)?.length ?? 0; return Math.sqrt(d.n) * (PRIORITY.get(g) ?? 0.3) / (1 + 0.35 * h); };
    const taken = new Set<number>();
    let next = 255;
    while (pool.length && this.layers.length < limit) {
      let best = 0;
      for (let i = 1; i < pool.length; i++) if (worth(pool[i]) > worth(pool[best])) best = i;
      const [d] = pool.splice(best, 1);
      const s = !RECORDED.has(d.like) && !taken.has(d.like) ? d.like : next--;
      if (next + 1 < first) break;
      taken.add(s);
      this.layers.push({ s, info: d.info, like: d.like });
      this.layerOf.set(d.info.id, s);
      held.set(group(d), [...(held.get(group(d)) ?? []), d]);
    }
      }

  private choose(b: FacadeOf, s: number, c: number) {
    const key = KEYS[s] ?? (KEYS[s] = recipe(s).key ?? ''), i = key ? this.lib.matchSurface(key, { building: b, color: c }) : undefined;
    return i && this.offered.has(i.id) ? i : undefined;
  }

  remap(id: string, s: number, c: number): number {
    if (!WALLS.has(s)) return s;
    let m = this.cache.get(id);
    const hit = m?.get(s);
    if (hit !== undefined) return hit;
    if (!m) this.cache.set(id, (m = new Map()));
    let known: number | undefined, to = s;
    const rec = this.built.get(id), b = this.who(id);
    if (rec) records(rec, (m, col) => { if (known === undefined) { const w = surfaceOf(m, col); if (finish(w) === s) known = w.c; } });
    if (b && (known !== undefined || !RECORDED.has(s))) {
      const i = this.choose(b, s, known ?? c);
      to = i ? this.layerOf.get(i.id) ?? this.stand(i, s) : s;
    }
    m.set(s, to);
    return to;
  }

  private stand(i: SurfaceInfo, like: number) {
    const near = this.layers.filter((l) => group(l) === group({ info: i, like }));
    return near.length ? near[fnv(i.id) % near.length].s : like;
  }
}

const KEYS: string[] = [];
const COMMON = new Set<number>([S.brick, S.siding]);
const PRIORITY = new Map([['brick_red', 2.2], [String(S.siding), 1.5], ['brick_tan', 1.2], ['brick_brown', 1.2], [String(S.panel), 1], ['brick_orange', 0.8], [String(S.stucco), 0.6], [String(S.stone), 0.6]]);
const group = (d: { info: SurfaceInfo; like: number }) => (kindOf(d.like) === S.brick ? d.info.group : String(kindOf(d.like)));
const pale = (c: number) => ((c >> 8) & 255) > 125 || (c >> 16) - (c & 255) < 30;
function fnv(t: string) { let h = 2166136261; for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619); return h >>> 0; }

const facadeOf = (m: Model): FacadeOf => ({ id: m.b.id, kind: m.b.kind, yearBuilt: m.b.yearBuilt, levels: m.b.levels, style: m.b.style && m.b.style !== 'other' ? m.b.style : INFERRED[m.arch] ?? m.b.style });
const INFERRED: Record<string, string> = { georgian: 'georgian', classical: 'classical', gothic: 'gothic', midcentury: 'midcentury', dorm: 'modernist', modern: 'contemporary', tower: 'contemporary', brutalist: 'brutalist', utility: 'utilitarian', shed: 'shed' };

let plan: FacadePlan | undefined, load: () => Promise<(SurfacePixels | undefined)[]>, ahead: ReturnType<typeof load> | undefined;
let fetched: (SurfacePixels | undefined)[] = [], baked: Planned[] = [];

const unmark = () => { for (const l of baked) if (l.s !== l.like) { moreBrick.delete(l.s); moreLimestone.delete(l.s); } };

export function planFacades(ctx: Ctx, first: number, model: (id: string) => Model | undefined) {
  planVariants(ctx, first, model);
  planPalette(ctx, first, plan?.layers ?? []);
}

function planVariants(ctx: Ctx, first: number, model: (id: string) => Model | undefined) {
  owePalette(ctx, first, () => plan?.layers ?? [], planTrueWalls(ctx.data.buildings ?? [], !ctx.config.params?.has('novariants')));
  unmark();
  plan = ahead = undefined; setRemap(undefined); fetched = []; baked = [];
  const lib = ctx.services.materials as Partial<FacadeLib> | undefined, limit = VARIANT_LAYERS[ctx.config.quality] ?? 0;
  if (!limit || !lib?.matchSurface || !lib.surfaces || !lib.surfacePixels || ctx.config.params?.has('novariants')) return;
  const p = new FacadePlan(lib as FacadeLib, ctx.data.buildings ?? [], limit, first, (id) => { const m = model(id); return m && facadeOf(m); });
  if (!p.layers.length) return;
  plan = p;
  const resolution = ctx.config.quality === 'medium' ? 256 : 512;
  load = () => Promise.all(p.layers.map((l) => lib.surfacePixels!(l.info.id, { resolution, exact: true, raw: false }).then((x) => (x.info.id === l.info.id ? x : undefined), () => undefined)));
  ahead = load();
}

export async function facadeLayers(): Promise<ScopedLayer[]> {
  return paletteOn() || dressed() ? [...(await variantLayers()), ...(await paletteLayers())] : variantLayers();
}

async function variantLayers(): Promise<ScopedLayer[]> {
  if (!plan) return [];
  const again = !ahead;
  fetched = await (ahead ?? load());
  ahead = undefined;
  if (again) fetched = fetched.map((x, i) => (baked.some((b) => b.s === plan!.layers[i].s) ? x : undefined));
  return plan.layers.flatMap((l, i) => {
    const x = fetched[i];
    if (!x) return [];
    const tex = (data: Uint8Array) => ({ image: { data, width: x.size, height: x.size }, flipY: false });
    const asset = l.info.asset ?? l.info.id;
    const info = { asset, tileSize: l.info.tileSize, roughness: x.roughness, metalness: Math.min(x.metalness, 0.15) };
    const lib = { info: () => info, get: () => ({ map: tex(x.albedo), normalMap: tex(x.normal), roughnessMap: tex(x.orm) }) } as unknown as ScopedLayer['lib'];
    return [{ s: l.s, asset, like: l.like, rough: x.roughness, lib }];
  });
}

const remapTo = (p: FacadePlan, filled: Set<number>) => setRemap(withPalette(withTrueWalls((id, s, c) => { const to = p.remap(id, s, c); return filled.has(to) ? to : s; })));

export function fillFacades(job: TextureJob): TextureJob {
  const p = plan;
  if (!p) { if (paletteOn() || dressed()) fillPalette(job, new Set()); if (fillTrueWalls(job, seatedAt) || paletteOn() || dressed()) setRemap(withPalette(withTrueWalls((_id, s) => s))); return job; }
  unmark();
  baked = p.layers.filter((l, i) => {
    if (!fetched[i]) return false;
    const j = job.layers.find((q) => q.s === l.s);
    if (!j?.from) return false;
    Object.assign(j, { like: l.like, floor: WALLS.get(l.like), hue: l.info.family === 'brick' ? 0.8 : 0.5 });
    return true;
  });
  fetched = [];
  for (const l of baked) if (l.s !== l.like && isBrick(l.like)) moreBrick.add(l.s); else if (l.s !== l.like && isLimestone(l.like)) moreLimestone.add(l.s);
  const filled = new Set(baked.map((l) => l.s));
  paletteOn();
  fillPalette(job, filled);
  fillTrueWalls(job, seatedAt);
  remapTo(p, filled);
  return job;
}

export function facadeLikes(): Map<number, { like: number; info: SurfaceInfo }> {
  return paletteLikes(new Map(baked.map((l) => [l.s, { like: l.like, info: l.info }])));
}
