import { packBakedLight } from './hillclimb/mem-inside.ts';
import { raiseLevels, raiseSoup } from './hillclimb/walkin-dh-seat2-model.ts';
import { wayLabel } from './gameplay/twin-label.ts';
import * as THREE from 'three/webgpu';
import { seatFree } from './gameplay/seating.ts';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { keepOffLedges } from './buginwalk/ledges.ts';
import { forgetSeats, keepOffSeats } from './climb/seat-keep.ts';
import { isWalking, onWalkStair, walksOf, type WalkStair } from './climb/walkstair-spec.ts';
import { closedEnd, heldOn, hiddenIn, hiddenMeshes, hiddenNodes, onClosedStair } from './climb/walkstair-parts.ts';
import { CapBars, capColliders, capShut } from './climb/staircore-cap.ts';
import { capFolds, foldCapLeaves } from './climb/staircore-escape.ts';
import { Folds } from './climb/staircore-fold.ts';
import { beyondBank, prepareBeyond } from './climb/stack-lift.ts';
import { doorShut } from './climb/staircore-spec.ts';
import { dropPlates } from './climb/tall-plate.ts';
import { drumCore, drumSees } from './climb/tall-core.ts';
import type { AssetEntry } from '../../core/assets.ts';
import type { XZ } from '../../core/data.ts';
import { playTvs } from './int-interiors/tv-motion.ts';
import { enclose } from '../../core/enclosure-view.ts';
import { mendWalls } from './climb/cut-walls.ts';
import { wrapAngle, yawForward } from '../../core/geo.ts';
import type { ReachOpts } from '../../core/reach.ts';
import { cabRoom, elevatorsOf, fitElevators, runElevators, startElevators } from './int-interiors/elevator-ride.ts';
import { inner, job as tracked } from '../../core/indoor-progress.ts';
import { lightFlames } from './int-interiors/flames.ts';
import type { FloorView } from '../../core/indoors.ts';
import { followLamps, nightGlow, retime, timeLamps } from './int-interiors/after-dark.ts';
import { loadNight } from './int-interiors/after-dark-light.ts';
import { RAPIER, refreshQueries, type V3 } from '../../core/physics.ts';
import type { Ctx } from '../../core/types.ts';
import type { WalkInBuilding, WalkInState } from '../homes/api.ts';
import type { MenuItem } from '../hud/api.ts';
import { gradeOf } from './hero-grade.ts';
import type { HeroInteriorInfo, InteriorsEntrance, RoomInfo, Spot, HeroGrade } from './api.ts';
import { exitSpread, exitWidth, offerExit } from './gameplay/exit-groups.ts';
import { leaveOpen, leaveWay, spareOpen } from './leave-way.ts';
import { inset, rCenter, rd, rPoly, rw } from './geom.ts';
import { heroLeaveName } from './gameplay/door-names.ts';
import { glazing, glowsByDay, stopSun } from './hero-glazing.ts';
import { Following } from './blur/frontroom.ts';
import { HeroCrowd } from './hero-crowd.ts';
import { Seating } from './int-interiors/seating.ts';
import { extras } from './hero-extras.ts';
import { HallAudience } from './int-interiors/hall-audience.ts';
import { offerAtBank } from './gameplay/floor-travel.ts';
import { floorOf, stopOf } from './sc-fill/spec.ts';
import { inOrder, levelLabel, levelStop, stopHeight, wayOf } from './climb/stack-label.ts';
import { precompile, watchView } from './hero-precompile.ts';
import { shareSidesOn } from './climb/cut-variants-sides.ts';
import { catchFall } from './int-interiors/hop-guard.ts';
import { FurnitureShade } from './hero-furniture-shadows.ts';
import { wake } from './hero-away.ts';
import { markLevels } from './hero-shade-cull.ts';
import { Panes } from './hero-glow.ts';
import { walkedOut } from './hero-walkout.ts';
import { HeroTexels, decodeImage, remember } from './hero-texels.ts';
import { fileOf, Leases } from './hero-lease.ts';
import { Packing } from './hero-blocks.ts';
import { hangDoors, shutDoors, swingDoors } from './int-interiors/inner-doors.ts';
import { FILL, GAIN, calibrateLit, lit, type Look } from './hero-light.ts';
import { LiveLight, contactShadows, isGlass, plain3, takeProxies, type Bake, type Footing } from './hero-live.ts';
import { Pace, atOnce, inParts, type Steps } from './hero-pace.ts';
import type { Owned } from './climb/wing-plan.ts';
import { Parts, type Half } from './hero-parts.ts';
import { climbed, joins, offStair, onward } from './hero-stairs.ts';
import { StairWalk } from './hero-stairs-walk.ts';
import { waits } from '../player/buginwalk/ledge.ts';
import { backThrough, gap, home, levelOf, nearestLevel, locate, roomIn, type HeroExit, type HeroHop, type HeroLevel, type HeroRoom, type HeroSpec, type InnerWay, type Place } from './hero-spec.ts';
import { settleWay } from './hero-inner.ts';
import { HUNG } from './hero-stacked.ts';
import { siteName } from './hero-site.ts';
import { standIn } from './hero-open.ts';
import { guards } from './hero-guard.ts';
import { WayOut } from './int-interiors/way-out.ts';
import { lendFurniture } from './int-interiors/lent-furniture.ts';
import { normKind } from './kinds.ts';
import { evenOut } from './seamless/uniform.ts';
import { forestock } from './seamless/forestock.ts';
import { vacate } from './patio.ts';
import type { SeatWalk } from '../player/seating/approach.ts';
import { floorLabel } from './plan.ts';
import { arrival } from './hillclimb/walkin-dh-deps-save.ts';
import { arrivedBy, occupy } from './siting.ts';
import { endSideVisit, sideArrival, sideWayOut } from './int-interiors/side-doors.ts';
import { restMoonShade, wakeMoonShade } from './storefronts/moon-shade.ts';
import { lookOut } from './hero-outlook.ts';
import { Backoff } from './retry.ts';
import { measureTables } from '../characters/animcrowd/tables.ts';
import { measureSeats } from './int-interiors/stool-seats.ts';
import { dressPools } from './rendering/pool/index.ts';
import { cullCells } from './climb/cut-cull.ts';
import { arriving, Yield } from './hero-yield.ts';
import { Ahead, EDGE, filesAhead, pieceLod as lodAt, surfaceFiles } from './hero-ahead.ts';
import { DecodeFirst } from './seamless/decode-first.ts';
import { easeLamps, lightLevel, relight } from './climb/pop-lamps.ts';
import { cullCopies } from './climb/drawcopies.ts';
import { Abandonable, signalOf, still } from './memcap/abandon.ts';
import { heroCost } from './memcap/cost.ts';
import { withRoom } from './memcap/room.ts';
import { borrowed, packPlainMaps, restsAlone } from './sc-perf/p2-furniture.ts';
import { watchClosed } from './sc-perf/p3-closed.ts';

export interface Host {
  free(): boolean;
  go(fn: () => Promise<unknown>, sound?: string): void;
  move(p: Place): Promise<void>;
  leave(x?: HeroExit): Promise<void>;
  onward(h: HeroHop): Promise<void>;
  report(s: WalkInState): void;
}

export interface Load { group: THREE.Group; nodes: Map<number, THREE.Object3D>; v: Float32Array; i: Uint32Array; boxes: { c: V3; s: V3; yaw: number }[]; free: () => void; baked: boolean; light: LiveLight | null; panes: Pick<Panes, 'any' | 'update'>; parts?: Parts; walls: THREE.Mesh[] }

const BESIDE_MS = 400;
const HOP: ReachOpts = { own: 0.8 }, SEAT: ReachOpts = { own: 0.6 };
const v3 = (p: Spot): V3 => ({ x: p.at[0], y: p.y, z: p.at[1] });
const find = (o: THREE.Object3D, name: string) => o.getObjectByName(name) ?? o.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(name));
const meshesOf = (o: THREE.Object3D) => { const out: THREE.Mesh[] = []; o.traverse((c) => { if ((c as THREE.Mesh).isMesh) out.push(c as THREE.Mesh); }); return out; };

let seal: FloorView | null = null;
const hooked = new WeakSet<object>();
function sealOutdoors(ctx: Ctx, view: FloorView | null) {
  seal = view;
  const c = ctx.renderer?.drawingPipeline as unknown as { floor?: () => FloorView | null | undefined } | undefined;
  if (!view || typeof c?.floor !== 'function' || hooked.has(c)) return;
  hooked.add(c);
  const rest = c.floor;
  c.floor = () => seal ?? rest();
}

