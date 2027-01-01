import { offerLawn, street as walkedStreet } from '../../core/hillclimb/walkin-street.ts';
import { walkedTrees } from './hillclimb/walkin-trees.ts';
import { HedgeSolids } from './nport1/hedges.ts';
import { withYards } from './storefronts/fuel-store.ts';
import * as THREE from 'three/webgpu';
import { hardGrounds } from '../../core/hard-ground.ts';
import { outdoorScenery } from '../../core/indoors-hop.ts';
import type { Bounds, Building } from '../../core/data.ts';
import { ATLAS, Planting, preload } from './realism/planting.ts';
import { trunkOf } from './showcase/plants.ts';
import { GROUP, RAPIER, groups } from '../../core/physics.ts';
import { vacancyOf, type Vacancy } from '../../core/vacancy.ts';
import { plantOut, treeOut } from './vacancy.ts';
import { plantVacancy } from './terrainfix/water/indoors.ts';
import { defineModule, type Ctx, type Quality } from '../../core/types.ts';
import { part } from './nfence/parting.ts';
import { Thicket } from './nfence/thicket.ts';
import { startupFor } from '../../core/startup.ts';
import { MB, streamFor } from '../../core/stream.ts';
import { outlook } from '../../core/outlook.ts';
import { streetFocus } from '../../core/seamless/leave-anchor.ts';
import { SHRUBS as SHRUB_SHARE, TREES } from './outlook.ts';
import { thinTrees } from './storefronts/venue-trees.ts';
import type { FloorInfo, InsideState } from '../interiors/api.ts';
import type {} from '../heroes/api.ts';
import type {} from '../landmarks/api.ts';
import type { NatureStats, Season, TreeInfo } from './api.ts';
import { offline } from '../../core/offline.ts';
import { applyBaked, bakedPath, loadBaked, plantBaked, type BakedTrees } from './baked.ts';
import { dressing } from './roadside.ts';
import { Ranked, cardSize, reach, thinTo } from './budget.ts';
import { EarlyBeds } from './steady-beds.ts';
import { ClearanceMap, SIDE } from './clearance.ts';
import { packs } from './blocks.ts';
import { crownOf, markCards, thinCards } from './crown.ts';
import { FIT, Fitter, profileOf, type Profile } from './fit.ts';
import { Grass } from './grass.ts';
import { assemble, type BakePart, type Baked } from './impostor.ts';
import { keepSheet } from './impostor-sheet.ts';
import { Shrubs } from './nfence/shrubs.ts';
import type { Pixels } from './pixels.ts';
import { CrushView } from './ncol3/crush-view.ts';
import { Pool } from './pool.ts';
import { tendTrees } from '../world/creek/greenery.ts';
import { Layout, VARIANTS, type Plant, type PlantKind, type Survey, type Tree, type Use } from './layout.ts';
import { USES, bakeParts, besideOn, loadLibrary, partPixels, settleHalf, textureOf, type Authored, type Half, type Library, type Part } from './library.ts';
import { bedModel, bedRunModel, flowerModel, grassesModel, hedgeModel, lin, shrubModel, treeModel, type PlantModel } from './models.ts';
import { Batch, STRIDE, bindClearance, bindEnv, env, fadeRange, impostorMaterial, plantMaterial, quadGeometry, stagger, uniform, type N } from './shading.ts';
import { Site, hash2, isSoft } from './site.ts';
import { Residency, looks, standIn, type Want } from './residency.ts';
import { SPECIES, isConifer } from './species.ts';
import { SEASON, plantVary, treeGain } from './realism/seasonal.ts';
import { Lawns } from './realism/seasonal-ground.ts';
import { loadSurvey as readSurvey } from './survey.ts';
import { homeApproach } from '../homes/approach.ts';
import { withHeroes, modelGround, towerClearance } from './towers.ts';
import { structureClearance, structureSolids } from './structures.ts';
import { frontsFell } from '../signage/kit/front-sites.ts';
import { Solids, buildingSolids, floorSolids, modelSolids, type Solid } from './volumes.ts';
import { MeadowFade } from './rendering/meadow-fade.ts';
import { Wildlife } from './wildlife.ts';
import { CastView } from './rendering/cast-view.ts';
import { Pace } from './rendering/glide-speed.ts';
import { growForest, isCanopy, isGrown, spanIn, treeDress } from './realism/trees.ts';
import { Lanes, dress, mappedWays, stemOf, undersideOf, type Late, type Underside } from './roadside.ts';
import { foliageLight } from './rendering/keylight.ts';
import { Handoff } from './realism/sctrees-handoff.ts';
import { Dissolve } from './popin/nature-dissolve.ts';
import { watchPlayer, watchTrunks } from './realism/trees-clear.ts';
import { canopyImpostor } from './realism/trees-shading.ts';
import { heroesFor } from './realism/sctrees-area.ts';
import { CloseUps, type Host } from './realism/sctrees.ts';
import { keepOn } from './realism/sctrees-lean/keep.ts';
import { codeHalf } from './hillclimb/mem-nat-geometry.ts';
import { holdNature } from './memcap/index.ts';

interface Preset {
  close: number; near: number; mid: number; far: number; detail: number; atlas: number; plants: number; grass: number; density: number; life: number; variants: number;
  trees: number;
  budget: [number, number, number];
  cards: [number, number];
  asset: [number, number];
  shadow: [number, number];
}
const PRESETS: Record<Quality, Preset> = {
  low: { close: 35, near: 35, mid: 110, far: 900, detail: 0.5, atlas: 256, plants: 60, grass: 12, density: 90, life: 0.6, variants: 1, trees: 2, budget: [110e3, 100e3, 0], cards: [8000, 0], asset: [7000, 900], shadow: [0, 0] },
  medium: { close: 20, near: 60, mid: 160, far: 1400, detail: 0.75, atlas: 512, plants: 90, grass: 16, density: 140, life: 0.8, variants: 2, trees: 3, budget: [220e3, 200e3, 50e3], cards: [14000, 800], asset: [12000, 1400], shadow: [55, 170] },
  high: { close: 28, near: 85, mid: 220, far: 2000, detail: 1, atlas: 512, plants: 120, grass: 20, density: 200, life: 1, variants: 2, trees: 3, budget: [300e3, 240e3, 70e3], cards: [24000, 1400], asset: [20000, 1800], shadow: [85, 320] },
  ultra: { close: 45, near: 120, mid: 300, far: 2800, detail: 1.3, atlas: 512, plants: 160, grass: 26, density: 280, life: 1.3, variants: 2, trees: 6, budget: [750e3, 650e3, 180e3], cards: [40000, 3000], asset: [30000, 3000], shadow: [130, 600] },
};

type RGB = [number, number, number];
interface Model { lods: Batch[][]; tris: number[];
  step: Batch[]; stepTris: number; castTris: number;
  casters: Batch[]; height: number; radius: number; authored?: Authored; parts?: Part[]; slot?: { index: number; half: number; height: number }; shape?: Profile; under?: Underside; later?: boolean;   turn?: number }
interface Live { m: Model; tree: boolean; make: (parts: Part[], level: number) => Batch[]; cast: (parts: Part[]) => Batch[]; standIn: Batch[]; index: number; fitted?: boolean; fine?: boolean }

const SHRUBS = [0x3f5a2c, 0x4a6630, 0x36502e, 0x56702e, 0x44582a].map((c) => lin(c));
const HEDGES = [0x3a5428, 0x44602c, 0x34502c].map((c) => lin(c));
const BLOOMS = [0xc8281e, 0xe8b020, 0xd8d8d0, 0x8a48b0, 0xe86a18].map((c) => lin(c));
const GRASSES = [0x7a8a48, 0x7c9650, 0x6a8040].map((c) => lin(c));
const GREENS: Record<Use, RGB> = { evergreen: lin(0x34502c), round: lin(0x4a6630), accent: lin(0x56702e), bloom: lin(0xd8962a), border: lin(0x6f8a45), shade: lin(0x5a7a40), native: lin(0x8a68b0) };
const FADE = 0.12, FADE_FAR = 0.28, COLLIDERS = 400;
const AHEAD = 24, GROW = 1.5;
interface View { eye: THREE.Vector3; seen: (x: number, z: number, r: number) => boolean }
function advance(job: Generator<void, void>, until: number) {
  while (!job.next().done) if (performance.now() > until) return false;
  return true;
}
const fit = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const LOWLY = new Set<PlantKind>(['tuft', 'cover', 'leaves']), LOW = 0.5;

function surfaceProbe(ctx: Ctx) {
  const w = ctx.services.world;
  if (!w?.surfaceAt) return undefined;
  const b = ctx.data.manifest.bounds;
  let soft = 0;
  try {
    for (let i = 0; i < 200 && soft < 5; i++) if (isSoft(w.surfaceAt(b.minX + hash2(i, 0, 5) * (b.maxX - b.minX), b.minZ + hash2(i, 1, 5) * (b.maxZ - b.minZ)))) soft++;
  } catch { return undefined; }
  return soft >= 5 ? (x: number, z: number) => w.surfaceAt(x, z, ctx.geo.height(x, z)) : undefined;
}

function sizedProps(ctx: Ctx) {
  const b = ctx.data.manifest.bounds, S = 1024, out = new Map<string, { x: number; z: number; r: number }>();
  for (let x = b.minX; x < b.maxX + S; x += S) for (let z = b.minZ; z < b.maxZ + S; z += S)
    for (const o of ctx.services.world!.propsNear!(x, z, S * 0.71)) if (o.radius !== undefined && o.radius > 0) out.set(o.id, { x: o.x, z: o.z, r: Math.min(o.radius, 20) });
  return [...out.values()];
}

