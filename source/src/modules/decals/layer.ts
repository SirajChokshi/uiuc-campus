import type { Bounds, Building } from '../../core/data.ts';
import { boundsOf } from '../../core/geo.ts';
import { insetsOf, type InsetCut } from '../../core/insets.ts';
import type { Ctx } from '../../core/types.ts';
import type { BuildingShell } from '../buildings/api.ts';
import { withWallCuts } from '../buildings/storefronts/wall-cut.ts';
import type { DecalGroup, DecalPlacement, DecalVec } from './api.ts';
import { Dresser, DRESSING, TILE, dressable, reachOf, type Dressing } from './dress.ts';
import type { Store } from './library.ts';
import { survey } from './walls.ts';

const BUDGET = 1.5;
const KEEP = 24;

interface Live { g: DecalGroup; x0: number; z0: number; x1: number; z1: number; reach: number; shell?: BuildingShell }
interface Job { d: number; key: string; i: number; j: number; b?: Building }

const far = (x: number, z: number, x0: number, z0: number, x1: number, z1: number) => Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(z0 - z, 0, z - z1));

const xyz = (v: DecalVec): readonly number[] => { const o = v as { x?: number; y: number; z: number }; return o.x === undefined ? (v as readonly number[]) : [o.x, o.y, o.z]; };
function spare(g: DecalGroup, cuts: readonly InsetCut[]) {
  const add = g.add.bind(g);
  g.add = (p: DecalPlacement) => {
    if (!p.normal) return add(p);
    const [x, y, z] = xyz(p.at), [nx, , nz] = xyz(p.normal), s = p.size ?? 1, [w, h] = typeof s === 'number' ? [s, s] : s;
    const mid = p.anchor === 'top' ? y - h / 2 : p.anchor === 'bottom' ? y + h / 2 : y;
    for (const a of [-0.45, 0, 0.45]) for (const b of [-0.45, 0, 0.45]) if (cuts.some((c) => c.has(x + nz * w * a, mid + h * b, z - nx * w * a, 0.05))) return null;
    return add(p);
  };
  return g;
}

function others(ctx: Ctx) {
  const wear = ctx.services.materials?.weathering;
  const named = (n: string) => ctx.scene.children.some((o) => o.name.startsWith(n));
  return {
    weathered: (wear?.level ?? 0) > 0,
    stallOil: named('world.roadwear') ? 'roadwear' as const : named('world.decals') && ctx.assets.get('mat_decal_oil_stain') ? 'world' as const : 'none' as const,
  };
}

export class Layer {
  private ctx: Ctx;
  private store: Store;
  private q: Dressing;
  private plan: Dresser;
  private index: Generator<void> | null;
  private live = new Map<string, Live>();
  private jobs: Job[] = [];
  private work: { job: Job; live: Live; steps: Generator<void> } | null = null;
  private boxes = new Map<Building, Bounds>();
  private foot: (x: number, z: number) => number;
  private at = { x: 1e9, z: 1e9 };
  private wait = 0;
  private now = false;
  private held = new Map<string, number>();

  static make(ctx: Ctx, store: Store) {
    const { config, data, services } = ctx;
    if (config.params.get('decals') === 'off' || !services.world || !data?.roads) return null;
    return new Layer(ctx, store);
  }

  private constructor(ctx: Ctx, store: Store) {
    this.ctx = ctx; this.store = store;
    this.q = DRESSING[ctx.config.quality] ?? DRESSING.high;
    const { data, geo, services: S } = ctx, W = S.world;
    const foot = (x: number, z: number) => { const t = geo.height(x, z), y = W.groundY(x, z, t); return Number.isFinite(y) ? y : t; };
    this.foot = (x, z) => { const t = geo.height(x, z), y = foot(x, z); return Math.abs(y - t) < 1.5 ? y : t; };
    this.plan = new Dresser({
      cat: store.cat, bounds: data.manifest.bounds, roads: data.roads, areas: data.areas ?? [], buildings: data.buildings ?? [], businesses: data.businesses ?? [],
      stops: data.transit?.stops ?? [], fronts: S.signage?.all ?? [], paved: W.patches, ...others(ctx),
      ground: foot, terrain: (x, z) => geo.height(x, z), surface: (x, z) => (S.heroes?.clearance?.clears('allprops', x, z) || W.cuts?.clears(x, z, 0.5) || (W.sunk?.(x, z) ?? 0) > 0.01 ? '' : W.surfaceAt(x, z, geo.height(x, z)) ?? ''),
      buildingAt: (x, z) => geo.buildingAt(x, z), roadsNear: (x, z, r) => geo.roadsNear(x, z, r),
      stalls: (x, z, r) => (W.gridStalls ?? W.parkingStalls)?.(x, z, r) ?? [], props: (x, z, r) => W.propsNear?.(x, z, r) ?? [], fixtures: (x, z, r) => (this.now || !S.streetlife?.laidOut ? S.streetlife?.near(x, z, r) : S.streetlife.laidOut(x, z, r)) ?? [],
      entrances: (b) => S.buildings?.entrances(b) ?? b.entrances ?? [], frontsOf: (id) => S.signage?.forBuilding(id) ?? [],
    }, this.q.density);
    this.index = this.plan.prepare();
  }