function soup(root: THREE.Object3D, [ox, oy, oz]: number[], limit = Infinity) {
  root.updateMatrixWorld(true);
  const v: number[] = [], idx: number[] = [], p = new THREE.Vector3(), M = new THREE.Matrix4(), I = new THREE.Matrix4();
  meshesOf(root).forEach((m) => {
    const pos = m.geometry.attributes.position, ix = m.geometry.index, im = m as THREE.InstancedMesh;
    if (!pos) return;
    for (let k = 0, n = im.isInstancedMesh ? im.count : 1; k < n && idx.length < limit * 3; k++) {
      if (im.isInstancedMesh) { im.getMatrixAt(k, I); M.multiplyMatrices(m.matrixWorld, I); } else M.copy(m.matrixWorld);
      const base = v.length / 3;
      for (let j = 0; j < pos.count; j++) { p.fromBufferAttribute(pos, j).applyMatrix4(M); v.push(p.x + ox, p.y + oy, p.z + oz); }
      for (let j = 0, t = ix ? ix.count : pos.count; j + 2 < t; j += 3) {
        const a = base + (ix ? ix.getX(j) : j), b = base + (ix ? ix.getX(j + 1) : j + 1), c = base + (ix ? ix.getX(j + 2) : j + 2);
        if (a !== b && b !== c && a !== c) idx.push(a, b, c);
      }
    }
  });
  return { v: new Float32Array(v), i: new Uint32Array(idx) };
}

export class Hero {
  readonly spec: HeroSpec;
  readonly walkIn: WalkInBuilding;
  broken = false;
  private fails = new Backoff();
  here: { l: HeroLevel; r: HeroRoom | null } | null = null;
  private ctx: Ctx; readonly known: () => Promise<void>; private e: AssetEntry; private host: Host;
  private job: Promise<Load> | null = null;
  private got: Load | null = null;
  private cols: RAPIER.Collider[] = [];
  private off: (() => void)[] = [];
  private lamps: (() => void)[] = [];
  private lampLevel: HeroLevel | null = null;
  private audience: HallAudience | null;
  private crowd = new Map<number, () => void>();
  private throng: HeroCrowd;
  private seating: Seating;
  private info = new Map<HeroRoom, RoomInfo>();
  private seat: { at: V3; yaw: number; off: () => void; t: number; walk?: SeatWalk } | null = null;
  private safe: Place;
  private stairWalk: StairWalk | null = null;

  constructor(ctx: Ctx, e: AssetEntry, spec: HeroSpec, known: () => Promise<void>, host: Host) {
    watchView(ctx);
    shareSidesOn(ctx.renderer);
    this.audience = HallAudience.of(ctx, spec);
    this.ctx = ctx; this.e = e; this.spec = spec; this.host = host; this.known = known; this.safe = spec.spawn; this.throng = new HeroCrowd(ctx, spec); this.seating = new Seating(ctx, spec.people, (p) => this.throng.figure(p));
    this.followWings();
    forestock(ctx, spec, e.extra?.interior);
    const d: InteriorsEntrance = spec.exits[0]?.door ?? { at: spec.spawn.at, yaw: 0 }, [fx, fz] = yawForward(d.yaw), out: XZ = [d.at[0] + fx * 1.8, d.at[1] + fz * 1.8];
    this.walkIn = { buildingId: spec.b.id, interior: spec.layout, inside: spec.spawn, outside: { at: out, y: d.doorY ?? ctx.geo.height(...out), yaw: d.yaw }, prepare: async () => { await this.load(); } };
  }

  describe(): HeroInteriorInfo { const s = this.spec; return { id: s.id, buildingId: s.b.id, partial: s.partial, origin: s.origin, active: !!this.here, object: this.got?.group ?? null }; }
  get loading() { return !!this.job; }
  get loaded(): Load | null { return this.got; }
  needed = false;
  get colliders(): readonly RAPIER.Collider[] { return this.cols; }
  private asked: { at: unknown; of: unknown; g: HeroGrade } | null = null;
  get grade(): HeroGrade | null {
    const h = this.here, got = this.got;
    if (!h || !got?.baked) return null;
    if (this.asked?.at !== h || this.asked.of !== got) {
      const g = gradeOf(this.e.extra?.interior, this.spec, h.l, h.r, got.light?.scale ?? 1);
      if (got.light) g.light = got.light.measuredLight;
      this.asked = { at: h, of: got, g };
    }
    return this.asked.g;
  }

   
  private pace: Pace | undefined;
  private calm?: Yield;
  preload() {
    if (!this.job && !this.ctx.config.capture) this.pace = new Abandonable();
    this.start().catch(() => {});
  }
  load() {
    this.needed = true; this.pace?.hurry(); this.pace = undefined; this.calm?.check(); DecodeFirst.hurry(this);
    return this.start();
  }
  private start() {
    if (this.job) return this.job;
    const pace = this.pace;
    const job = (this.job = DecodeFirst.during(this, !pace, this.ctx.assets, this.e, this.spec, this.ctx.config.quality, () => withRoom(() => heroCost(this.ctx, this.e, this.spec, !!pace), () => tracked('batch', () => Parts.load(this.ctx, this.e, this.spec, { read: (h?: Half) => this.read(h, pace), soup, known: this.known, ahead: pace }), [this.known]))));
    job.then((l) => { if (this.job === job) { this.got = l; this.followWings(); this.fails.clear(); } else l.free(); }, (err) => {
      if (pace instanceof Abandonable && pace.dropped) return;
      console.warn(`[interiors] ${this.e.id}: using the generated interior`, err);
      if (this.job === job) { this.job = null; this.broken = true; this.needed = false; this.fails.fail(); }
    });
    return job;
  }
  async colliderOnly() {
    const col = this.e.maps?.collider;
    if (!col) return null;
    const [r] = await Promise.all([this.ctx.assets.fetch(col), this.known()]);
    if (!r.ok) throw new Error(`${col}: ${r.status}`);
    const { scene } = await new GLTFLoader().parseAsync(await r.arrayBuffer(), '');
    return raiseSoup(this.spec, soup(scene, this.spec.origin));
  }
  mend() {
    if (!this.broken || !this.fails.due) return false;
    this.broken = false;
    return true;
  }
  release() {
    if (this.parked) return;
    DecodeFirst.drop(this);
    if (this.here || this.cols.length) this.hide();
    if (!this.got && this.pace instanceof Abandonable) this.pace.drop();
    this.pace = undefined;
    if (this.got) forgetSeats(this.got);
    this.got?.free(); this.got = null; this.job = null; this.asked = null; this.needed = false;
  }

  private async image(path: string, srgb: boolean, edge = Infinity, from: Pick<Ahead, 'fetch'> = this.ctx.assets, pace?: Pace) {
    const r = await from.fetch(path);
    if (!r.ok) throw new Error(`${path}: ${r.status}`);
    const blob = await r.blob();
    still(pace);
    const t = new THREE.Texture(await decodeImage(blob, edge));
    remember(this.ctx.renderer, t, blob, edge);
    t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = this.ctx.config.quality === 'low' ? 2 : 8; t.needsUpdate = true;
    return t;
  }

  ready(p: Place) { return this.parked ? undefined : this.got?.parts?.ready(p); }