function place(ctx: Ctx, survey?: Survey) {
  const world = ctx.services.world, bsvc = ctx.services.buildings, exact = !!world?.propsNear;
  const ground = (x: number, z: number) => {
    const t = ctx.geo.height(x, z), g = world?.groundY(x, z, t);
    return g !== undefined && Number.isFinite(g) && Math.abs(g - t) < 1.5 ? g : t;
  };
  const marks = ctx.services.landmarks?.list ?? [];
  const entrances = (b: Building) => bsvc?.entrances(b) ?? b.entrances ?? [];
  const sized = exact ? sizedProps(ctx) : [], built = structureSolids(world?.structures);
  const bare = homeApproach(ctx.data),
    hooks = frontsFell(withYards(ctx.data, withHeroes(ctx.services.heroes, world?.patches, structureClearance(built, towerClearance(ctx.assets.entries.values(), ctx.data.props)), modelGround(ctx.assets.entries.values(), ctx.data.props, ctx.data.areas, ctx.data.buildings))), (id) => ctx.assets.get?.(id));
  const site = new Site(ctx.data, {
    entrances, surfaceAt: surfaceProbe(ctx), exact, footprints: sized, patches: world?.patches, grate: world?.grates && ((x, z) => !!world.grates!.spot(x, z, 0.2)), ...hooks,
    treeless: (x, z) => bare(x, z, 0.5) || !!hooks.treeless?.(x, z) || !!world?.treeless?.(x, z), covered: (x, z, r) => bare(x, z, r) || !!hooks.covered?.(x, z, r),
    obstacles: exact ? (x, z, r) => world.propsNear!(x, z, r).filter((o) => o.kind !== 'tree' && o.radius === undefined && !o.id.startsWith('alley:')).map((o) => ({ x: o.x, z: o.z, r: /fountain|statue/.test(o.kind) ? 3 : 0.8 })) : undefined,
    clearings: marks.filter((l) => !l.buildingId).map((l) => ({ x: l.at[0], z: l.at[1], r: Math.min(l.radius, 12) })),
  });
  const layout = new Layout(ctx.data, site, ground, ctx.config.seed, survey, entrances);
  layout.skinHedges = exact;
  if (settled) plantBaked(settled, layout);
  const models = modelSolids(ctx.assets.entries.values());
  return { ground, layout, models, solids: ctx.data.buildings.flatMap((b) => models.get(b.id) ?? buildingSolids(b, ground)).concat(built) };
}

const GENS = { shrub: shrubModel, hedge: hedgeModel, flowers: flowerModel, grasses: grassesModel, bed: bedModel };
type Gen = keyof typeof GENS;
const TILE = 128;

interface TreeModel { name: string; authored?: Authored; made?: PlantModel; height: number; radius: number }

function measure(parts: Part[], trunk?: number) {
  const span = spanIn(parts[0]);
  return undersideOf(parts.map(({ geo: g }) => ({ pos: g.attributes.position.array, tint: g.attributes.tint.array, card: g.attributes.card?.array, idx: g.index?.array })), trunk, span?.x, span?.y);
}

function markTree(lods: THREE.BufferGeometry[][]) { crownOf(lods[0], true, lods.slice(1).flat()); }

class Baker {
  private pool: Pool;
  readonly baked = new Map<Authored, Promise<Baked>>();
  constructor(pool: Pool) { this.pool = pool; }
  bake(parts: BakePart[]) {
    const p = this.pool.run({ type: 'impostor', parts, tile: TILE });
    p.catch(() => {});
    return p;
  }
  add(a: Authored) {
    if (a.slices) return;
    markTree([...a.lods, a.between ?? []].map((l) => l.map((p) => p.geo)));
    this.baked.set(a, this.bake(bakeParts(a.lods[1], (i) => partPixels(a.lods[1][i].map) ?? null)));
  }
}

async function prepare(q: Preset, lib: Library, placed: ReturnType<typeof place>, pool: Pool, baker: Baker) {
  const grassLike = lib.plants.get('grasses') ?? lib.plants.get('prairie');
  if (grassLike) lib.plants.set('grasses', grassLike);
  const L = placed.layout, local = lib.local ?? [];
  const heroes = heroesFor(L.trees, local.flatMap((a, model) => (a.haunt ? [{ model, height: a.height, weight: a.weight, haunt: a.haunt }] : [])));
  for (const [i, k] of heroes) {
    const t = L.trees[i];
    if (!t.taxon && isConifer(SPECIES[local[k].haunt!.sp].id) && !isConifer(SPECIES[t.sp].id) && t.radius > t.height * 0.5) heroes.delete(i);
  }
  const trees: TreeModel[] = [], bySpecies: number[][] = [], used = new Set(L.trees.filter((_, i) => !heroes.has(i)).map((t) => t.sp));
  SPECIES.forEach((s, i) => {
    bySpecies[i] = [];
    if (!used.has(i)) return;
    const own = lib.trees.get(i);
    if (own?.length) for (const a of own) { bySpecies[i].push(trees.length); trees.push({ name: a.id, authored: a, height: a.height, radius: a.radius }); }
    else for (let v = 0; v < Math.min(VARIANTS, q.variants); v++) {
      const m = treeModel(s, v, q.detail);
      markTree(m.lods.map((g) => [g]));
      bySpecies[i].push(trees.length); trees.push({ name: `${s.id}${v}`, made: m, height: m.height, radius: m.radius });
    }
  });
  const first = trees.length;
  for (const a of local) trees.push({ name: a.id, authored: a, height: a.height, radius: a.radius });
  for (const [i, k] of heroes) heroes.set(i, first + k);
  const whole = trees.some((t) => t.made) || (!Planting.claims(lib) && (Object.keys(GENS) as Gen[]).some((k) => k !== 'bed' && !lib.plants.get(k)?.length));
  const drawing = pool.run({ type: 'atlas', size: q.atlas, whole });
  let px: Pixels | null = null;
  if (trees.some((t) => t.made)) { const [m] = await drawing; px = { w: m.width, h: m.height, data: m.data }; }
  const baked = await Promise.all(trees.map((t) => (t.authored ? baker.baked.get(t.authored) ?? null : baker.bake(bakeParts([{ geo: t.made!.lods[1], cutout: true }], () => px)))));
  for (const t of trees) {
    if (t.authored?.slices) continue;
    const lods = t.made ? t.made.lods : [...t.authored!.lods, t.authored!.between ?? []].flat().map((p) => p.geo);
    for (const g of new Set(lods)) markCards(g, lods[0].userData.extent);
  }
  const live = trees.some((t) => t.authored?.slices) || [...lib.plants.values()].some((l) => l.some((a) => a.slices));
  baker.baked.clear();
  const sheet = assemble(baked, TILE, live), normal = new THREE.DataTexture(sheet.normal, sheet.w, sheet.h, THREE.RGBAFormat, THREE.UnsignedByteType);
  normal.generateMipmaps = true; normal.minFilter = THREE.LinearMipmapLinearFilter; normal.magFilter = THREE.LinearFilter; normal.needsUpdate = true;
  const imp = { albedo: textureOf(sheet.albedo), normal, grid: new THREE.Vector2(sheet.w / TILE, sheet.h / TILE) };
  const slots = baked.map((b, i) => (b ? { half: b.half, height: b.height } : { half: trees[i].radius * 1.05, height: trees[i].height }));
  return { ...placed, trees, bySpecies, heroes, imp: { ...imp, sheet, baker, live, baked: baked.map((b) => !!b) }, atlas: await drawing, whole, slots };
}
type Ready = Awaited<ReturnType<typeof prepare>>;

class Nature {
  readonly group = new THREE.Group();
  readonly layout: Layout;
  private ctx: Ctx;
  private q: Preset;
  private lawns: Lawns;
  private models: Model[] = [];
  private inst: Float32Array;
  private modelOf: Uint16Array;
  private vis = new Ranked();
  private cast = new Ranked();
  private cost = [
    (i: number) => this.models[this.modelOf[i]].tris[0],
    (i: number) => this.models[this.modelOf[i]].tris[1],
    (i: number) => this.models[this.modelOf[i]].castTris,
    (i: number) => { const m = this.models[this.modelOf[i]]; return m.stepTris || m.tris[0]; },
  ];
  private ratio: Float32Array;
  private card: Float32Array;
  private farDist: Float32Array;
  private farUp: Float32Array;
  private farList = new Ranked();
  private farNext = new Float32Array(0);
  private castNext = new Float32Array(0);
  private farJob: Generator<void, void> | null = null;
  private hist = new Uint32Array(256);
  private thin: N = uniform(new THREE.Vector2(1e6, 0));
  private shade: N;
  private plantRange: N;
  private meadow: MeadowFade;
  private cropRange = fadeRange();
  private bySource = { data: 0, survey: 0, inferred: 0 };
  private far: Batch;
  private farCasters?: Batch;
  private plants = new Map<PlantKind, Model[]>();
  private runs: Model[];
  private grass: Grass;
  private life: Wildlife;
  private colliders = new Map<Tree, RAPIER.Collider>();
  private planting?: Planting;
  private hedges = new Map<Plant, RAPIER.Collider>();
  private hedgeSolids?: HedgeSolids;
  private last = new THREE.Vector3(1e9, 0, 0);
  private lastFar = new THREE.Vector3(1e9, 0, 0);
  private shrubs?: Shrubs;
  private lastCol = new THREE.Vector3(1e9, 0, 0);
  private lastDir = new THREE.Vector3();
  private dir = new THREE.Vector3();
  private drawn: [number, number, number] = [0, 0, 0];
  private plantCount = 0;
  private crush?: CrushView;
  private ground: (x: number, z: number) => number;
  private assets: string[] = [];
  private ranges = [fadeRange(), fadeRange(), fadeRange()];
  private steps = [fadeRange(), fadeRange()];
  private cut: [number, number, number];
  private stepped: boolean;
  private sinceFill = 0;
  private pace = new Pace();
  private castView = new CastView();
  private owed: View | null = null;
  private waited = 0;
  private sown = new THREE.Vector3(1e9, 0, 0);
  private settling = false;
  private probeIn = 0;
  private probes = 0;
  private early: EarlyBeds;
  private occupied: { of: InsideState['interior']; floor: FloorInfo | null } | null = null;
  private solids: Solids;
  private walkIns: Map<string, Solid[]>;
  private clearing: ClearanceMap;
  private fits: Float32Array;
  private shaped: Uint8Array;
  private late: Late;
  private streaming = false;
  private roadAt = new THREE.Vector3();
  private felled: ReadonlySet<number>;
  private held = new Set<number>();
  private turns: Uint8Array;
  private fitter = new Fitter();
  private settledIn = false;
  private refit = new Map<number, { fit: Float32Array; tall: number }>();
  private swallowed = new Set<number>();
  private free: Vacancy;
  private shelter: Vacancy;
  private built: Bounds[] = [];
  private live = new Map<Authored, Live>();
  private resident?: Residency<Batch[]>;
  private handoff?: Handoff<Model>;
  private dissolve = new Dissolve<Batch, Model>();
  private sinceSweep = 0;
  private swept = new THREE.Vector3(1e9, 0, 0);
  private refar = false;
  private cards: { sp: number; like: number; height: number; radius: number; ready: boolean; half: number; tall: number; shown?: number }[] = [];
  private arriving = false;
  private ofModel: number[][] = [];
  private fresh = false;
  private closeups?: CloseUps<Batch>;