  private box(b: Building) { let q = this.boxes.get(b); if (!q) this.boxes.set(b, (q = boundsOf(b.polygon[0]))); return q; }

  private arrange(x: number, z: number) {
    this.at = { x, z };
    if (this.work && far(x, z, this.work.live.x0, this.work.live.z0, this.work.live.x1, this.work.live.z1) > this.work.live.reach + KEEP) this.cancel();
    for (const [k, l] of this.live) if (far(x, z, l.x0, l.z0, l.x1, l.z1) > l.reach + KEEP || (l.shell && !l.shell.shown())) this.drop(k, l);
    const busy = (k: string) => this.live.has(k) || this.work?.job.key === k, jobs: Job[] = [], R = this.q.reach, B = this.ctx.data.manifest.bounds;
    for (let i = Math.floor((x - R) / TILE); i <= Math.floor((x + R) / TILE); i++) for (let j = Math.floor((z - R) / TILE); j <= Math.floor((z + R) / TILE); j++) {
      const key = `${i},${j}`, d = far(x, z, i * TILE, j * TILE, (i + 1) * TILE, (j + 1) * TILE);
      if (d < R && !busy(key) && (i + 1) * TILE > B.minX && i * TILE < B.maxX && (j + 1) * TILE > B.minZ && j * TILE < B.maxZ) jobs.push({ d, key, i, j });
    }
    if (this.ctx.services.buildings?.shell) for (const b of this.ctx.geo.buildingsNear(x, z, this.q.walls)) {
      if (!dressable(b) || busy(b.id)) continue;
      const q = this.box(b), d = far(x, z, q.minX, q.minZ, q.maxX, q.maxZ);
      if (d < this.q.walls) jobs.push({ d: d + 4, key: b.id, i: 0, j: 0, b });
    }
    this.jobs = jobs.sort((p, q) => q.d - p.d);
    if (this.held.size) { const waiting = new Set(jobs.map((j) => j.key)); for (const k of this.held.keys()) if (!waiting.has(k)) this.held.delete(k); }
  }
  private drop(k: string, l: Live) { l.g.clear(); this.live.delete(k); }
  private cancel() { this.work?.live.g.clear(); this.work = null; }

  private hold(job: Job) {
    const L = this.ctx.services.streetlife;
    if (this.now || !L?.laidOut) return false;
    const n = this.held.get(job.key) ?? 0, [x, z, r] = job.b ? reachOf(job.b) : [(job.i + 0.5) * TILE, (job.j + 0.5) * TILE, TILE * 0.71];
    if (n >= 6 || L.laidOut(x, z, r)) { this.held.delete(job.key); return false; }
    this.held.set(job.key, n + 1);
    return true;
  }

  private begin(job: Job) {
    if (!job.b && this.hold(job)) return null;
    const g = this.store.group();
    if (!job.b) {
      const x0 = job.i * TILE, z0 = job.j * TILE;
      return { job, live: { g, x0, z0, x1: x0 + TILE, z1: z0 + TILE, reach: this.q.reach }, steps: this.plan.tile(g, job.i, job.j) };
    }
    const shell = this.ctx.services.buildings.shell?.(job.b.id) ?? null;
    if (!shell || this.hold(job)) return null;
    const q = this.box(job.b), b = job.b, plan = this.plan, foot = this.foot, sh = shell, cuts = withWallCuts(this.ctx, b.id, insetsOf(this.ctx).near(q, 10)), into = cuts.length ? spare(g, cuts) : g;
    function* steps() { const walls = yield* survey(sh, foot, b.baseY); yield* plan.building(into, b, walls); }
    return { job, live: { g, x0: q.minX, z0: q.minZ, x1: q.maxX, z1: q.maxZ, reach: this.q.walls, shell }, steps: steps() };
  }

  private run(ms: number) {
    const t0 = performance.now();
    do {
      if (this.index) { if (this.index.next().done) this.index = null; continue; }
      if (this.work?.live.shell && !this.work.live.shell.shown()) this.cancel();
      while (!this.work && this.jobs.length) this.work = this.begin(this.jobs.pop()!);
      const w = this.work;
      if (!w) return;
      let done = true;
      try { done = !!w.steps.next().done; } catch (e) { console.warn('[decals]', w.job.key, e); w.live.g.clear(); }
      if (done) { this.live.set(w.job.key, w.live); this.work = null; }
    } while (ms === Infinity || performance.now() - t0 < ms);
  }

  update(x: number, z: number, dt: number) {
    this.wait -= dt || 1 / 60;
    for (const [k, l] of this.live) if (l.shell && !l.shell.shown()) { this.drop(k, l); this.wait = 0; }
    if (this.wait <= 0 || Math.hypot(x - this.at.x, z - this.at.z) > 8) { this.wait = 1; this.arrange(x, z); }
    this.run(BUDGET);
  }

  settle(x: number, z: number, ifMoved = false) {
    for (const [k, l] of this.live) if (l.shell && !l.shell.shown()) { this.drop(k, l); this.at.x = 1e9; }
    if (ifMoved && Math.hypot(x - this.at.x, z - this.at.z) < 4 && !this.work) return;
    this.arrange(x, z); this.now = true; this.run(Infinity); this.now = false;
  }
}