  private async read(half?: Half, ahead?: Pace): Promise<Load> {
    const pace = half ? undefined : ahead, turns = half ? half.pace : ahead;
    const inTurns = <T>(steps: Steps<T>) => { still(pace); return turns && !turns.urgent ? turns.run(steps) : atOnce(steps); };
    const { ctx, e, spec } = half ?? (this as Pick<Half, 'ctx' | 'e' | 'spec'>), A = ctx.assets, q = ctx.config.quality, fine = q === 'high' || q === 'ultra';
    const lods = (e.lods ?? []).filter((l) => l.path).sort((a, b) => a.level - b.level), lod0 = (fine ? lods[0] : lods.at(-1))?.level ?? 0;
    const files = { ...e.maps, ...lods.find((l) => l.level === lod0)?.maps };
    const held = new Leases(this.ctx.assets, A, half?.e.id), tex: THREE.Texture[] = [], made: { dispose(): void }[] = [], copies: THREE.InstancedMesh[] = [], packing = new Packing(this.ctx, made);
    const texels = new HeroTexels(ctx.renderer);
    packing.rush(() => !ahead || ahead.urgent || ahead.brisk);
    lendFurniture(this.ctx, spec.furniture, (a) => lodAt(a, q), made);
    const calm = new Yield(() => arriving(this.ctx), () => !ahead || ahead.urgent);
    if (ahead && !half) { this.calm = calm; signalOf(ahead)?.addEventListener('abort', () => calm.end(), { once: true }); }
    const pieceLod = (a: AssetEntry) => lodAt(a, q);
    const pieces = new Map<string, ReturnType<typeof A.gltf>>();
    const mine = (a: AssetEntry) => a.category === 'furniture' && !a.id.startsWith('furn_home_');
    const furnish = (a: AssetEntry, l: number) => {
      const had = pieces.get(a.id);
      if (had) return had;
      if (mine(a)) held.push([a.id, l]);
      const p = mine(a) ? texels.once(a.id, l, () => A.gltf(a.id, l, signalOf(pace))) : restsAlone(a) ? A.gltf(a.id, l, signalOf(pace), true) : A.gltf(a.id, l, signalOf(pace));
      pieces.set(a.id, p);
      return p;
    };
    const furnishAll = () => { for (const id of new Set(spec.furniture.map((f) => f.asset))) { const a = A.get(id); if (a) void furnish(a, pieceLod(a)); } };
    let early: Ahead | undefined;
    const free = () => {
      calm.end(); if (this.calm === calm) this.calm = undefined;
      early?.end();
      texels.end();
      for (const t of tex) { t.dispose(); (t.image as ImageBitmap).close?.(); }
      for (const m of made) m.dispose();
      for (const c of copies) c.dispose();
      held.free();
    };
    try {
      held.push([e.id, lod0]);
      if (!half && spec.lightmaps.some((lm) => lm.content === 'lamps')) wake();
      const col = e.maps?.collider;
      const steps = inner(this.known, 'items', 'model', { surfaces: !spec.materials.size, lightmaps: !((lod0 && spec.lightmapsLod[lod0]) || spec.lightmaps).length, furniture: !spec.furniture.length });
      const list = (lod0 && spec.lightmapsLod[lod0]) || spec.lightmaps;
      let beside: (() => void) | undefined = half ? undefined : () => {
        if (!beside) return;
        beside = undefined;
        early = new Ahead(this.ctx.assets, filesAhead(A, spec, list, files, q)); furnishAll();
      };
      const go = () => calm.when(() => beside?.());
      if (beside) packing.foresee(fileOf(e, lod0), (name) => spec.materials.has(name), () => setTimeout(go, 0));
      const loading = Promise.all([steps.need('model', half ? A.gltf(e.id, lod0, signalOf(pace)) : packing.load((r) => A.gltf(e.id, lod0, signalOf(pace), r)), e, lod0, 4), col ? steps.need('model', A.fetch(col).then(async (r) => {
        if (!r.ok) throw new Error(`${col}: ${r.status}`);
        return (await new GLTFLoader().parseAsync(await r.arrayBuffer(), '')).scene;
      }), col) : null, this.known()]);
      if (beside) { const soon = setTimeout(go, BESIDE_MS), stop = () => { clearTimeout(soon); beside = undefined; }; loading.then(stop, stop); }
      const [g, solid] = await loading;
      still(pace);
      if (!g) throw new Error('model did not load');
      packing.arrived(g);
      if (solid) for (const o of hiddenNodes(solid, capColliders(spec))) o.removeFromParent();
      const read = half && !col ? half.mesh : raiseSoup(spec, solid ? soup(solid, spec.origin) : soup(g.scene, spec.origin, 300000));
      const mesh = read.i.length && (!half || col) ? { ...read, ...foldCapLeaves(spec, read) } : read;
      if (!mesh.i.length && !half) throw new Error('no collision');
      const scene = g.scene.clone(true), group = new THREE.Group();
      group.name = `authored:${e.id}`; group.position.fromArray(spec.origin); group.add(scene);
      texels.model(g);
      const nodes = new Map<number, THREE.Object3D>();
      for (const l of spec.levels) { const n = find(scene, l.node); if (n) nodes.set(l.level, n); else if (spec.levels.length > 1 && !half) console.warn(`[interiors] ${e.id}: no node ${l.node}`); }
      raiseLevels(spec, scene, nodes);
      made.push(...dropPlates(spec, scene));
      const gates = hiddenMeshes(spec, scene);

      const drop: THREE.Object3D[] = [];
      scene.traverse((o) => { if ((o as THREE.Light).isLight) drop.push(o); });
      for (const o of drop) o.removeFromParent();

      const proxy = await takeProxies(scene, spec.origin);
      if (proxy) { group.add(proxy); made.push(proxy.geometry); }
      const more = extras(e.extra?.interior, !!proxy || !!half?.proxy, made);

      const swapped = new Map<THREE.Material, THREE.Material>(), pics = new Map<string, Promise<THREE.Texture | null>>();
      let phase: 'surfaces' | 'lightmaps' = 'surfaces';
      const pic = (path: string | undefined, srgb: boolean, edge: number) => {
        if (!path) return Promise.resolve(null);
        const k = `${path}|${srgb}`;
        let p = pics.get(k);
        if (!p && half) pics.set(k, (p = half.image(k, path, () => this.image(path, srgb, edge))));
        if (!p) pics.set(k, (p = this.image(path, srgb, edge, early, pace).then((t) => { tex.push(t); return t; }, (err) => { if (!signalOf(pace)?.aborted) console.warn(`[interiors] ${e.id}`, err); return null; })));
        return steps.item(phase, texels.image(p, phase === 'lightmaps'), path);
      };
      const all = meshesOf(scene);
      if (!half) packing.early(g.scene, new Map(), [], (m) => spec.materials.has(m.name));
      await Promise.all([...new Set(all.map((m) => m.material as THREE.MeshStandardMaterial))].map(async (m) => {
        const use = spec.materials.get(m.name), src = use && A.get(use.asset);
        if (!use) return;
        if (!src) { console.warn(`[interiors] ${e.id}: no material ${use.asset}`); return; }
        const edge = EDGE[q] ?? 512, f = surfaceFiles(src, q);
        const [map, nor, orm] = await Promise.all([pic(f.map, true, edge), pic(f.normal, false, edge), pic(f.orm, false, edge)]);
        if (!map) return;
        const [w, h] = use.tile ?? src.scale?.tile_size_m ?? [1, 1];
        const tiled = (t: THREE.Texture | null) => packing.tiled(t, w, h);
        const s = new THREE.MeshStandardMaterial({ name: m.name, map: tiled(map), normalMap: tiled(nor), roughnessMap: tiled(orm), color: use.color ?? '#ffffff', side: m.side, vertexColors: m.vertexColors });
        s.metalnessMap = s.aoMap = s.roughnessMap; s.roughness = s.roughnessMap ? 1 : 0.7; s.metalness = s.roughnessMap ? 1 : 0;
        made.push(s); swapped.set(m, s);
      }));

      if (!half) packing.early(g.scene, swapped, []);
      phase = 'lightmaps';
      const over = new Map<THREE.Object3D, Bake>(), edgeL = q === 'low' ? 1024 : q === 'medium' ? 2048 : 4096;
      await Promise.all(list.map(async (lm) => {
        const t = lm.vertex ? null : await pic(files[lm.map!], lm.colorSpace !== 'linear', edgeL);
        if (!lm.vertex && !t) { if (!signalOf(pace)?.aborted) console.warn(`[interiors] ${e.id}: no lightmap ${lm.map}`); return; }
        if (t) t.channel = lm.texcoord ?? 1;
        const sky = lm.daylight?.map ? await pic(files[lm.daylight.map], lm.colorSpace !== 'linear', edgeL) : null;
        if (lm.night) await loadNight(e.id, lm, files, (p, srgb) => pic(p, srgb, edgeL).then((q) => { still(pace); return q; })).catch((err) => { if (!signalOf(pace)?.aborted) throw err; });
        if (lm.daylight?.map && !sky && !signalOf(pace)?.aborted) console.warn(`[interiors] ${e.id}: no daylight map ${lm.daylight.map}`);
        for (const n of lm.nodes) { const o = find(scene, n); if (o) over.set(o, { lm, t, sky, attr: lm.daylight?.attribute?.toLowerCase() ?? null }); else console.warn(`[interiors] ${e.id}: no node ${n}`); }
      }));
      still(pace);
      half?.cover(over);
      const baked = over.size > 0, env = spec.environment ?? (baked ? 0.35 : undefined);
      const fill = env === undefined ? 1 / GAIN : env * FILL * spec.exposure, cache = new Map<string, THREE.Material>();
      const glassy = (m: THREE.MeshStandardMaterial) => m.transparent || (m as THREE.MeshPhysicalMaterial).transmission > 0;
      packing.early(g.scene, swapped, over.values());
      const glazed = glazing(all, spec, over);
      const bakeOf = (m: THREE.Mesh, base: THREE.MeshStandardMaterial, live: boolean): Bake | undefined => {
        if (!base.isMeshStandardMaterial || glassy(base) || base.name.startsWith('emissive_') || glowsByDay(m) || (live && isGlass(m, base) && !m.userData.glazing)) return undefined;
        const own = more.bake(m);
        if (own) return live ? own : undefined;
        const geo = m.geometry;
        let b: Bake | undefined;
        for (let o: THREE.Object3D | null = m; o && !b; o = o.parent) b = over.get(o);
        if (!b) return undefined;
        if (!b.lm.vertex) return geo.attributes[b.t!.channel ? `uv${b.t!.channel}` : 'uv'] ? b : undefined;
        const c = geo.attributes.bakelight ?? geo.attributes.color;
        if (!c) return undefined;
        geo.setAttribute('bakelight', live ? plain3(c) : c);
        if (!b.attr) return b;
        const d = geo.attributes[b.attr] ?? geo.attributes.skylight;
        if (!d || d === c) return { ...b, attr: null };
        geo.setAttribute('skylight', plain3(d));
        return b;
      };

      let light: LiveLight | null = null;
      const floorOf = new Map<THREE.Object3D, HeroLevel | null>();
      const levelFor = (o: THREE.Object3D | null): HeroLevel | null => { for (; o; o = o.parent) if (floorOf.has(o)) return floorOf.get(o)!; return null; };
      if ([...over.values()].some((b) => b.lm.content === 'lamps')) {
        group.updateMatrixWorld(true);
        for (const l of spec.levels) { const n = nodes.get(l.level); if (n) floorOf.set(n, l); }
        const parts = all.flatMap((m) => { const s = m.material as THREE.MeshStandardMaterial, b = bakeOf(m, (swapped.get(s) ?? s) as THREE.MeshStandardMaterial, true); return b?.lm.content ? [{ m, b, l: levelFor(m) }] : []; });
        light = half ? await half.light(glazed, parts, env ?? 0.35) : await LiveLight.prepare(ctx, glazed, parts, env ?? 0.35, pace); made.push(light);
        still(pace);
      }
      const panes = new Panes(ctx); made.push(panes);
      const dress = (m: THREE.Mesh) => {
        const src = m.material as THREE.MeshStandardMaterial, base = (swapped.get(src) ?? src) as THREE.MeshStandardMaterial;
        const clear = glassy(base), glows = base.name.startsWith('emissive_'), casts = light ? light.sun : !baked;
        m.receiveShadow = casts && !clear; m.castShadow = casts && !clear && !glows;
        base.userData.weather = false;
        stopSun(m, casts);
        if (!base.isMeshStandardMaterial) return;
        if (clear) base.depthWrite = false;
        if (glowsByDay(m)) {
          const layers = light?.plan(undefined, null, clear).lit;
          panes.dress(m, base, (s) => lit(s, { fill, shade: baked && !light, vertex: false, layers }) as unknown as THREE.MeshStandardMaterial);
          return;
        }
        m.material = base;
        if (!baked && env === undefined && !(base as THREE.MeshPhysicalMaterial).transmission) return;
        const lm = bakeOf(m, base, !!light);
        if (light && (!lm || lm.lm.content)) {
          const glass = clear || (isGlass(m, base) && !m.userData.glazing);
          if (glass) { m.castShadow = m.receiveShadow = false; stopSun(m, casts); }
          const P = light.plan(lm, levelFor(m), glass), k = `${base.uuid}|${lm ? list.indexOf(lm.lm) : -1}|${lm?.each}${lm?.attr}|${P.key}|${glass}`;
          let c = cache.get(k) as THREE.MeshStandardNodeMaterial | undefined;
          if (!c) {
            c = lit(base, { fill, shade: false, vertex: !!lm?.lm.vertex && !lm.each, layers: P.lit });
            calibrateLit(c, P.lamps * (lm?.lm.scale ?? 1), P.day * (lm?.lm.daylight?.scale ?? 1), lm?.sky ?? null);
            if (lm?.t) { c.lightMap = lm.t; c.lightMapIntensity = 1; if (c.aoMap?.channel === lm.t.channel) c.aoMap = null; }
            if (P.lit.night?.t) Object.assign(c, { heroNight: P.lit.night.t });
            cache.set(k, c); made.push(c);
          }
          m.material = c;
          return;
        }
        const key = `${base.uuid}|${lm ? list.indexOf(lm.lm) : -1}`;
        let out = cache.get(key);
        if (!out) {
          const look: Look = { fill, shade: baked, vertex: !!lm?.lm.vertex };
          const c = lit(base, look);
          if (lm) {
            c.lightMap = lm.t; c.lightMapIntensity = (lm.lm.scale ?? 1) * Math.PI * spec.exposure * GAIN;
            if (lm.t && c.aoMap?.channel === lm.t.channel) c.aoMap = null;
          }
          cache.set(key, (out = c)); made.push(c);
        }
        m.material = out;
      };
      await inTurns(inParts(all.length, 32, (from, to) => { for (let k = from; k < to; k++) dress(all[k]); }));
      lightFlames(all, made, ctx);

      fitElevators(e, spec, group, mesh, all, made, !!half);
      const boxes: Load['boxes'] = [], by = new Map<string, HeroSpec['furniture']>();
      for (const f of spec.furniture) { const k = `${f.level}|${f.asset}`, l = by.get(k); if (l) l.push(f); else by.set(k, [f]); }
      const feet = new Map<number, Footing[]>(), shade = new FurnitureShade(spec, e.extra?.interior, light?.surround ?? null);
      for (const fs of by.values()) if (!nodes.has(fs[0].level)) { const n = new THREE.Group(); group.add(n); nodes.set(fs[0].level, n); }
      group.updateMatrixWorld(true);
      const up = new THREE.Vector3(0, 1, 0), turn = new THREE.Quaternion(), one = new THREE.Vector3(), pos = new THREE.Vector3(), M = new THREE.Matrix4();
      await Promise.all([...by.values()].map(async (fs) => {
        const id = fs[0].asset, a = A.get(id);
        if (!a) { console.warn(`[interiors] ${e.id}: no furniture ${id}`); return; }
        const l = pieceLod(a), own = mine(a), model = await steps.item('furniture', furnish(a, l), a, l);
        if (!model || signalOf(pace)?.aborted) return;
        if (own || borrowed(a)) texels.model(model);
        model.scene.updateMatrixWorld(true);
        const holder = nodes.get(fs[0].level)!, toLocal = holder.matrixWorld.clone().invert();
        packing.model(a, model.scene);
        const placed = fs.map((f) => new THREE.Matrix4().compose(pos.set(f.at[0], f.y, f.at[1]), turn.setFromAxisAngle(up, f.yaw), one.setScalar(f.scale)));
        const first = copies.length;
        for (const m of meshesOf(model.scene)) {
          const c = new THREE.InstancedMesh(m.geometry, m.material, fs.length);
          placed.forEach((P, k) => c.setMatrixAt(k, M.multiplyMatrices(toLocal, P).multiply(m.matrixWorld)));
          c.computeBoundingSphere(); copies.push(c);
          holder.add(c); dress(c);
        }
        shade.add(fs, model.scene, copies.slice(first));
        if (light) {
          const box = new THREE.Box3().setFromObject(model.scene), lv = levelOf(spec, fs[0].level)!, on = feet.get(lv.level) ?? [];
          feet.set(lv.level, on);
          if (!box.isEmpty()) fs.forEach((f, k) => { if (Math.abs(f.y - (roomIn(lv, ...f.at, f.y)?.y ?? lv.y)) < 0.25 && a.scale?.origin !== 'wall' && a.scale?.origin !== 'ceiling') on.push({ at: placed[k], box }); });
        }
        if (fs.some((f) => f.solid)) {
          const box = new THREE.Box3().setFromObject(model.scene), size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
          fs.forEach((f, k) => { if (f.solid) boxes.push({ c: mid.clone().applyMatrix4(placed[k]), s: size.clone().multiplyScalar(f.scale), yaw: f.yaw }); });
        }
      }));
      still(pace);
      group.updateMatrixWorld(true);
      early?.end(); calm.end(); if (this.calm === calm) this.calm = undefined;
      await packing.finish([...all, ...copies]);
      more.spare([...all, ...copies]);
      await inTurns(measureSeats(spec.people, [...all, ...copies]));
      await inTurns(measureTables(half && spec.parts?.some((k) => k.wing) ? { people: spec.people, parts: [] } : spec, [...all, ...copies], half?.e));
      await shade.settle(turns);
      still(pace);
      const hung = hangDoors(e, spec, group, mesh, all, made, !!half);
      if (gates.size) hung.walls = hung.walls.filter((m) => !gates.has(m));
      for (const m of gates) m.castShadow = false;
      if (light?.sun && half && !turns) { made.push(markLevels(spec, group, nodes, [...all, ...copies])); light.gather(group, [...all, ...copies]); }
      else if (light?.sun) made.push(await light.gatherAway(spec, group, nodes, [...all, ...copies], turns));
      playTvs(spec.id, e.extra?.interior, [...all, ...copies], made, ctx);
      for (const [lv, on] of feet) {
        const c = contactShadows(on, spec.origin, made);
        if (!c) continue;
        group.add(c); group.updateMatrixWorld(true); nodes.get(lv)!.attach(c);
      }
      await dressPools(ctx, spec, e.extra?.interior, light, [...all, ...copies], made, inTurns);
      if (!half) await Following.attach(e.id, q, group, all, made);
      if (light && fine) {
        const worn = new Set<THREE.Mesh>([...all, ...copies, ...meshesOf(group)]);
        evenOut([...worn]);
      }
      cullCopies([...all, ...copies]);
      cullCells(this.ctx, hung.walls, made, () => !!this.here);
      packPlainMaps(ctx, group);
      texels.settle(group);
      if (baked) packBakedLight(this.ctx, e.extra?.interior, spec, group, light?.scale ?? 1);
      panes.also = nightGlow(ctx, spec, [...all, ...copies], made);
      return { group, nodes, ...mesh, ...hung, boxes, free, baked, light, panes };
    } catch (err) { free(); throw err; }
  }

   
  show() {
    const l = this.got;
    if (!l || this.cols.length) return;
    const ph = this.ctx.physics, tag = { kind: 'interior', id: this.spec.b.id, ref: this.spec.b.id };
    this.ctx.scene.add(l.group);
    l.light?.arrive();
    this.ledges = keepOffLedges(ph, this.spec);
    this.off.push(() => this.ledges());
    l.group.updateMatrixWorld(true);
    this.cols = [ph.addTrimesh(l.v, l.i, tag), ...l.boxes.map((b) => ph.addBox(b.c, b.s, b.yaw, tag))];
    l.parts?.show(this.cols);
    this.cols.push(...this.caps.stand(this.spec));
    this.folds = new Folds(capFolds(this.spec));
    this.foldMoves = -1;
    this.fold(true);
    this.followWings();
    if (l.parts) {
      const walk = (this.stairWalk = new StairWalk(this.spec, l.parts));
      const wait = (a: V3, b: V3) => !!this.here && this.host.free() && !elevatorsOf(this.spec)?.ride && walk.bars(this.here.l, a, b);
      waits.set(ph, wait);
      this.off.push(() => { if (waits.get(ph) === wait) waits.delete(ph); this.stairWalk = null; });
    }
    refreshQueries(ph);
    const fence = guards(this.spec, (x, y, z) => this.floorAt(x, y, z, 1, 1.5) !== undefined);
    for (const g of fence) this.cols.push(ph.addBox(g.c, g.s, g.yaw, tag));
    if (fence.length) refreshQueries(ph);
    this.seatsOff?.();
    this.seatsOff = keepOffSeats(ph, l, this.spec, this.cols, this.ctx.assets, () => !!this.here && !this.parked && !this.seat);
    this.off.push(this.seatsOff);
    this.off.push(occupy(this.ctx, this.spec, () => !!this.here && !this.parked && !this.seat && this.host.free()));
    this.off.push(vacate(this.ctx, this.spec, this.e.extra?.interior));
    this.wire();
  }
  hide() {
    lookOut(this.e, this.spec, null);
    wakeMoonShade(this, this.ctx.services.env);
    this.stand();
    this.audience?.reset();
    this.seatsOff?.();
    for (const f of [...this.off, ...this.lamps, ...this.crowd.values()]) f();
    this.off = []; this.lamps = []; this.lampLevel = null; this.crowd.clear(); this.throng.reset(); this.info.clear();
    for (const c of this.cols) this.ctx.physics.remove(c);
    this.caps.clear();
    this.unfold();
    this.folds?.end();
    this.folds = null;
    this.cols = []; this.here = null; this.parked = false;
    if (this.got?.parts) this.got.parts.pinned = false;
    this.sees = null;
    shutDoors(this.spec);
    this.got?.parts?.hide();
    this.got?.group.removeFromParent();
    if (seal) sealOutdoors(this.ctx, null);
    watchClosed(this.ctx, this.e, this.spec, undefined, null);
    enclose(this.ctx.scene, null);
    refreshQueries(this.ctx.physics);
  }