  constructor(ctx: Ctx, lib: Library, ready: Ready) {
    this.ctx = ctx;
    const q = (this.q = PRESETS[ctx.config.quality] ?? PRESETS.high);
    this.cut = [q.near, q.mid, q.close];
    this.group.name = 'nature';
    outlook.follow.add(walkedTrees(this, () => { this.last.y += 5e4; this.sown.y += 5e4; }));
    bindEnv(ctx.services.env?.uniforms);
    const marks = ctx.services.landmarks?.list ?? [];
    this.ground = ready.ground; this.layout = ready.layout;
    (this.free = vacancyOf(ctx).own).watch(() => { this.collide(this.lastCol.x, this.lastCol.z, true); this.last.y = 1e5; this.refar = true; });
    (this.shelter = plantVacancy(ctx)).watch(() => { this.collide(this.lastCol.x, this.lastCol.z, true); this.last.y = 1e5; });

    const atlas = textureOf(ready.atlas);
    const shadowRange = fadeRange();
    const shadows = q.shadow[0] > 0;
    const proc = (m: Pick<PlantModel, 'lods'>): Part[][] => m.lods.map((geo) => [{ geo, map: atlas, leaf: true, cutout: ready.whole, keepNormal: true }]);
    this.closeups = CloseUps.of<Batch>(ctx, (x, z, within) => this.nearby(x, z, within), () => { this.last.y = 1e5; });
    const model = (name: string, lods: Part[][], height: number, radius: number, ranges: N[], o: { authored?: Authored; mode?: 'shrink'; cast?: boolean }): Model => {
      if (o.authored) this.assets.push(o.authored.id);
      const add = (b: Batch, tag: string) => { b.mesh.name = `nature:${name}:${tag}`; this.group.add(b.mesh); return b; };
      const shared = o.authored && this.live.get(o.authored);
      if (shared) { this.assets.push(o.authored!.id); return shared.m; }
      const between = o.authored?.between, geos = (ps: Part[]) => ps.map((p) => p.geo);
      if (o.mode && lods[0].length && !lods[0][0].geo.attributes.crown) crownOf(geos(lods[0]), false, geos(lods[1]));
      const tree = !o.mode;
      const level = (parts: Part[], range: N, tag: string) => parts.map((p) => add(new Batch(p.geo, treeDress(p, range) ?? plantMaterial({ map: p.map, flipBack: !p.keepNormal, cutout: p.cutout, range, mode: o.mode, tree }), 16, false, tree), tag));
      const batches = lods.map((parts, l) => level(parts, between && l === 0 ? this.steps[0] : ranges[l], String(l)));
      const step = between ? level(between, this.steps[1], 'step') : [];
      const total = (l: Batch[]) => l.reduce((n, b) => n + b.tris, 0);
      const cast = (parts: Part[]) => (shadows && o.cast ? parts.map((p) => add(new Batch(p.cutout && !o.mode ? thinCards(p.geo, 0.6) : p.geo, treeDress(p, shadowRange, true) ?? plantMaterial({ map: p.map, cutout: p.cutout, range: shadowRange, mode: 'shadow', tree }), 16, 'only', tree), 'shadow')) : []);
      const s = o.authored?.slices;
      const closer = (m: Model) => { if (tree) this.closeups?.add(m, (parts) => this.dissolve.join(m, level(parts, (s ? s.tris[2] : between) ? this.steps[0] : ranges[0], '0'))); return m; };
      if (s) {
        const make = (parts: Part[], l: number) => (l === 2 ? level(parts, this.steps[1], 'step') : level(parts, l === 0 && s.tris[2] ? this.steps[0] : ranges[l === 1 ? 1 : 0], String(l === 3 ? 0 : l)));
        const m: Model = { lods: [[], []], tris: [s.tris[0], s.tris[1]], step: [], stepTris: s.tris[2], casters: [], castTris: shadows && o.cast ? s.tris[1] * 0.7 : 0, height, radius, authored: o.authored };
        this.live.set(o.authored!, { m, tree, make, cast, standIn: [], index: this.models.length });
        return closer(m);
      }
      const casters = cast(lods[1]);
      const shape = tree ? profileOf([...batches, step, casters].flat().map((b) => ({ pos: b.geo.attributes.position.array, idx: b.geo.index?.array }))) : undefined;
      return closer({ lods: batches, tris: batches.map(total), step, stepTris: total(step), casters, castTris: total(casters), shape, height, radius, authored: o.authored, parts: o.authored ? lods[0] : undefined });
    };

    ready.trees.forEach((t, i) => {
      const m = model(t.name, t.authored?.lods ?? proc(t.made!), t.height, t.radius, this.ranges, { authored: t.authored, cast: true });
      m.slot = { index: i, half: ready.slots[i].half, height: ready.slots[i].height };
      this.models.push(m);
    });
    this.stepped = this.models.some((m) => m.step.length || !!m.authored?.slices?.tris[2]);
    const bySpecies = ready.bySpecies, imp = ready.imp, quad = quadGeometry();
    this.far = new Batch(quad, (ready.trees.some((t) => isGrown(t.authored)) ? canopyImpostor : impostorMaterial)(imp.albedo, imp.normal, imp.grid, this.ranges[2], false, this.thin), 256, false, true);
    this.far.mesh.name = 'nature:impostors'; this.far.settled = true;
    this.far.mesh.receiveShadow = false; this.far.mesh.renderOrder = 1e5;
    this.group.add(this.far.mesh);
    this.shade = fadeRange(q.shadow[0] - 0.01, q.shadow[0], 0, q.shadow[1]);
    if (shadows) {
      this.farCasters = new Batch(quad, impostorMaterial(imp.albedo, imp.normal, imp.grid, this.shade, true), 256, 'only', true);
      this.farCasters.mesh.name = 'nature:impostor-shadows'; this.farCasters.settled = true;
      this.group.add(this.farCasters.mesh);
    }

    const trees = this.layout.trees;
    this.solids = new Solids(ready.solids); this.walkIns = ready.models;
    const baked = settled;
    if (baked) dressing.by = (a) => { const d = applyBaked(baked, a); this.settledIn = !!d; return d; };
    this.models.forEach((m, i) => {
      const t = ready.trees[i], parts = t.made ? [proc({ lods: [t.made.lods[0]] })[0][0]] : [...t.authored!.lods[0], ...(t.authored!.between ?? [])];
      if (parts.length) m.under = measure(parts, t.authored?.trunk); else m.later = !!t.authored?.slices;
    });
    const { worn, fits, late, felled } = tendTrees(this.layout, dress(this.layout, new Lanes(ctx.services.world?.carriageways?.() ?? mappedWays(ctx.data.roads)), this.models, bySpecies, this.solids, this.ground, ready.heroes));
    settled = null; baking = Promise.resolve(null);
    this.late = late; this.felled = felled; this.turns = new Uint8Array(trees.length);
    dressing.by = null;
    this.inst = new Float32Array(trees.length * STRIDE);
    this.fits = fits; this.shaped = Uint8Array.from(worn, (w) => (w.shaped ? 1 : 0));
    let lowest = Infinity, top = -Infinity;
    for (const v of ready.solids) { lowest = Math.min(lowest, v.hi - 4, Number.isFinite(v.lo) ? v.lo : Infinity); top = Math.max(top, v.hi); }
    for (let i = 0; i < trees.length; i += 16) lowest = Math.min(lowest, trees[i].y);
    this.clearing = new ClearanceMap(Math.max(0.5, (2 * (Math.min(q.mid, 300) + 48)) / SIDE), Number.isFinite(lowest) ? lowest - 4 : 0, Number.isFinite(top) ? top : 60);
    this.clearing.add(this.solids);
    this.clearing.add(new Solids([]), 0.4);
    this.modelOf = new Uint16Array(trees.length);
    this.ratio = new Float32Array(trees.length);
    this.farDist = new Float32Array(trees.length); this.farUp = new Float32Array(trees.length);
    this.card = new Float32Array(trees.length * 4);
    const tone = SPECIES.map((s) => lin(s.summer));
    trees.forEach((t, i) => {
      const { model: mi, wide: sxz, tall, lift } = worn[i], m = this.models[mi];
      this.modelOf[i] = mi; this.bySource[t.source]++;
      this.card[i * 4] = cardSize(m.slot!.half * sxz, m.slot!.height * (t.height / m.height));
      const c = treeGain(t, !!SPECIES[t.sp].evergreen, !isCanopy(m.authored)), base = m.authored ? [1, 1, 1] : tone[t.sp];
      this.inst.set([t.x, t.y - 0.05, t.z, t.yaw, sxz, tall, sxz, t.seed, c[0] * base[0], c[1] * base[1], c[2] * base[2], lift], i * STRIDE);
    });

    this.planting = Planting.attach(ctx, lib, this.layout, this.ground, this.group, () => this.collide(this.lastCol.x, this.lastCol.z, true));
    this.early = new EarlyBeds(Math.max(80, q.plants + AHEAD - 4), (x, z, r) => (this.layout.prepare(x, z, Math.max(q.plants, 80) + AHEAD, r, 0) ? this.layout.plantsNear(x, z, r) : null), (b) => this.blocked(b));
    if (this.planting) this.assets.push(ATLAS);
    const pr = (this.plantRange = fadeRange(-2, -1, q.plants * 0.8, q.plants));
    const low = fadeRange(-2, -1, q.plants * LOW * 0.8, q.plants * LOW);
    this.meadow = new MeadowFade(q.plants);
    const place = (kind: PlantKind, list: Authored[], cast = false) => {
      const r = kind === 'crop' ? this.cropRange : LOWLY.has(kind) ? low : pr;
      this.plants.set(kind, list.map((a) => model(a.id, a.lods, a.height, a.radius, this.meadow.ranges(kind, r), { authored: a, mode: 'shrink', cast })));
    };
    for (const kind of Object.keys(GENS) as Gen[]) {
      if (this.planting) break;
      const list = lib.plants.get(kind), cast = kind === 'shrub' || kind === 'hedge';
      if (list?.length) place(kind, list, cast);
      else this.plants.set(kind, [model(kind, proc(kind === 'bed' ? bedModel(!ready.whole) : GENS[kind]()), 1, 0.5, [pr, pr], { mode: 'shrink', cast })]);
    }
    this.runs = [0, 1, 2, 3].map((e) => { const [p] = proc({ lods: [bedRunModel(e, !ready.whole)] }); return model('bed', [p, p], 1, 0.5, [pr, pr], { mode: 'shrink' }); });
    const D = this.layout.dressing;
    D.heroes = new Set([...marks.flatMap((l) => (l.buildingId ? [l.buildingId] : [])), ...(ctx.services.heroes?.list ?? []).flatMap((h) => h.spec.buildings ?? [])]);
    for (const kind of ['prairie', 'tuft', 'crop', 'cover', 'ivy'] as const) {
      const list = lib.plants.get(kind);
      if (!list?.length) continue;
      place(kind, list);
      D.kinds.add(kind);
    }
    if (this.planting) D.kinds.add('cover').add('ivy');
    D.crops = (lib.plants.get('crop') ?? []).map((a) => [a.size.x, a.size.z, a.height]);

    const gm = ctx.services.materials, avg = gm?.info?.('grass')?.color ?? gm?.get('grass')?.color;
    const gc = avg && avg.g > avg.r && avg.g > avg.b ? avg.clone() : new THREE.Color(0x56752f);
    this.lawns = new Lawns(this.layout, ctx.config.quality);
    this.grass = new Grass(this.layout, this.ground, q.grass, q.density, gc, this.lawns.blades);
    this.life = new Wildlife(ctx, this.layout, this.ground, q.life);
    offerLawn(ctx, (x, z, n, cell, out) => { this.layout.site.grassMask(x, z, n, cell, out); hardGrounds.mask(x, z, n, cell, out, cell * 0.5); });
    this.group.add(this.grass.group, this.life.group);
    ctx.scene.add(this.group);
    this.applyCuts();
    const add = keepSheet(ctx.renderer, ready.imp, TILE);
    if (ready.imp.live) this.stream(ready.imp, add);
  }