  parked = false;
  private ledges = () => {};

  park(at: Place) {
    this.show();
    if (!this.got) return;
    this.stand();
    const was = this.here;
    this.parked = true;
    if (this.got?.parts) this.got.parts.pinned = true;
    this.ledges();
    this.ledges = () => {};
    const l = levelOf(this.spec, at.level) ?? this.spec.levels[0];
    this.here = { l, r: was?.l === l && was.r ? was.r : roomIn(l, ...at.at) };
    this.safe = at;
    if (!was) this.throng.arrive();
    this.sync(was?.l);
  }
  unpark(at: Place) {
    if (!this.parked) return;
    const was = this.here?.l;
    this.parked = false;
    this.ledges = keepOffLedges(this.ctx.physics, this.spec);
    const l = levelOf(this.spec, at.level) ?? this.spec.levels[0];
    this.here = { l, r: was === l && this.here?.r ? this.here.r : roomIn(l, ...at.at) };
    this.safe = at;
    this.sync(was);
  }
  openStair(w: WalkStair, on: boolean) {
    const g = this.got?.group;
    if (g) for (const o of hiddenIn(g, w, this.got?.parts?.moves, !!drumCore(this.spec))) o.visible = !on || capShut(w.hop);
    this.caps.open(w.hop, on);
    this.fold();
  }
  capBar(c: RAPIER.Collider) { return this.caps.has(c); }
  private folds: Folds | null = null;
  private foldMoves = -1;
  unfold: () => void = () => {};
  foldDue() {
    const l = this.got;
    if (!l || !this.folds) return false;
    const moves = l.parts?.moves ?? 0;
    return this.folds.lacks(capFolds(this.spec)) || (moves !== this.foldMoves && this.folds.stale(l.group));
  }
  fold(now = false) {
    const l = this.got;
    if (!l || !this.folds) return;
    if (now) {
      const list = capFolds(this.spec);
      if (this.folds.lacks(list)) this.folds.set(list);
      this.foldMoves = l.parts?.moves ?? 0;
      this.folds.add(l.group);
    } else if (!this.folding && this.foldDue()) this.fold(true);
    this.folds.follow();
  }
  folding = false;
  private caps = new CapBars<RAPIER.Collider>(
    (at, size, yaw) => this.ctx.physics.addBox(at, size, yaw, { kind: 'interior', id: this.spec.b.id, ref: this.spec.b.id }),
    (c, on) => { if (typeof c.setEnabled !== 'function' || c.isEnabled() === on) return; c.setEnabled(on); refreshQueries(this.ctx.physics); },
  );

  private floored = (x: number, y: number, z: number) => this.floorAt(x, y, z) !== undefined;

  private floorAt(x: number, y: number, z: number, up = 0.6, down = 1.2) {
    const ray = new RAPIER.Ray({ x, y: y + up, z }, { x: 0, y: -1, z: 0 });
    let best = -1;
    for (const c of this.cols) { const d = c.castRay(ray, up + down, true); if (d >= 0 && (best < 0 || d < best)) best = d; }
    return best < 0 ? undefined : y + up - best;
  }
  private footing(x: number, y: number, z: number) {
    const f = this.floorAt(x, y, z);
    if (f === undefined) return undefined;
    const body = new RAPIER.Capsule(0.6, 0.3), at = { x, y: f + 1.15, z }, turn = { x: 0, y: 0, z: 0, w: 1 };
    return this.cols.some((c) => c.intersectsShape(body, at, turn)) ? undefined : f;
  }

  target(o: { level?: number; at?: XZ; yaw?: number; via?: Place }, from?: Place): Place {
    const s = this.spec, at = o.at && Number.isFinite(o.at[0] + o.at[1]) ? o.at : undefined;
    const by = at && arrivedBy(s, (x, y, z) => this.footing(x, y, z));
    if (by) return by;
    let p: Place;
    if (o.via && !at) {
      p = o.via;
      const w = s.behind && this.cols.length ? s.behind.ways.find((q) => q.loose && q.at === o.via) : undefined;
      if (w) p = this.settle(w);
    }
    else if (!at && !Number.isFinite(o.level)) p = s.spawn;
    else {
      let l = Number.isFinite(o.level) ? nearestLevel(s, o.level!) : levelOf(s, s.spawn.level)!;
      if (!Number.isFinite(o.level) && at && !roomIn(l, ...at)) l = s.levels.find((q) => roomIn(q, ...at)) ?? l;
      if (at) p = this.near(l, at, from?.level === l.level ? from.y : undefined) ?? home(s, l, at);
      else p = from?.level === l.level ? from : home(s, l);
    }
    if (o.via && !at) p = arrival(this, sideArrival(p, (x, y, z) => this.footing(x, y, z), this.cols.length > 0)!);
    return { ...p, yaw: o.yaw !== undefined && Number.isFinite(o.yaw) ? o.yaw : p.yaw };
  }
  private settle(w: InnerWay) { return settleWay(this.spec, w, (x, y, z) => this.footing(x, y, z)); }
  private near(l: HeroLevel, at: XZ, h?: number): Place | null {
    const r = roomIn(l, ...at, h);
    if (!r) return null;
    const y = this.footing(at[0], r.spot.y, at[1]) ?? this.footing(at[0], r.y, at[1]);
    return y === undefined ? r.spot : { at: [at[0], at[1]], y, yaw: r.spot.yaw, level: l.level };
  }