  private stream(imp: Ready['imp'], add: (i: number, b: Baked) => void) {
    this.handoff = new Handoff(this.ctx.renderer, undefined, this.dissolve);
    const ctx = this.ctx, { baker } = imp, cap = { low: 16, medium: 32, high: 56, ultra: 160 }[ctx.config.quality] ?? 56;
    const bakes = new Map<Authored, Baked>(), geos = (ps: Part[]) => ps.map((p) => p.geo);
    this.models.forEach((m, i) => { this.ofModel[i] = []; this.cards[i] = { sp: 0, like: 0, height: m.height, radius: m.radius, ready: imp.baked[i], half: m.slot!.half, tall: m.slot!.height }; });
    this.layout.trees.forEach((t, i) => { const k = this.modelOf[i]; this.ofModel[k].push(i); this.cards[k].sp = t.sp; this.cards[k].like = Number(isConifer(SPECIES[t.sp].id)); });
    if (!ctx.config.capture) keepOn(ctx.renderer);
    this.resident = new Residency<Batch[]>(ctx.assets, streamFor(ctx)!, startupFor(ctx.assets), {
      prepare: async (a, parts, half) => {
        const L = this.live.get(a)!, coarse = half === 'coarse';
        const main = geos(parts.lods[coarse ? 1 : 0]), rest = geos(parts.between ?? []);
        crownOf(main, L.tree, rest);
        if (!L.tree) return;
        for (const g of [...main, ...rest]) markCards(g, main[0].userData.extent);
        if (coarse && !this.cards[L.index].ready) bakes.set(a, await baker.bake(bakeParts(parts.lods[1], (i) => partPixels(parts.lods[1][i].map) ?? null)));
      },
      show: (a, parts, half: Half) => this.lifted(this.live.get(a)!.m, () => {
        const L = this.live.get(a)!, m = L.m, tris = (l: Batch[]) => l.reduce((n, b) => n + b.tris, 0);
        let made: Batch[];
        if (half === 'coarse') {
          m.lods[1] = made = L.make(parts.lods[1], 1);
          m.casters = L.cast(parts.lods[1]);
          m.tris[1] = tris(made); m.castTris = tris(m.casters);
          L.standIn = L.make(parts.lods[0].length ? parts.lods[0] : parts.lods[1], 3);
          if (!L.fine) { m.lods[0] = L.standIn; m.parts = a.slices!.fine ? undefined : parts.lods[1]; }
          made = [...made, ...m.casters, ...L.standIn];
        } else {
          this.handoff!.replace(m, L.standIn, L.tree);
          m.lods[0] = made = L.make(parts.lods[0], 0);
          m.tris[0] = tris(made);
          L.fine = true; m.parts = parts.lods[0];
          m.step = L.make(parts.between ?? [], 2);
          if (parts.between) { m.stepTris = tris(m.step); made = [...made, ...m.step]; }
        }
        if (L.tree) {
          const b = bakes.get(a);
          if (b) {
            bakes.delete(a);
            add(L.index, b);
            Object.assign(this.cards[L.index], { ready: true, half: b.half, tall: b.height });
            this.fresh = true;
          }
          if (!this.settledIn && (half === 'coarse' ? !m.shape : !L.fitted)) {
            L.fitted = half === 'fine';
            m.under = measure(half === 'fine' ? [...parts.lods[0], ...(parts.between ?? [])] : parts.lods[1], a.trunk);
            m.later = half === 'coarse' && a.slices!.fine;
            m.turn = (m.turn ?? 0) + 1; this.roadAt.x = 1e9; this.streaming = true;
            this.shape(L.index, profileOf([...m.lods, m.step, m.casters].flat().map((q) => ({ pos: q.geo.attributes.position.array, idx: q.geo.index?.array }))));
          }
        }
        settleHalf(parts, L.tree);
        if (L.tree) codeHalf(ctx.renderer, parts);
        this.last.y = 1e5;
        return made;
      }),
      hide: (a, made) => this.lifted(this.live.get(a)!.m, () => {
        const L = this.live.get(a)!, m = L.m;
        this.handoff!.forget(m);
        for (const b of made) { b.mesh.removeFromParent(); b.geo.dispose(); }
        if (m.lods[1][0] === made[0]) { m.lods = [L.fine ? m.lods[0] : [], []]; m.casters = L.standIn = []; if (!L.fine) m.parts = undefined; }
        else { L.fine = false; m.lods[0] = L.standIn; m.step = []; m.parts = undefined; }
        this.last.y = 1e5;
      }),
    }, cap * MB);
    for (const a of this.live.keys()) this.resident.add(a, looks(a.slices!));
  }

  private lifted<T>(m: Model, change: () => T) { return this.closeups ? this.closeups.around(m, change) : change(); }

  private nearby(x: number, z: number, within: number) {
    const out = new Map<Host<Batch>, number>();
    this.layout.grid.each(x, z, within * 1.3 + 12, (t) => {
      const m = this.models[this.modelOf[t.i]];
      if (!m.authored?.close || this.felled.has(t.i)) return;
      const d = Math.max(0, Math.hypot(t.x - x, t.z - z) - t.radius * 0.5);
      if (d < (out.get(m) ?? Infinity)) out.set(m, d);
    });
    return out;
  }

  private shape(k: number, shape: Profile) {
    const m = this.models[k], I = this.inst;
    m.shape = shape;
    for (const i of this.ofModel[k]) {
      const o = i * STRIDE, sy = this.layout.trees[i].height / m.height;
      const was = this.refit.get(i), out = was ? was.fit : this.fits, at = was ? 0 : i * FIT;
      const tall = sy * (this.fitter.fit(shape, { x: I[o], y: I[o + 1], z: I[o + 2], yaw: I[o + 3], wide: I[o + 4], tall: sy }, [this.solids], out, at) || 1);
      I[o + 11] = this.shaped[i] = 0;
      if (was) was.tall = tall; else I[o + 5] = tall;
    }
    this.refar = true;
  }

  private clearNear(x: number, z: number) {
    const due: Tree[] = [], I = this.inst;
    this.roadAt.set(x, 0, z);
    this.layout.grid.each(x, z, this.q.mid + 15, (t) => { if ((this.models[this.modelOf[t.i]].turn ?? 0) !== this.turns[t.i]) due.push(t); });
    let moved = false;
    for (const t of due) {
      const i = t.i, o = i * STRIDE, m = this.models[this.modelOf[i]];
      this.turns[i] = m.turn!;
      if (this.refit.has(i)) { for (const [j, was] of this.refit) { this.fits.set(was.fit, j * FIT); I[j * STRIDE + 5] = was.tall; } this.refit.clear(); this.swallowed.clear(); this.occupied = null; }
      const w = this.late(i, this.fits, !m.later);
      if (w === undefined) this.held.add(i); else if (this.held.delete(i)) moved = true;
      this.refar = true;
      if (!w || I[o] !== Math.fround(t.x) || I[o + 2] !== Math.fround(t.z)) {
        const c = this.colliders.get(t);
        if (c) { this.ctx.physics.remove(c); this.colliders.delete(t); moved = true; }
      }
      if (!w) continue;
      I[o] = t.x; I[o + 1] = t.y - 0.05; I[o + 2] = t.z; I[o + 5] = w.tall; I[o + 11] = w.lift;
      this.shaped[i] = w.shaped ? 1 : 0;
    }
    if (moved) this.collide(this.lastCol.x, this.lastCol.z, true);
  }
  private owedRoads(eye: THREE.Vector3) { return this.streaming && Math.abs(eye.x - this.roadAt.x) + Math.abs(eye.z - this.roadAt.z) > 8; }