  precompile() { return this.got ? precompile(this.ctx, this.got.group) : undefined; }

  arrived(p: Place) {
    if (this.parked) { this.parked = false; this.ledges = keepOffLedges(this.ctx.physics, this.spec); }
    const l = levelOf(this.spec, p.level) ?? this.spec.levels[0], v = this.ctx.services.player.position;
    this.here = { l, r: roomIn(l, v.x, v.z, v.y) ?? roomIn(l, ...p.at, p.y) };
    this.safe = p; this.stand();
    this.stairWalk?.reset();
    shutDoors(this.spec); swingDoors(this.ctx, this.spec, 0, v);
    this.throng.arrive();
    this.audience?.arrive();
    Following.follow(this.got?.group, v, 1.6);
    this.sync();
  }

  private enclose(g: Load) {
    const levels = [...g.nodes.values()];
    if (!g.parts) { enclose(this.ctx.scene, g.group, g.walls, levels); void mendWalls(this.ctx, this.spec, g.group, g.walls); return; }
    g.parts.moved = () => { if (g.parts!.winged && this.here && !this.parked) this.wingsMoved(); this.enclose(g); };
    enclose(this.ctx.scene, g.group, g.parts.walls, [...levels, ...g.parts.here]);
    void mendWalls(this.ctx, this.spec, g.group, g.parts.walls);
  }
  private sees: ((q: HeroLevel) => boolean) | null = null;
  private seatsOff: (() => void) | null = null;
  private wingsSeen = -1;
  private seated: HeroSpec['seats'][number] | null = null;
  private followWings() {
    const parts = this.got?.parts, winged = !!parts?.winged || !!this.spec.parts?.some((p) => p.wing);
    if (!winged) return;
    const keep = (q: Owned) => !!this.got && (!this.got.parts || this.got.parts.owns(q));
    this.throng.keep = keep;
    this.throng.keepAt = (n, at) => !!this.got && (!this.got.parts || this.got.parts.ownsAt(n, at));
    if (this.audience) {
      const a = this.audience;
      a.keep = keep;
      parts?.countSitters(() => a.sitters);
    }
  }
  private riseFromGone() {
    const parts = this.got?.parts;
    if (parts?.winged && this.seat && this.seated && !parts.owns(this.seated)) this.stand(true);
  }
  private wingsMoved() {
    const g = this.got, h = this.here, sees = this.sees;
    if (!g?.parts || !h || !sees) return;
    this.wingsSeen = g.parts.moves;
        this.riseFromGone();
    const { l } = h, v = this.ctx.services.player.position;
    for (const q of this.spec.levels) {
      const on = sees(q), n = g.nodes.get(q.level);
      if (n) n.visible = on;
      if (on && !this.crowd.has(q.level)) this.crowd.set(q.level, this.throng.open(q, l, sees));
      else if (!on) { this.crowd.get(q.level)?.(); this.crowd.delete(q.level); }
    }
    this.throng.regroup(l);
    this.audience?.settle(l, sees);
    retime(this, l, [v.x, v.z]);
    relight(this, l, v);
  }

  private sync(from?: HeroLevel) {
    if (this.here && !this.here.r) { const v = this.ctx.services.player.position; this.here.r = cabRoom(this.spec, this.here.l, v.x, v.z); }
    const parts = this.got?.parts;
    if (parts?.winged) {
      this.sees = null;
      this.followWings();
    }
    if (from) this.stairWalk?.update(this.here!.l, this.ctx.services.player.position);
    if (this.got?.parts) this.got.parts.pinned = this.parked;
    this.got?.parts?.at(this.here!.l, this.parked ? v3(this.safe) : this.ctx.services.player.position);
    if (!from) this.stairWalk?.update(this.here!.l, this.ctx.services.player.position);
    if (this.spec.behind) for (const w of this.spec.behind.ways) if (w.loose && w.at.level === this.here!.l.level) this.settle(w);
    const h = this.here!, { l, r } = h, s = this.spec, i = s.levels.indexOf(l), env = this.ctx.services.env, shut = !this.parked && standIn(l, r, [this.ctx.services.player.position.x, this.ctx.services.player.position.z]);
    const sees = (q: HeroLevel) => q === l || drumSees(s, l.level, q.level) || !!parts?.shows(q.level) || (l.sees ? l.sees.includes(q.level) : Math.abs(s.levels.indexOf(q) - i) <= 1 && (q.sealed === l.sealed || (!q.sealed && !shut) || s.stairs.some((k) => (k.at.level === q.level && k.to.level === l.level) || (k.at.level === l.level && k.to.level === q.level))));
    if (parts?.winged) { this.sees = sees; this.wingsSeen = parts.moves; }
    this.riseFromGone();
    for (const q of s.levels) {
      const on = sees(q), n = this.got?.nodes.get(q.level);
      if (n) n.visible = on;
      if (on && !this.crowd.has(q.level)) this.crowd.set(q.level, this.throng.open(q, l, sees));
      else if (!on) { this.crowd.get(q.level)?.(); this.crowd.delete(q.level); }
    }
    if (this.parked) {
      lookOut(this.e, s, null);
      sealOutdoors(this.ctx, null);
      if (this.got?.parts) this.got.parts.moved = this.got.parts.winged ? () => this.wingsMoved() : null;
      enclose(this.ctx.scene, null);
      watchClosed(this.ctx, this.e, s, undefined, null);
    } else {
      lookOut(this.e, s, l, sees, this.ctx.services?.vehicles?.all, this.ctx);
      sealOutdoors(this.ctx, shut ? { floorY: l.low - 5, height: l.y - l.low + l.floor.height + 15, rooms: [{ room: { id: 'sealed', polygon: rPoly(inset(l.box, -30)) }, kind: 'sealed', doors: [], windows: [] }] } : null);
      if (this.got && !shut) this.enclose(this.got); else { if (this.got?.parts) this.got.parts.moved = this.got.parts.winged ? () => this.wingsMoved() : null; enclose(this.ctx.scene, null); }
      watchClosed(this.ctx, this.e, s, this.got?.group, l, sees);
      const tall = r && r.h > l.h + 0.5, stairs = walksOf(s).filter((w) => w.hop.at.level === l.level);
      const lo = Math.min(l.y, ...stairs.map((w) => w.y)), hi = Math.max(l.y + (tall ? Math.max(l.h, r.y + r.h - l.y) : l.h), ...stairs.map((w) => w.y + Math.max(w.height + 0.4, 3.5)));
      this.host.report({ buildingId: s.b.id, level: l.level, roomId: r?.room.id ?? null, floorY: lo, height: hi - lo });
    }
    const leak = (env as unknown as { room?: { sunLeak?: { value: number } } } | undefined)?.room?.sunLeak;
    this.audience?.settle(l, sees);
    this.got?.panes.update();
    if (parts?.winged) this.throng.regroup(l, false);
    this.throng.settle(l);
    if (this.got?.light) this.got.light.update(l, this.ctx.services.player.position);
    else if (this.got?.baked && leak) leak.value = 0;
    const lit = parts?.winged ? (q: HeroSpec['lamps'][number]) => parts.owns(q) : undefined;
    timeLamps(this, this.ctx, s, l, this.safe.at, this.off, lit);
    this.lampLevel = l;
    lightLevel(this, this.ctx, s, l, v3(this.safe), this.lamps, !!from && sees(from), lit);
  }