  private castCards() {
    this.fresh = false; this.refar = true;
    this.models.forEach((m, k) => {
      if (!m.authored) return;
      const j = this.cards[k].ready ? k : standIn(this.cards, k);
      if (j < 0 || this.cards[k].shown === j) return;
      this.cards[k].shown = j;
      const c = this.cards[j], f = j === k ? 1 : m.height / c.height;
      m.slot = { index: j, half: c.half * f, height: c.tall * f };
      for (const i of this.ofModel[k]) {
        const o = i * STRIDE;
        this.card[i * 4] = cardSize(m.slot.half * this.inst[o + 4], m.slot.height * (this.layout.trees[i].height / m.height));
      }
    });
  }

  private wants(x: number, z: number, ahead: number) {
    const q = this.q, out = new Map<Authored, Want>();
    const see = (a: Authored | undefined, dist: number, near: number) => {
      if (!a?.slices) return;
      const w = out.get(a);
      if (!w) out.set(a, { dist, fine: dist < near }); else if (dist < w.dist) { w.dist = dist; w.fine ||= dist < near; }
    };
    const best = new Float32Array(this.models.length).fill(Infinity);
    this.layout.grid.each(x, z, q.mid + ahead, (t) => { const d = Math.sqrt((t.x - x) ** 2 + (t.z - z) ** 2), k = this.modelOf[t.i]; if (d < best[k]) best[k] = d; });
    best.forEach((d, k) => { if (d < q.mid + ahead) see(this.models[k].authored, d, q.near + 30); });
    for (const p of this.layout.plantsNear(x, z, q.plants + 20)) {
      if (p.ends !== undefined || !this.plants.has(p.kind)) continue;
      const d = Math.hypot(p.x - x, p.z - z), r = q.plants * (LOWLY.has(p.kind) ? LOW : 1);
      if (d < r + 20) see(this.plantModel(p).authored, d, q.plants * 0.2 + 25);
    }
    return out;
  }