  update(dt: number, p: V3) {
    const h = this.here;
    if (h && this.sees && this.got?.parts?.winged && this.got.parts.moves !== this.wingsSeen) this.wingsMoved();
    if (h) this.audience?.update(dt, p);
    if (!h) return;
    swingDoors(this.ctx, this.spec, dt, p);
    easeLamps(this, dt);
    if (this.parked) { this.got?.parts?.at(h.l, v3(this.safe)); this.throng.follow(p); this.throng.update(dt, p, h.l.level); return; }
    if (this.seat) {
      const I = this.ctx.input;
      this.seat.t += dt;
      if (this.seat.walk?.step(dt)) this.sitDown();
      if (this.seat.t > 0.4 && (I.pressed('jump') || I.pressed('forward') || I.pressed('back') || I.pressed('left') || I.pressed('right'))) this.stand(true);
      return;
    }
    runElevators(this.spec, dt, p);
    const stair = heldOn(this.spec, h.l.level, p), out = onWalkStair(this.spec, p) ? null : walkedOut(this.spec, p, this.floored);
    if (out && this.host.free()) { this.host.go(() => this.host.leave(out)); return; }
    const pl = this.ctx.services.player;
    this.throng.follow(p); this.throng.update(dt, p, h.l.level);
    if (catchFall(this.ctx, this, dt, p, this.safe, () => this.host.free(), (q) => this.host.move(q))) return;
    if (!elevatorsOf(this.spec)?.ride) this.stairWalk?.update(h.l, p);
    if (stair) return;
    if (pl.grounded === false) {
      if (p.y < this.spec.levels[0].low - 3) void this.host.move(this.safe);
      return;
    }
    const now = locate(this.spec, p.x, p.y, p.z, h.l), r = now.r ?? (now.l === h.l ? h.r : null);
    if (now.l !== h.l && this.stays(h.l, now.l, p)) return;
    if (now.l !== h.l && this.stairWalk && !this.stairWalk.open(now.l, p) && this.stairWalk.behind(h.l, now.l, p)) return;
    if (now.l !== h.l && onClosedStair(this.spec, h.l.level, p, true) && (!now.r || !this.spec.stairs.some((k) => joins(k, h.l.level, now.l.level) && climbed(k, h.l.level, p.y) > 0 && offStair(this.spec, k, p.x, p.z) < 0.5))) return;
    if (now.l !== h.l && this.stairWalk && !this.stairWalk.open(now.l, p) && this.stairWalk.open(h.l, p) && !onward(this.spec, h.l.level, p)) {
      if (this.got?.parts?.winged) this.got.parts.bars(h.l, { x: this.safe.at[0], z: this.safe.at[1] }, p, now.l);
      this.stairWalk.ask(now.l, p); return;
    }
    if (now.r) this.safe = { at: [p.x, p.z], y: p.y, yaw: pl.yaw, level: now.l.level };
    if (now.l === h.l && r === h.r) return;
    this.here = { l: now.l, r };
    this.sync(h.l);
  }

  private stays(l: HeroLevel, to: HeroLevel, p: V3) {
    const r = roomIn(l, p.x, p.z, p.y);
    if (!r || r.spot.y > r.y - 0.3 || to.y > l.y || p.y < r.spot.y - 1.5) return false;
    return !this.spec.stairs.some((k) => [k.at.level, k.to.level].includes(l.level) && [k.at.level, k.to.level].includes(to.level));
  }

  late() {
    followLamps(this);
    if (this.here && this.got?.panes.any) this.got.panes.update();
    if (this.here && this.got?.light) this.got.light.update(this.here.l, this.ctx.services.player.position);
    if (this.here && this.got?.light) restMoonShade(this, this.ctx.services.env, this.e, this.spec, this.got.light);
    if (this.here) Following.follow(this.got?.group, this.ctx.camera?.position);
  }