  async settle(x: number, z: number) {
    const r = this.resident;
    if (!r) return;
    const list = [...this.wants(x, z, r.startup.pending ? 20 : 60)].map(([a, w]) => ({ a, dist: w.dist, must: this.live.get(a)!.tree && w.dist < this.q.near }));
    const coming = new Set(list.map((w) => this.live.get(w.a)!).filter((L) => L.tree).map((L) => this.cards[L.index].like));
    for (const like of [0, 1]) if (!coming.has(like) && !this.cards.some((c) => c.ready && c.like === like)) {
      const k = this.cards.map((c, i) => i).filter((i) => this.cards[i].like === like && this.models[i].authored?.slices).sort((i, j) => this.ofModel[j].length - this.ofModel[i].length)[0];
      if (k !== undefined) list.push({ a: this.models[k].authored!, dist: 1e4, must: true });
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    this.arriving = true;
    await Promise.race([r.prime(list), new Promise((ok) => (timer = setTimeout(ok, r.startup.pending ? 60000 : 4000)))]);
    clearTimeout(timer);
    this.arriving = false;
    this.castCards();
    this.swept.set(x, 0, z);
  }

  private follow(dt: number, cam: THREE.Vector3) {
    const r = this.resident;
    if (!r) return;
    const eye = streetFocus(this.ctx, cam);
    this.sinceSweep += dt;
    if (this.sinceSweep < 0.5 && Math.hypot(eye.x - this.swept.x, eye.z - this.swept.z) < 15) return;
    r.sweep(this.wants(eye.x, eye.z, 60), this.sinceSweep);
    this.sinceSweep = 0; this.swept.set(eye.x, cam.y, eye.z);
    if (this.fresh) this.castCards();
    if (this.refar && !this.farJob) { this.refar = false; this.lastFar.x += 60; }
    if (r.startup.pending || r.count().loading > 1) return;
    let pick = -1, low = this.q.far ** 2;
    const open = this.cards.map((c) => !c.ready);
    if (!open.includes(true)) return;
    const T = this.layout.trees;
    for (let i = 0; i < T.length; i++) {
      const k = this.modelOf[i];
      if (!open[k]) continue;
      const d = (T[i].x - eye.x) ** 2 + (T[i].z - eye.z) ** 2;
      if (d < low) { low = d; pick = k; }
    }
    if (pick >= 0) r.peek(this.models[pick].authored!, Math.sqrt(low));
  }

  private farEdge(a: number, b: number) { return Math.max(a, b * (1 - FADE_FAR)); }

  private applyCuts() {
    const [a, b, c] = this.cut, f = this.q.far, far = this.farEdge(a, b);
    this.pace.use();
    const a0 = this.pace.from(a, FADE, c), c0 = this.pace.from(c, FADE);
    this.ranges[0].value.set(-2, -1, a0, a);
    this.steps[0].value.set(-2, -1, c0, c);
    this.steps[1].value.set(c0, c, a0, a);
    this.ranges[1].value.set(a0, a, far, b);
    this.ranges[2].value.set(far, b, f * 0.9, f);
  }

  info(t: Tree): TreeInfo {
    const s = SPECIES[t.sp], m = this.models[this.modelOf[t.i]];
    return { id: t.id, x: t.x, y: t.y, z: t.z, species: s.id, name: m.authored?.name ?? s.name, evergreen: !!s.evergreen, height: t.height, radius: t.radius, trunk: t.trunk, source: t.source };
  }

  canopy(x: number, z: number) {
    let c = 0;
    for (const t of this.layout.near(x, z, 14)) c += Math.max(0, 1 - Math.hypot(t.x - x, t.z - z) / t.radius) * 1.5;
    return Math.min(1, c);
  }

  startle(x: number, z: number, r = 15) { this.life.startle(x, z, r); }

  private paving = new Map<string, NonNullable<Layout['paved']>>();
  keepLawnOff(spots: NonNullable<Layout['paved']>, owner = '', changed?: Parameters<Grass['invalidate']>[0]) {
    this.paving.set(owner, spots);
    this.layout.paved = (x, z, r) => [...this.paving.values()].flatMap((f) => f(x, z, r));
    this.grass.invalidate(changed);
  }

  plantingOf(b: Building) {
    return this.layout.plantingOf(b, (p) => { this.grass.forget({ minX: p.x - 3, minZ: p.z - 3, maxX: p.x + 3, maxZ: p.z + 3 }); this.opened = true; });
  }
  private opened = false;
  clearGround(taken: Layout['taken']) { this.layout.take(taken); this.collide(this.lastCol.x, this.lastCol.z, true); this.last.y += 5; }

  refresh(dt: number, force = false) {
    const cam = this.ctx.camera, eye = cam.position, q = this.q;
    { const w = this.ctx.services.player, at = w?.mode === 'foot' ? w.position : undefined; part(at, !!at && this.thicket.touches(at.x, at.y, at.z), dt); }
    env.eye.value.copy(eye);
    env.time.value = this.ctx.time % 3600;
    const sun = foliageLight(this.ctx.services.env);
    if (sun) env.sun.value.copy(sun);
    const p = this.ctx.services.player?.position ?? eye;
    if (!this.arriving) { this.follow(dt, eye); this.closeups?.update(dt, eye.x, eye.z); }
    const all = force || this.ctx.config.capture || eye.distanceToSquared(this.last) > 1600;
    let busy = !all && this.owed !== null;
    const col = Math.hypot(p.x - this.lastCol.x, p.z - this.lastCol.z);
    if (force || col > (busy ? 20 : 10)) { this.collide(p.x, p.z); busy = true; }
    if (this.early.update(dt, p.x, p.z, force || this.ctx.config.capture ? Infinity : 0.3)) { this.probes = Math.max(this.probes, 1); this.probeIn = 0; }
    if ((this.probeIn -= dt) <= 0 && this.probes > 0 && (all || !busy)) {
      this.probeIn = 0.5; this.probes--; busy = true;
      if (this.clearStructures(p.x, p.z)) { this.collide(p.x, p.z, true); this.last.y += 5; this.grass.invalidate(); }
    }
    if (this.uncovering) this.uncover();
    if (this.opened) { this.opened = false; this.collide(this.lastCol.x, this.lastCol.z, true); this.last.y += 5; }
    if (this.planting?.watch(dt)) this.last.y += 5;
    if (this.owedRoads(eye)) this.clearNear(eye.x, eye.z);
    (this.crush ??= new CrushView(this.ctx, { layout: this.layout, plants: this.plants, regrow: (p) => this.planting?.regrow(p), refill: () => { this.last.y += 5; } })).update(dt);
    this.occupy(this.ctx.services.interiors?.inside ?? null, this.ctx.services.interiors?.floor ?? null);
    if (this.clearing.follow(eye.x, eye.z)) { bindClearance(this.clearing); busy = true; }
    cam.getWorldDirection(this.dir);
    watchPlayer(eye, this.dir, this.ctx.services.player?.position);
    watchTrunks(eye, this.ctx.services.player?.vehicle ? undefined : this.ctx.services.player?.position, (x, z, r) => this.layout.near(x, z, r));
    const moved = eye.distanceToSquared(this.last), now = all || moved > 1600;
    this.sinceFill += dt;
    const paced = !this.ctx.config.capture && this.pace.follow(eye, dt);
    const turned = q.shadow[0] > 0 && this.castView.stale(this.castLight());
    if (force || paced || turned || moved > 9 || this.dir.dot(this.lastDir) < 0.97 || (this.settling && this.sinceFill > 0.25)) {
      this.last.copy(eye); this.lastDir.copy(this.dir);
      this.owed = this.fill(eye, force || moved > 1600);
      this.sinceFill = 0;
      this.handoff?.filled(true);
      busy = true;
    }
    this.dissolve.step(dt, eye);
    const grow = (ms = GROW) => this.layout.prepare(eye.x, eye.z, Math.max(q.plants, 80) + AHEAD, q.plants + 3, ms);
    if (this.owed && (now || !busy || ++this.waited > 2)) {
      const v = this.owed;
      this.waited = 0; busy = true;
      if (now || grow(GROW * 1.5) || v.eye.distanceToSquared(this.sown) > 400) { this.fillPlants(v); this.sown.copy(v.eye); this.owed = null; this.handoff?.filled(false); }
    }
    const gone = eye.distanceToSquared(this.lastFar);
    if (now ? force || gone > 3600 || this.farJob !== null : this.farJob === null && gone > (busy ? 3000 : 2500)) { this.lastFar.copy(eye); this.farJob = this.fillFar(eye.x, eye.y, eye.z); }
    if (this.farJob) {
      if (advance(this.farJob, now || gone > 150 ? Infinity : performance.now() + (busy ? GROW / 2 : GROW))) this.farJob = null;
      busy = true;
    }
    if (!now && !busy) grow();
    const inside = !!this.ctx.services.interiors?.inside;
    const high = eye.y - this.ctx.geo.height(eye.x, eye.z) > q.grass;
    this.grass.group.visible = (!inside || (walkedStreet.full && walkedStreet.lawn)) && !high;
    if (this.grass.group.visible) this.grass.update(eye, this.dir, force || this.ctx.config.capture || moved > 2500 ? 1e9 : busy ? 1 : 3, Math.atan(Math.tan((cam.fov * Math.PI) / 360) * cam.aspect));
    this.life.group.visible = !inside || walkedStreet.full;
  }

  private occupy(s: InsideState | null, floor: FloorInfo | null) {
    if (s ? this.occupied && this.occupied.of === s.interior && this.occupied.floor === floor : !this.occupied) return;
    this.occupied = s ? { of: s.interior, floor } : null;
    const rooms = s && !this.walkIns.has(s.building?.id) ? floorSolids(s, floor) : [];
    if (!rooms.length && !this.built.length) return;
    for (const [i, was] of this.refit) { this.fits.set(was.fit, i * FIT); this.inst[i * STRIDE + 5] = was.tall; }
    this.refit.clear(); this.swallowed.clear();
    const set = new Solids(rooms), I = this.inst, box: Bounds = { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity };
    for (const { b } of rooms) { box.minX = Math.min(box.minX, b.minX); box.minZ = Math.min(box.minZ, b.minZ); box.maxX = Math.max(box.maxX, b.maxX); box.maxZ = Math.max(box.maxZ, b.maxZ); }
    const now = rooms.length ? [box] : [];
    if (this.clearing.swap(1, set, [...this.built, ...now])) bindClearance(this.clearing);
    this.built = now;
    if (rooms.length) {
      const cx = (box.minX + box.maxX) / 2, cz = (box.minZ + box.maxZ) / 2, sets = [this.solids, set], fit = new Float32Array(FIT);
      for (const t of this.layout.near(cx, cz, Math.hypot(box.maxX - cx, box.maxZ - cz) + 20)) {
        const i = t.i, o = i * STRIDE, m = this.models[this.modelOf[i]], sy = t.height / m.height;
        if (!m.shape) continue;
        const k = this.fitter.fit(m.shape!, { x: I[o], y: I[o + 1], z: I[o + 2], yaw: I[o + 3], wide: I[o + 4], tall: sy }, sets, fit, 0);
        if ((k && !fit[7]) || (k && this.shaped[i])) continue;
        this.refit.set(i, { fit: this.fits.slice(i * FIT, (i + 1) * FIT), tall: I[o + 5] });
        if (!k) { this.swallowed.add(i); continue; }
        this.fits.set(fit, i * FIT); I[o + 5] = sy * k;
      }
    }
    this.last.y = 1e5;
    this.lastFar.x += 100;
  }

  start() {
    if (this.layout.pour((this.ctx.services.world?.patches ?? []).filter((q) => q.poured))) this.grass.invalidate();
    this.ctx.services.world?.dressGround?.(this.lawns.dress);
    hardGrounds.heard = () => { this.uncovering = true; };
    this.uncovering = true;
    if (!this.ctx.config.capture && !offline.on) holdNature();
  }

  private uncovering = false;
  private uncover() {
    this.uncovering = false;
    let moved = false;
    for (const g of hardGrounds.take()) {
      this.grass.forget(g);
      if (!g.plants) continue;
      this.planting?.uncover(g);
      if (this.layout.uncover(g)) moved = true;
    }
    if (moved) { this.collide(this.lastCol.x, this.lastCol.z, true); this.last.y += 5; }
  }
  update(dt: number) { this.life.update(dt); }
  jumped(x: number, z: number) { this.life.reset(); this.collide(x, z); }
  private shrubsNear?: Thicket;
  get thicket() { return (this.shrubsNear ??= new Thicket(this.layout, this.planting?.gardens)); }

  private castLight() { const e = this.ctx.services.env; return e?.lightDirection ?? e?.sunDirection ?? env.sun.value; }

  private fill(from: THREE.Vector3, snap: boolean): View {
    const eye = from.clone(), q = this.q, dl = Math.hypot(this.dir.x, this.dir.z) || 1, dx = this.dir.x / dl, dz = this.dir.z / dl;
    const cam = this.ctx.camera, halfFov = Math.atan(Math.tan((cam.fov * Math.PI) / 360) * cam.aspect);
    const cull = Math.abs(this.dir.y) < 0.75, lim = Math.cos(Math.min(Math.PI, halfFov + 0.3));
    const seen = (x: number, z: number, r: number) => {
      if (!cull) return true;
      const ex = x - eye.x, ez = z - eye.z, d = Math.hypot(ex, ez);
      return d < r + 4 || (ex * dx + ez * dz + r * 1.3) / d > lim;
    };
    for (const m of this.models) { for (const l of m.lods) for (const b of l) b.count = 0; for (const b of m.step) b.count = 0; for (const b of m.casters) b.count = 0; }
    const M = 5, vis = this.vis, cast = this.cast;
    vis.clear(); cast.clear();
    const sunY = 1, reachOf = (_y: number) => Infinity;
    const shade = this.castView, lens = cam.projectionMatrix.elements;
    shade.set(cam.matrixWorld.elements, 1 / lens[0], 1 / lens[5], this.castLight());
    this.layout.grid.each(eye.x, eye.z, q.mid + M, (t) => {
      const d = Math.hypot(t.x - eye.x, t.y - eye.y, t.z - eye.z), cast = shade.offer(this.cast, t);
      if (d > q.mid + M || this.swallowed.has(t.i) || this.held.has(t.i) || (this.free.now && treeOut(this.free, t))) return;
      if (d < q.shadow[0] && seen(t.x, t.z, t.radius + Math.min(60, t.height * reachOf(sunY)))) cast.push(d, t.i);
      if (seen(t.x, t.z, t.radius)) vis.push(d * stagger(t.seed), t.i);
    });
    vis.sort(); cast.sort();

    const [cost0, cost1, costCast, costStep] = this.cost;
    const sc = reach(cast, 0, q.shadow[0], q.budget[2], costCast);
    for (let j = 0; j < cast.n && cast.dist[j] < sc; j++) for (const b of this.models[this.modelOf[cast.id[j]]].casters) b.push(this.inst, cast.id[j] * STRIDE, this.fits, cast.id[j] * FIT);
    this.shade.value.x = sc - 0.01; this.shade.value.y = sc;
    this.settling = false;
    const ease = (l: number, w: number) => {
      const c = this.cut[l], step = Math.max(1, this.sinceFill * w * 0.4);
      this.cut[l] = snap || w < c ? w : Math.min(w, c + step);
      if (Math.abs(this.cut[l] - w) > 0.5) this.settling = true;
      return this.cut[l];
    };
    const thin = thinTrees();
    const close = this.stepped && !thin ? reach(vis, 0, q.close + M, q.budget[0] * 0.4, cost0) : 0;
    let left = q.budget[0];
    for (let j = 0; j < vis.n && vis.dist[j] < close; j++) if (this.models[this.modelOf[vis.id[j]]].stepTris) left -= cost0(vis.id[j]);
    const c0 = ease(0, thin ? 0 : Math.max(0, reach(vis, 0, q.near + M, left, costStep) - M));
    const cc = ease(2, Math.min(c0 * (1 - FADE), Math.max(0, close - M)));
    const c1 = ease(1, Math.max(c0, reach(vis, c0 * (1 - FADE) - M, (thin ? Math.min(q.mid, TREES.mid) : q.mid) + M, thin ? Math.min(q.budget[1], TREES.tris) : q.budget[1], cost1) - M));
    this.applyCuts();
    this.drawn[0] = this.drawn[1] = 0;
    const A = this.ranges[0].value.z - M * 1.15, B = this.steps[0].value.z - M * 1.15;
    for (let j = 0; j < vis.n; j++) {
      const d = vis.dist[j], i = vis.id[j];
      if (d > c1 + M * 1.15) break;
      const m = this.models[this.modelOf[i]], put = (l: Batch[]) => {
        for (const b of l) {

          if (!b.count) b.mesh.renderOrder = 1 + j;
          b.push(this.inst, i * STRIDE, this.fits, i * FIT);
        }
      };
      if (d < c0 + M * 1.15) {
        this.drawn[0]++;
        if (!m.step.length || d < cc + M * 1.15) put(m.lods[0]);
        if (m.step.length && d > B) put(m.step);
      }
      if (d > A) { put(m.lods[1]); this.drawn[1]++; }
    }
    for (const m of this.models) { for (const l of m.lods) for (const b of l) b.commit(); for (const b of m.step) b.commit(); for (const b of m.casters) b.commit(); }
    this.closeups?.cover.filled();

    return { eye, seen };
  }

  private fillPlants({ eye, seen }: View) {
    const q = this.q;
    const plantBatches = (fn: (b: Batch) => void) => { for (const list of this.plants.values()) for (const m of list) { for (const l of m.lods) l.forEach(fn); m.casters.forEach(fn); } for (const m of this.runs) m.lods[0].forEach(fn); };
    plantBatches((b) => (b.count = 0));
    this.plantCount = 0;
    if (this.planting) { this.planting.fill(eye, seen, !!this.ctx.config.capture || eye.distanceToSquared(this.sown) > 1600); this.plantCount = this.planting.count; }
    const near: [number, Plant][] = [];
    const share = outlook.thin ? SHRUB_SHARE : 1;
    for (const p of this.layout.plantsNear(eye.x, eye.z, q.plants)) {
      const d = Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z);
      if (d <= q.plants * (p.kind === 'crop' ? 1 : share) * (LOWLY.has(p.kind) ? LOW : 1) && this.plants.has(p.kind) && seen(p.x, p.z, 3) && !(this.shelter.now && plantOut(this.shelter, p))) near.push([d, p]);
    }
    near.sort((a, b) => a[0] - b[0]);
    let spent = 0, sown = 0, end = q.plants, cropEnd = q.plants;
    const shadowEnd = q.plants * 0.35;
    let casts = false, vary = false, other = -1;
    this.meadow.plan(near, (p) => this.plantModel(p).tris[0], 70e3 * q.detail);
    const write = (b: Batch, x: number, y: number, z: number, yaw: number, sx: number, sy: number, sz: number, seed: number, c: RGB, w: number) => {
      const o = b.next(), a = b.data;
      a[o] = x; a[o + 1] = y; a[o + 2] = z; a[o + 3] = yaw;
      a[o + 4] = sx; a[o + 5] = sy; a[o + 6] = sz; a[o + 7] = seed;
      a[o + 8] = c[0]; a[o + 9] = c[1]; a[o + 10] = c[2]; a[o + 11] = w;
      if (vary) plantVary(a, o + 8, x, z, seed);
    };
    const emit = (m: Model, lod: number, x: number, y: number, z: number, yaw: number, sx: number, sy: number, sz: number, seed: number, c: RGB, w = 0) => {
      for (const b of m.lods[lod]) write(b, x, y, z, yaw, sx, sy, sz, seed, c, w);
      if (other >= 0) for (const b of m.lods[other]) write(b, x, y, z, yaw, sx, sy, sz, seed, c, w);
      if (casts) for (const b of m.casters) write(b, x, y, z, yaw, sx, sy, sz, seed, c, w);
    };
    for (const [d, p] of near) {
      const m = p.ends === undefined ? this.plantModel(p) : this.runs[p.ends], crop = p.kind === 'crop', low = LOWLY.has(p.kind);
      casts = d < shadowEnd;
      vary = !!m.authored && /^(shrub|hedge|tuft|grasses|prairie|cover)$/.test(p.kind);
      if (d >= (crop ? cropEnd : low ? Infinity : end)) continue;
      const hand = this.meadow.level(p.kind, d);
      other = this.meadow.beside(p.kind, d, hand);
      const lod = hand >= 0 ? hand : d < q.plants * (crop ? 0.25 : low ? 0.12 : 0.2) && (spent < 70e3 * q.detail || d < 8) ? 0 : 1;
      if (crop) { if ((sown += m.tris[lod]) > q.budget[1] * 0.8) { cropEnd = d; continue; } }
      else if ((spent += m.tris[lod]) > 220e3 * q.detail * share) { if (!low) end = d; continue; }
      const k = (crop ? 0.96 : 0.88) + p.seed * (crop ? 0.08 : 0.24), gray: RGB = [k, k, k];
      this.plantCount++;
      if (!m.authored) {
        const pal = p.use ? [GREENS[p.use]] : p.kind === 'shrub' ? SHRUBS : p.kind === 'hedge' ? HEDGES : p.kind === 'flowers' ? BLOOMS : GRASSES, b = pal[p.tone % pal.length];
        emit(m, lod, p.x, p.y, p.z, p.yaw, p.sx, p.sy, p.sz, p.seed, [b[0] * k, b[1] * k, b[2] * k]);
        continue;
      }
      const s = m.authored.size, w = Math.max(s.x, s.z);
      switch (p.kind) {
        case 'hedge':
          if (s.x > s.z) emit(m, lod, p.x, p.y, p.z, p.yaw + Math.PI / 2, p.sz / s.x, p.sy / s.y, p.sx / s.z, p.seed, gray);
          else emit(m, lod, p.x, p.y, p.z, p.yaw, p.sx / s.x, p.sy / s.y, p.sz / s.z, p.seed, gray);
          break;
        case 'flowers': {
          if (p.use) {
            const c = Math.cos(p.yaw), n = Math.sin(p.yaw), f = fit((p.sx * 1.15) / w, 0.7, 1.5), count = fit(Math.round(p.sz / (w * f * 0.6)), 1, 4);
            spent += m.tris[lod] * (count - 1);
            for (let i = 0; i < count; i++) {
              const r = hash2(i + 1, (p.seed * 1e5) | 0, 4), lz = ((i + 0.5) / count - 0.5) * p.sz, g = f * (0.92 + r * 0.16);
              emit(m, lod, p.x + lz * n, p.y, p.z + lz * c, r * 6.28, g, g, g, r, gray);
            }
            break;
          }
          const f = fit(Math.min(1, p.sy / s.y + 0.2), 0.8, 1.25) * (0.9 + p.seed * 0.2), pitch = w * f * 0.8;
          const nx = Math.max(1, Math.min(3, Math.round(p.sx / pitch))), nz = Math.max(1, Math.min(4, Math.round(p.sz / pitch)));
          const c = Math.cos(p.yaw), n = Math.sin(p.yaw);
          spent += m.tris[lod] * (nx * nz - 1);
          for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
            const r = hash2(i + 1, j + ((p.seed * 1e5) | 0), 4), lx = ((i + 0.3 + r * 0.4) / nx - 0.5) * p.sx, lz = ((j + 0.3 + ((r * 7) % 1) * 0.4) / nz - 0.5) * p.sz, g = f * (0.85 + r * 0.3);
            emit(m, lod, p.x + lx * c + lz * n, p.y, p.z - lx * n + lz * c, r * 6.28, g, g, g, r, gray);
          }
          break;
        }
        case 'shrub': case 'grasses': case 'bed': {
          const f = fit(Math.min(p.sy / s.y, (Math.max(p.sx, p.sz) * 1.2) / w), 0.7, 1.4);
          const e = p.use ? fit(p.sy / s.y, 0.55, 1.35) : f, wide = p.use ? fit(p.sx / w, e * 0.9, e * 1.2) : f;
          emit(m, lod, p.x, p.y, p.z, p.yaw, wide, e, wide, p.seed, gray);
          break;
        }
        case 'crop': emit(m, lod, p.x, p.y - 0.05, p.z, p.yaw, p.sx / s.x, p.sy / s.y, p.sz / s.z, p.seed, gray); break;
        case 'cover': emit(m, lod, p.x, p.y + 0.06, p.z, p.yaw, p.sx / s.x, 1, p.sz / s.z, p.seed, gray); break;
        case 'ivy': emit(m, lod, p.x, p.y, p.z, p.yaw, p.sx / s.x, p.sy / s.y, 1, p.seed, [0.6 * k, 0.65 * k, 0.65 * k], 0.3 + p.seed * 0.6); break;
        case 'prairie': case 'tuft': case 'leaves': case 'snow': {
          const f = 0.85 + p.seed * 0.3;
          emit(m, lod, p.x, p.kind === 'leaves' ? p.y + 0.05 : p.y, p.z, p.yaw, f, f, f, p.seed, gray);
          break;
        }
        default: { const never: never = p.kind; void never; }
      }
    }
    this.crush?.drawn();
    this.plantRange.value.set(-2, -1, end * 0.8, end);
    this.cropRange.value.set(-2, -1, cropEnd * 0.8, cropEnd);
    this.meadow.follow();
    plantBatches((b) => b.commit());
  }

  private plantModel(p: Plant) {
    const list = this.plants.get(p.kind)!;
    if (list.length === 1) return list[0];
    if (p.use) for (const want of USES[p.use]) { const m = list.find((l) => want.test(l.authored?.tags ?? '')); if (m) return m; }
    if (p.kind !== 'shrub') return list[p.tone % list.length];
    const want = p.bed ? 1.2 : p.sy;
    for (let i = 0; i < list.length; i++) {
      const m = list[(p.tone + i) % list.length], r = want / m.height;
      if (r > 0.65 && r < 1.6) return m;
    }
    return list.reduce((a, b) => (Math.abs(Math.log(want / a.height)) < Math.abs(Math.log(want / b.height)) ? a : b));
  }

  private *fillFar(ex: number, ey: number, ez: number): Generator<void, void> {
    const I = this.inst, q = this.q, trees = this.layout.trees, casts = !!this.farCasters;
    const M = 70, R = q.far + M, S = q.shadow[1] + M, ratio = this.ratio, list = this.farList, W = STRIDE + FIT;
    list.clear();
    let n = 0;
    const G = this.farDist, up = this.farUp, card = this.card;
    for (let i = 0; i < trees.length; i++) {
      const t = trees[i], dx = t.x - ex, dy = t.y - ey, dz = t.z - ez, g2 = dx * dx + dz * dz, g = Math.sqrt(g2);
      if ((i & 8191) === 8191) yield;
      G[i] = g;
      if (g > R) continue;
      const d = (up[i] = Math.sqrt(g2 + dy * dy) - M);
      ratio[n++] = Math.max(1, d) / card[i * 4];
      if (casts && g < S) list.push(g, i);
    }
    const scale = thinTo(ratio, n, q.cards[0], this.hist);
    list.sort();
    const cut = list.n > q.cards[1] ? list.dist[q.cards[1]] : S;
    yield;
    if (this.farNext.length < n * W) this.farNext = new Float32Array(Math.ceil(n * 1.2) * W);
    if (this.castNext.length < list.n * W) this.castNext = new Float32Array(Math.ceil(list.n * 1.2) * W);
    const F = this.farNext, C = this.castNext, fits = this.fits;
    let nf = 0, nc = 0;
    for (let i = 0; i < trees.length; i++) {
      if ((i & 4095) === 4095) yield;
      const g = G[i];
      if (g > R) continue;
      if ((this.swallowed.size && this.swallowed.has(i)) || (this.felled.size && this.felled.has(i)) || (this.held.size && this.held.has(i))) continue;
      const shade = casts && g < cut, show = up[i] < scale * card[i * 4];
      if (!show && !shade) continue;
      const o = i * STRIDE, s = this.models[this.modelOf[i]].slot!, a = show ? F : C, w = show ? nf++ * W : nc++ * W;
      for (let k = 0; k < 4; k++) a[w + k] = I[o + k];
      a[w + 4] = s.half * I[o + 4]; a[w + 5] = s.height * I[o + 5]; a[w + 6] = s.index; a[w + 7] = I[o + 7];
      for (let k = 0; k < 3; k++) a[w + 8 + k] = I[o + 8 + k];
      a[w + 11] = I[o + 11];
      for (let k = 0; k < FIT; k++) a[w + STRIDE + k] = fits[i * FIT + k];
      if (show && shade) { const v = nc++ * W; for (let k = 0; k < W; k++) C[v + k] = F[w + k]; }
    }
    yield;
    this.thin.value.set(Math.min(scale, 1e6), Number.isFinite(scale) ? 0.35 : 0);
    this.shade.value.w = Math.min(q.shadow[1], cut - M);
    this.far.load(F, nf); this.farCasters?.load(C, nc);
    this.drawn[2] = nf;
  }

  private clearStructures(x: number, z: number) {
    const early = this.early.take();
    let any = false;
    if (early.length) { this.grass.regrow(early); this.collide(x, z, true); this.last.y += 5; }
    for (const p of this.layout.plantsNear(x, z, 80)) if (p.bed && this.blocked(p.bed)) p.hidden = p.bed.hidden = any = true;
    return any;
  }
  private blocked(b: Plant) {
    const ph = this.ctx.physics;
    const solid = (c: RAPIER.Collider) => { const t = ph.tagOf(c); return /^(building|landmark|storefront|bus_stop)$/.test(t?.kind ?? '') || (t?.kind === 'hedge' && !!t.id); };
    let hit = false;
    ph.world.intersectionsWithShape({ x: b.x, y: b.y + 1, z: b.z }, { x: 0, y: Math.sin(b.yaw / 2), z: 0, w: Math.cos(b.yaw / 2) }, new RAPIER.Cuboid(b.sx * 0.35, 0.92, b.sz * 0.45), () => !(hit = true), undefined, groups(GROUP.all, GROUP.static), undefined, undefined, solid);
    return hit;
  }

  private collide(x: number, z: number, again = false) {
    this.lastCol.set(x, 0, z);
    (this.shrubs ??= new Shrubs(this.ctx.physics, this.layout)).update(x, z, (p) => plantOut(this.free, p));
    if (!again) { this.probes = 6; this.probeIn = Math.min(this.probeIn, 0.1); }
    const ph = this.ctx.physics, far = (t: Tree) => Math.hypot(t.x - x, t.z - z);
    let R = 90, list = this.layout.near(x, z, R);
    if (list.length > COLLIDERS) { list.sort((a, b) => far(a) - far(b)); R = far(list[COLLIDERS]); list = list.slice(0, COLLIDERS); }
    if (this.free.now) list = list.filter((t) => !treeOut(this.free, t));
    const want = new Set(list), keep = list.length < COLLIDERS ? R + 15 : R;
    for (const [t, c] of this.colliders) if (!want.has(t) && (far(t) >= keep || treeOut(this.free, t))) { ph.remove(c); this.colliders.delete(t); }
    for (const t of want) {
      if (this.colliders.has(t) || this.held.has(t.i)) continue;
      const i = t.i, r = stemOf(t, this.models[this.modelOf[i]], this.inst[i * STRIDE + 4]);
      const h = Math.max(3, Math.min(6, t.height * 0.4));
      this.colliders.set(t, ph.addStatic(ph.R.ColliderDesc.cylinder(h / 2 + 0.5, r).setTranslation(t.x, t.y + h / 2 - 0.5, t.z), { kind: 'tree', id: t.id }));
    }
    const solid = (this.hedgeSolids ??= new HedgeSolids(this.ctx.geo, (b) => this.ctx.services.buildings?.entrances(b)));
    const hedges = new Set(this.layout.plantsNear(x, z, 50).filter((p) => (solid.solid(p) || trunkOf(p)) && !plantOut(this.shelter, p)));
    for (const [p, c] of this.hedges) if (!hedges.has(p)) { ph.remove(c); this.hedges.delete(p); }
    for (const p of hedges) if (!this.hedges.has(p)) this.hedges.set(p, trunkOf(p) ? ph.addStatic(ph.R.ColliderDesc.cylinder(1.5, trunkOf(p)).setTranslation(p.x, p.y + 1, p.z), { kind: 'tree' }) : ph.addBox({ x: p.x, y: p.y + p.sy / 2, z: p.z }, { x: p.sx * 0.85, y: p.sy, z: p.sz }, p.yaw, { kind: 'hedge' }));
  }

  stats(): NatureStats {
    let drawCalls = 0, triangles = 0;
    this.group.traverseVisible((o) => {
      const g = (o as THREE.Mesh).geometry as THREE.InstancedBufferGeometry | undefined;
      if (g?.isInstancedBufferGeometry && g.instanceCount) { drawCalls++; triangles += ((g.index?.count ?? 0) / 3) * g.instanceCount; }
    });
    const extra = this.planting?.stats(false);
    if (extra) { drawCalls += extra.drawCalls; triangles += extra.triangles; }
    return { trees: this.layout.trees.length, bySource: { ...this.bySource }, drawn: [...this.drawn], plants: this.plantCount, grass: this.grass.group.visible ? this.grass.count : 0, colliders: this.colliders.size + this.hedges.size, squirrels: this.life.squirrels.length, birds: this.life.birds.length, drawCalls, triangles, assets: this.assets, streamed: this.resident?.count(), ...(this.closeups && { closeups: this.closeups.stats() }) };
  }
}

let nature: Nature;
let settled: BakedTrees | null = null, baking: Promise<BakedTrees | null> = Promise.resolve(null);
async function loadSurvey(...a: Parameters<typeof readSurvey>) { const [s, b] = await Promise.all([readSurvey(...a), baking]); settled = b; return s; }

function bakedFor(ctx: Ctx): Promise<BakedTrees | null> {
  const p = ctx.config.params, skip = (p.get('skip') ?? '').split(',');
  if (!import.meta.env.PROD || offline.on || ctx.data.manifest.fixture || ctx.config.seed !== 1 || ['data', 'raw', 'noassets', 'infra'].some((k) => p.has(k)) || skip.some((m) => /^(world|buildings|landmarks|heroes|homes)$/.test(m))) return Promise.resolve(null);
  return loadBaked(ctx.asset(bakedPath(ctx.config.quality)));
}

export default defineModule({
  name: 'nature',
  order: 40,
  async init(ctx) {
    const q = PRESETS[ctx.config.quality] ?? PRESETS.high;
    const pool = new Pool(), baker = new Baker(pool), stream = startupFor(ctx.assets).pending && !!streamFor(ctx);
    preload(ctx, stream);
    baking = bakedFor(ctx);
    let n: Nature;
    try {
      const forest = growForest(ctx, q.trees, pool, baker.baked);
      const [lib, placed] = await Promise.all([
        loadLibrary(besideOn(ctx.assets, forest?.assets ?? ctx.assets), { near: q.asset[0], mid: q.asset[1], tex: q.atlas * 2, perClass: forest?.perClass, local: ctx.config.quality !== 'low', close: CloseUps.on(ctx), ...(stream && { stream, packer: packs(ctx.renderer) ? ctx.renderer : undefined }), onTree: (a) => baker.add(a) }, q.trees, pool),
        loadSurvey(ctx.asset('modules/nature/survey.bin'), ctx.data.manifest).then((s) => place(ctx, s)),
      ]);
      await forest?.plant(lib, q);
      n = nature = new Nature(ctx, lib, await prepare(q, lib, placed, pool, baker));
      hardGrounds.on = true;
    } finally { if (stream) pool.thin(); else pool.dispose(); }
    if (stream) ctx.chunks.alongside.push(outdoorScenery((x, z) => n.settle(x, z)));
        ctx.services.nature = {
      season: SEASON,
      treeCount: n.layout.trees.length,
      treesNear: (x, z, r) => n.layout.near(x, z, r).map((t) => n.info(t)),
      bedsOf: (b) => n.layout.bedsOf(b),
      plantingOf: (b) => n.plantingOf(b),
      shrubsNear: (x, z, r) => n.layout.plantsNear(x, z, r).filter((p) => (p.kind === 'shrub' || p.kind === 'hedge') && p.sy > 0.3),
      keepLawnOff: (spots, owner, changed) => n.keepLawnOff(spots, owner, changed),
      clearGround: (taken) => n.clearGround(taken),
      canopyAt: (x, z) => n.canopy(x, z),
      shrubsAround: (x, z) => n.thicket.around(x, z),
      startle: (x, z, r) => n.startle(x, z, r),
      stats: () => n.stats(),
      inspect: () => n,
    };
    ctx.events.on('player:teleport', (e) => n.jumped(e.x, e.z));
    ctx.events.on('game:ready', () => { n.update(0); n.refresh(0, true); });
  },
  start() { nature.start(); },
  update(dt) { nature.update(dt); },
  lateUpdate(dt) { nature.refresh(dt); },
});