  private wire() {
    const I = new WayOut(this.ctx.interactions, () => this.ctx.services.player.position), s = this.spec, H = this.host, on = () => !!this.here && !this.parked && !this.seat && H.free();
    const name = `Leave ${heroLeaveName(s, siteName(s), this.e.name, this.ctx.data?.businesses)}`;
    const back = sideWayOut(s, name, on, (x) => H.go(() => H.leave(x)));
    if (back) this.off.push(this.ctx.interactions.add(back), () => endSideVisit(s));
    for (const x of s.exits) {
      const raw = this.e.extra?.interior, way = leaveWay(s, x, [0, 0], exitSpread(raw, x), exitWidth(raw, x)), me = () => this.ctx.services.player.position;
      const along = (w: typeof way) => () => { if (!on()) return false; const p = me(); return leaveOpen(w, p.x, p.z, p.y); };
      this.off.push(offerExit({ add: (i) => I.exit(i) }, raw, s.exits, x, { label: name, at: { x: way.at[0], y: x.at.y, z: way.at[1] }, radius: way.radius, reach: { own: 0.6, also: [v3(x.inside)] }, enabled: along(way), run: () => H.go(() => H.leave(x)) }, (shift) => {
        const w = leaveWay(s, x, shift, 0, exitWidth(raw, x));
        return { radius: w.radius, reach: { own: 0.6, also: [v3(x.inside)] }, enabled: along(w) };
      }));
    }
    const x0 = s.exits[0], far = x0 && x0.inside.level === s.spawn.level && gap(x0.inside.at, s.spawn.at) < 8 && gap(x0.inside.at, s.spawn.at) > 0.3;
    const spare = spareOpen(s, 1.8);
    if (far) this.off.push(I.add({ label: name, at: { x: s.spawn.at[0], y: s.spawn.y, z: s.spawn.at[1] }, radius: 1.8, priority: -1, enabled: () => { if (!on()) return false; const p = this.ctx.services.player.position; return spare(p.x, p.z, p.y); }, run: () => H.go(() => H.leave(x0)) }));
    if (!s.exits.length && !s.behind) this.off.push(I.add({ label: 'Exit building', at: null, priority: -1, enabled: on, run: () => H.go(() => H.leave()) }));

    const ride = (h: HeroHop) => H.go(() => (h.leave ? H.onward(h) : H.move(h.to)), h.kind === 'elevator' ? 'elevator_ding' : 'door_metal');
    const label = (h: HeroHop) => {
      if (h.label) return wayLabel(s, h);
      const l = levelOf(s, h.to.level), to = l ? floorLabel(l.floor) : floorLabel({ level: h.to.level } as HeroLevel['floor']);
      if (h.kind === 'door' || !wayOf(s, h)) return `Go on into ${s.b.name || s.layout.name}`;
      return `Take ${h.kind} ${wayOf(s, h) > 0 ? 'up' : 'down'} to ${to}`;
    };
    const done = new Set<HeroHop>();
    if (s.partial && s.hops.some((o) => o.kind === 'elevator')) prepareBeyond(s);
    const lifts = startElevators({ ctx: this.ctx, spec: s, colliders: this.cols, on, move: (p) => H.move(p), arrived: (p) => this.arrived(p), fade: ride, ...(this.got?.parts && { ahead: (n: number, at?: XZ) => this.got?.parts?.ahead(n, at) ?? Promise.resolve(() => {}), holds: (n: number, at?: XZ) => !!this.got?.parts?.holds(n, at) }) }, done);
    if (lifts) this.off.push(lifts);
    for (const h of s.hops) {
      if (done.has(h)) continue;
      const hud = this.ctx.services.hud;
      if (h.kind === 'elevator' && hud?.menu) {
        const stem = (id: string) => id.replace(/[\W_]*(m|n|-)?\d+$/, '');
        const arrives = (o: HeroHop, k: HeroHop) => !o.leave && o.to.level === k.at.level && gap(o.to.at, k.at.at) < 3;
        const same = (o: HeroHop) => o.kind === 'elevator' && (gap(o.at.at, h.at.at) < 3 || (stem(o.id) === stem(h.id) && gap(o.at.at, h.at.at) < 10) || (s.partial && (arrives(o, h) || arrives(h, o))));
        const here = s.hops.filter((o) => o.at.level === h.at.level && same(o));
        const stops = new Map<number, HeroHop>();
        for (const o of [...here, ...s.hops.filter((o) => o.at.level !== h.at.level && same(o))]) if (stopOf(s, o) !== floorOf(s, h.at.level) && (!stops.has(stopOf(s, o)) || (stops.get(stopOf(s, o))!.leave && !o.leave))) stops.set(stopOf(s, o), o);
        const lines = [...stops.values()].map((o) => ({ n: stopOf(s, o), y: stopHeight(s, o), item: { label: levelStop(s, o), run: () => ride(o) } as MenuItem }));
        lines.push({ n: floorOf(s, h.at.level), y: levelOf(s, h.at.level)!.y, item: { label: floorLabel(levelOf(s, h.at.level)!.floor), detail: 'You are here', disabled: true, run: () => {} } });
        const items = inOrder(lines).map((q) => q.item);
        const more = () => beyondBank(s, h.at.level, h.at.at).filter((o) => !lines.some((q) => q.n === o.level));
        const open = () => hud.menu('Elevator', inOrder([...lines, ...more().map((o) => ({ n: o.level, y: o.y, item: { label: o.label, run: () => ride(o.ride) } as MenuItem }))]).map((q) => q.item));
        if (stops.size > 1) {
          here.forEach((o) => done.add(o));
          this.off.push(offerAtBank(I, here, { label: 'Take elevator', at: v3(h.at), radius: 2, reach: HOP, priority: 1, enabled: on, run: () => (more().length ? open() : hud.menu('Elevator', items)) }));
          continue;
        }
        if (s.partial && stopOf(s, h) !== floorOf(s, h.at.level)) {
          const said = levelLabel(s, h, label(h));
          let told: string | null = null;
          this.off.push(I.add({ get label() { return told ?? (more().length ? 'Take elevator' : said); }, set label(v: string) { told = v; }, at: v3(h.at), radius: 2, reach: HOP, priority: h.id === 'onward' ? -1 : 1, enabled: h.leave ? () => on() && !isWalking(h) && !doorShut(h) : on, run: () => (more().length ? open() : ride(h)) }));
          continue;
        }
      }
      const twin = s.hops.some((o) => o !== h && o.at.level === h.at.level && stopOf(s, o) > stopOf(s, h) && gap(o.at.at, h.at.at) < 2);
      this.off.push(I.add({ label: levelLabel(s, h, label(h)), at: v3(h.at), radius: 2, reach: HOP, priority: h.id === 'onward' ? -1 : 1, action: twin ? 'vehicle' : 'interact', enabled: h.leave ? () => on() && !isWalking(h) && !doorShut(h) : on, run: () => ride(h) }));
      const end = h.leave ? closedEnd(h) : null;
      if (end) this.off.push(I.add({ label: levelLabel(s, h, label(h)), at: end, radius: 2, reach: HOP, priority: 1, enabled: () => on() && !isWalking(h) && !doorShut(h), run: () => ride(h) }));
    }
    for (const q of s.seats) this.off.push(I.add({ label: q.label, at: { x: q.at[0], y: q.floor, z: q.at[1] }, radius: 1.5, reach: SEAT, enabled: () => on() && (!this.got?.parts?.winged || this.got.parts.owns(q)) && !this.seating.taken(q) && seatFree(this.ctx, q), run: () => this.sit(q) }));
    this.off.push(I.settle());
  }

  private sit(q: HeroSpec['seats'][number]) {
    if (this.seating.taken(q) || (this.got?.parts?.winged && !this.got.parts.owns(q))) return;
    const S = this.ctx.services, off = S.characters?.seatOffset?.('sit'), [fx, fz] = yawForward(q.yaw);
    S.player.setLocked(true);
    const walk = S.player.toSeat?.({ x: q.at[0], y: q.floor, z: q.at[1] }, q.yaw);
    const rx = -fz, rz = fx, o = off ?? { x: 0, y: 0.47, z: 0 };
    const at = { x: q.at[0] - rx * o.x + fx * o.z, y: q.y - o.y, z: q.at[1] - rz * o.x + fz * o.z };
    this.audience?.sit(at);
    this.seated = q;
    this.seat = { at, yaw: q.yaw, t: 0, walk, off: this.ctx.interactions.add({ label: 'Stand up', at: null, priority: 5, run: () => this.stand(true) }) };
    if (!walk?.walking) this.sitDown();
  }
  private sitDown() { if (this.seat) this.seating.sit(this.seat.at, this.seat.yaw); }
  stand(rise = false) {
    if (!rise) this.seating.rise(true);
    if (!this.seat) return;
    this.audience?.sit(null);
    if (rise) { this.seat.walk?.rise(); this.seating.rise(false); }
    this.seat.off(); this.seat = null;
    const pl = this.ctx.services.player;
    pl.setLocked(false); pl.character?.play('idle');
  }

  room(id: string): RoomInfo | null {
    const l = this.here?.l, r = l?.rooms.find((q) => q.room.id === id);
    if (!l || !r) return null;
    let out = this.info.get(r);
    if (!out) {
      const group = new THREE.Group(), c = rCenter(r.box);
      group.name = `room:${id}`; group.position.set(c[0], r.y, c[1]);
      out = { room: r.room, kind: normKind(r.room.kind, this.spec.layout.kind), area: r.area, floorY: r.y, height: r.h, box: { center: c, yaw: 0, width: rw(r.box), depth: rd(r.box) }, spot: r.spot, doors: [], windows: [], walls: [], furniture: [], group };
      for (const w of this.spec.windows) if (w.level === l.level && w.n && (w.room ? w.room === id : roomIn(l, w.at[0] + w.n[0] * 0.5, w.at[1] + w.n[1] * 0.5, w.y, HUNG) === r)) out.windows.push({ at: w.at, yaw: w.yaw, width: w.w, height: w.h, kind: 'window', to: null });
      for (const x of this.spec.exits) if (x.at.level === l.level && roomIn(l, ...x.inside.at, x.inside.y) === r) out.doors.push({ at: x.at.at, yaw: wrapAngle(x.at.yaw + Math.PI), width: x.width, height: 2.4, kind: 'exit', to: null });
      this.info.set(r, out);
    }
    return out;
  }
  unit(u: string) { return (this.here?.l.rooms ?? []).filter((r) => r.room.unit === u).map((r) => this.room(r.room.id)!); }
  freeSpot(at?: XZ, id?: string): Spot | null {
    const h = this.here;
    if (!h) return null;
    const p = this.ctx.services.player.position;
    if (id !== undefined) {
      const r = h.l.rooms.find((q) => q.room.id === id);
      if (!r || (this.got?.parts?.winged && !this.got.parts.owns({ level: h.l.level, at: r.spot.at, room: id }))) return null;
      return at && roomIn(h.l, ...at, r.spot.y) === r ? this.near(h.l, at, r.spot.y) : r.spot;
    }
    const q: XZ = at ?? [p.x, p.z];
    if (at && this.got?.parts?.winged && !this.got.parts.ownsAt(h.l.level, at)) return null;
    return this.near(h.l, q, p.y) ?? home(this.spec, h.l, q);
  }
  static back(h: HeroHop): Place {
    return backThrough(h);
  }
}
