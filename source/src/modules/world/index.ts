import * as THREE from 'three/webgpu';
import { offline } from '../../core/offline.ts';
import { Posts } from './rendering/lightpop/posts.ts';
import type { Chunk } from '../../core/chunks.ts';
import { groundsOf } from '../../core/building-grounds.ts';
import { occlusion } from '../../core/occlusion.ts';
import { innerWalls } from './ewperf/inoutside.ts';
import type { Entrance, XZ } from '../../core/data.ts';
import { RAPIER } from '../../core/physics.ts';
import { defineModule, type Ctx, type Quality } from '../../core/types.ts';
import type { ParkingStall, StreetProp } from './api.ts';
import { Arena } from './arena.ts';
import { creekTreeless } from './creek/fix-trees.ts';
import { takesEarly } from '../../core/hillclimb/load/mats-gate.ts';
import { useSparseLayers } from './sparse-layers.ts';
import { clearPaths, loadBaked } from './pathclear/load.ts';
import { applyFit, loadFit } from './terrainfix/herofit/load.ts';
import { seatAll } from './terrainfix/props/baked.ts';
import { loadSeats } from './terrainfix/props/load.ts';
import { zoneBox } from './areas.ts';
import { alleyFurniture, alleyGround, clearAlleys } from './alleys.ts';
import { pouredBehind } from './seams-roads-lawn.ts';
import { planOf } from './infra/build.ts';
import { half, inSite, wallBlocksDoor } from './clearance.ts';
import { homeApproach } from '../homes/approach.ts';
import { dropClearedWalls } from '../homes/int-homes/site/walls.ts';
import type {} from '../heroes/api.ts';
import { clearsDoor, heroGrounds } from './hero-sites.ts';
import { isPlanter } from './planters.ts';
import { insetsOf } from '../../core/insets.ts';
import { heroClears, heroClearsBarrier, heroesOver, insetClears, insetClearsBarrier, insetsOver } from './heroes.ts';
import { startPads } from './rack-pads.ts';
import { refitWays } from './terrainfix/cuts/refit.ts';
import { startFootings } from './terrainfix/grade/footings.ts';
import { loadAprons } from './terrainfix/roads/load-aprons.ts';
import { DecalView } from './decal-view.ts';
import { RoadWear } from './realism/roadwear.ts';
import { gapCover } from './seams-roads-gaps.ts';
import { FAR, TILE, horizon, type ChunkData } from './build-chunk.ts';
import { footprintsNear } from './footprints.ts';
import { LAMP, glowOf, type Lens, type SignQuad } from './build-props.ts';
import { Colliders } from './collide.ts';
import { Outages } from './douse.ts';
import { clearsBarrier, clearsItem, collideCuts, prepareCuts, serveCuts } from './cuts/view.ts';
import { fillModelPools } from './nwater/pools.ts';
import { guardCourt } from './terrainfix/ugrad/guard.ts';
import { withStandIn } from './terrainfix/ugrad/site.ts';
import { Graph } from './graph.ts';
import { WalkAhead } from './hillclimb/fzdrive-walk.ts';
import { narrowIndex } from './hillclimb/mem-wgeo-room.ts';
import { loosenCrossings } from './nport1/crossings.ts';
import { Infra } from './infra/view.ts';
import { fetchPlan } from './hillclimb/wplan-load.ts';
import { CURB_W } from './layout.ts';
import { streamFor } from '../../core/stream.ts';
import { Library } from './library.ts';
import { sharpenLabels } from './blur/props-labels.ts';
import { makeMaterials, type WorldMaterials } from './material.ts';
import { dressGround } from './dress.ts';
import type { MeshData } from './mesh.ts';
import { Model, applyBare, inputOf } from './model.ts';
import { Grates } from './grates.ts';
import { carriageways } from './carriageways.ts';
import { tracksOf } from './rail-clearance.ts';
import { loosenStreetLamps } from './nport1/streetlamps.ts';
import { Pool } from './pool.ts';
import { chunkSource, lookAhead, openCells, type ChunkSource } from './hillclimb/wstreet-cells.ts';
import { makeGround, type Ground } from './realism/ground.ts';
import { withCurbs } from './realism/curbs-material.ts';
import { withApronShading } from './storefronts/apron-shader.ts';
import { applyAprons, fetchAprons } from './terrainfix/paths/load.ts';
import { withFinishes } from './showcase/finish-shading.ts';
import { crossing, type Barrier, type Item } from './props.ts';
import { roadMarks } from './nroad/marks.ts';
import { gameWatch } from './realism/trails-games.ts';
import { openChannels } from './nwater/channels.ts';
import { TrailsView, trailsLevel, trailsPatches } from './realism/trails.ts';
import { deckPatches } from './terrainfix/decks/decks.ts';
import { poolPatches } from './triage/pools.ts';
import { Civic } from './realism/civic.ts';
import { CivicLenses } from './realism/civic-lenses.ts';
import { sheetNight, useCivicSigns } from './realism/civic-signs.ts';
import { WaterView } from './realism/water.ts';
import { LiveSpray } from './realism/water-pool-spray.ts';
import { Router } from './route.ts';
import { shareDriveNet } from './move-guide/drivenet.ts';
import { looseGoals } from './ncol3/goals.ts';
import { blockages } from './blockage.ts';
import { settings } from './setting.ts';
import { Signals } from './signals.ts';
import { scrambleIn } from './ngarage/scramble.ts';
import { Labels, SignAtlas } from './signs.ts';
import { ToppleView } from './topple-view.ts';
import { bulbOf, surveyed } from './traits.ts';
import { CHUNK, cellKey, inPoly, Grid, segDist } from './util.ts';
import { Dimmed, Follow, giveWay } from './vacancy.ts';
import { releaseModel } from './hillclimb/mem-wheap.ts';
import { packModel, packRouter } from './hillclimb/mem-wpack.ts';

const RADII: Record<Quality, number[]> = { low: [120, 350, 1200], medium: [180, 500, 1600], high: [240, 650, 2200], ultra: [320, 900, 3000] };

const SCALE: Record<Quality, number> = { low: 0.55, medium: 0.8, high: 1, ultra: 1.3 };
const SHADOWS: Record<Quality, number> = { low: 0, medium: 160, high: 260, ultra: 400 };
const shadowReach = (ctx: Ctx) => (ctx.renderer.shadowMap.enabled ? SHADOWS[ctx.config.quality] ?? 0 : 0);

function geometry(d: MeshData) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(d.pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(d.nor, 3, true));
  g.setAttribute('uv', new THREE.BufferAttribute(d.uv, 2));
  g.setAttribute('wcol', new THREE.BufferAttribute(d.col, 4, true));
  if (d.cell) g.setAttribute('wcell', new THREE.BufferAttribute(d.cell, 1));
  g.setIndex(new THREE.BufferAttribute(narrowIndex(d.idx, d.pos.length / 3), 1));
  g.computeBoundingSphere();
  return g;
}
function mesh(d: MeshData, m: THREE.Material, name: string) {
  const o = new THREE.Mesh(geometry(d), m);
  o.name = name; o.receiveShadow = true; o.matrixAutoUpdate = false;
  return o;
}

const LENS_ON = [[1.6, 0.0, 0.0], [1.8, 0.7, 0.0], [0.0, 1.5, 0.75]], LENS_OFF = [[0.08, 0.01, 0.01], [0.08, 0.05, 0.01], [0.01, 0.06, 0.04]];

class Lenses {
  sets = new Set<Lens[]>();
  mesh: THREE.InstancedMesh;
  list: Lens[] = [];
  dirty = true; timer = 0;
  private M: Model;
  constructor(M: Model, scene: THREE.Scene) {
    this.M = M;
    const g = new THREE.CircleGeometry(0.19, 12).rotateY(Math.PI);
    this.mesh = new THREE.InstancedMesh(g, new THREE.MeshBasicNodeMaterial({ fog: false }), 4096);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(4096 * 3), 3);
    this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.name = 'world.lenses';
    scene.add(this.mesh);
  }
  add(l: Lens[]) { if (!l.length) return () => {}; this.sets.add(l); this.dirty = true; return () => { this.sets.delete(l); this.dirty = true; }; }
  update(dt: number, t: number) {
    this.timer -= dt;
    if (this.dirty) {
      this.list = [...this.sets].flat().slice(0, 4096);
      const m = new THREE.Matrix4(), s = new THREE.Matrix4().makeScale(1.25, 1.25, 1);
      this.list.forEach((l, i) => { m.makeRotationY(l.yaw).setPosition(l.x, l.y, l.z); if (l.slot === 3) m.multiply(s); this.mesh.setMatrixAt(i, m); });
      this.mesh.count = this.list.length; this.mesh.instanceMatrix.needsUpdate = true;
      this.dirty = false; this.timer = 0;
    }
    if (this.timer > 0) return;
    this.timer = 0.2;
    const c = this.mesh.instanceColor!.array as Float32Array, blink = Math.floor(t * 1.5) % 2 === 0;
    this.list.forEach((l, i) => {
      const ctl = this.M.sig.list[l.c];
      let v: number[];
      if (l.slot === 4) v = (Math.floor(t * 2) + l.phase) % 2 ? LENS_ON[1] : LENS_OFF[1];
      else if (l.slot === 3) { const w = Signals.walk(ctl, l.phase, t); v = w === 'walk' ? [2, 2, 2] : w === 'flash' && !blink ? [0.05, 0.03, 0.01] : [2.5, 0.6, 0.03]; }
      else { const st = Signals.light(ctl, l.phase, t); v = (st === 'red' ? 0 : st === 'yellow' ? 1 : 2) === l.slot ? LENS_ON[l.slot] : LENS_OFF[l.slot]; }
      c[i * 3] = v[0]; c[i * 3 + 1] = v[1]; c[i * 3 + 2] = v[2];
    });
    this.mesh.instanceColor!.needsUpdate = true;
  }
}

class FarGround {
  tiles: { i: number; j: number; objs: THREE.Object3D[]; job?: Promise<void> }[] = [];
  pool: ChunkSource; scene: THREE.Scene; reach: number;
  constructor(M: Model, pool: ChunkSource, scene: THREE.Scene, reach: number) {
    this.pool = pool; this.scene = scene; this.reach = reach;
    const b = M.input.bounds, S = TILE * CHUNK;
    for (let i = Math.floor(b.minX / S); i <= Math.floor((b.maxX - 1) / S); i++) for (let j = Math.floor(b.minZ / S); j <= Math.floor((b.maxZ - 1) / S); j++) this.tiles.push({ i, j, objs: [] });
  }
  update(x: number, z: number) {
    const S = TILE * CHUNK, jobs: Promise<void>[] = [];
    for (const t of this.tiles) {
      const d = Math.hypot(Math.max(t.i * S - x, 0, x - (t.i + 1) * S), Math.max(t.j * S - z, 0, z - (t.j + 1) * S));
      for (const o of t.objs) o.visible = d <= this.reach;
      if (d > this.reach + 300) continue;
      t.job ??= this.pool.request(t.i, t.j, FAR, 30000 + d).then((c) => {
        for (const [g, m] of [[c.ground, mats.far], [water.tag(c.water, t.i * S, t.j * S), water.far]] as const) if (g) {
          const o = mesh(g, m, 'world.far');
          o.position.set(t.i * S, 0, t.j * S); o.updateMatrix();
          t.objs.push(o); this.scene.add(o);
        }
      }, (e) => console.error('[world] far tile', e));
      jobs.push(t.job);
    }
    return Promise.all(jobs);
  }
}

let water: WaterView, held: Grates, jets: LiveSpray | undefined;
let topple: ToppleView;
let watchGames: ReturnType<typeof gameWatch>;
let ground: Ground | null = null;
let goals: ReturnType<typeof looseGoals> | undefined;
let lookT = 0, arenas: Record<'ground' | 'solid' | 'water' | 'signs', Arena>, M: Model, mats: WorldMaterials, labels: Labels, decals: DecalView | RoadWear | null, trails: TrailsView, cols: Colliders, lenses: Lenses | CivicLenses, civic: Civic | undefined, lib: Library, far: FarGround, farT = 0;
let infra: Infra | null = null;
let fit: ReturnType<typeof loadFit> | undefined;
let seats: ReturnType<typeof loadSeats> | undefined;

const materialsIn = takesEarly('world', ['decals', 'heroes']);

export default defineModule({
  name: 'world',
  order: 20,
  async init(ctx) {
    const t0 = performance.now(), q = ctx.config.quality;
    useSparseLayers(ctx.renderer);
    const baked = loadBaked(ctx);
    if (!offline.on) openCells(ctx);
    const planned = fetchPlan(ctx);
    seats = offline.on ? undefined : loadSeats(ctx);
    fit = offline.on ? undefined : loadFit(ctx);
    lib = new Library(ctx.assets);
    if (offline.on) offline.plans.furniture = lib;
    const streamer = streamFor(ctx);
    if (streamer) lib.defer(streamer, ctx.renderer.getMaxAnisotropy?.() ?? 4);
    fetchAprons(ctx);
    const cuts = withStandIn(ctx, prepareCuts(ctx));
    const heroes = ctx.config.params.get('skip')?.split(',').includes('heroes') ? [] : ctx.assets.find?.('heroes') ?? [], stands = (id: string) => ctx.geo.buildings.has(id);
    M = new Model({ cuts, heroDrives: await loadAprons(ctx, heroes, stands), ...inputOf(ctx.data, ctx.config.seed, lib.catalog.keys(), insetsOver(heroesOver(lib.catalog.sites(), heroes, (id) => lib.catalog.get(id), stands), insetsOf(ctx), (id) => lib.catalog.get(id), (id) => ctx.data.props?.find((p) => p.id === id)?.at, (x, z) => ctx.geo.height(x, z))), grounds: [...lib.catalog.grounds(), ...heroGrounds(heroes, stands)], trails: trailsLevel(ctx) });
    if (M.cuts?.any) dropClearedWalls(ctx.data, M.F.barriers, (b) => clearsBarrier(M.cuts!, b));
    service(ctx);
    fillModelPools(ctx);
    lib.horizon = (RADII[q] ?? RADII.high)[2];
    refitWays(ctx, M, await baked);
    const scale = SCALE[q] ?? 1, place = settings(M, ctx.data.places ?? [], ctx.data.buildings ?? []);
    if (offline.on) { await lib.init(M, scale, shadowReach(ctx), place.at, place.districts); infra = Infra.plan(ctx, M, lib); offline.plans.world = M; return; }
    await materialsIn(ctx);
    [, decals, trails] = await Promise.all([lib.init(M, scale, shadowReach(ctx), place.at, place.districts), ctx.config.params.get('roadwear') === 'off' ? DecalView.create(M, ctx.assets, ctx.scene, scale) : RoadWear.create(M, ctx), TrailsView.create(ctx, shadowReach(ctx))]);
    clearPaths(ctx, M, lib, await baked);
    lib.settle(M);
    const worn = decals instanceof RoadWear ? decals : null;
    M.input.decals = !!decals; M.input.worn = !!worn;
    M.input.wires = lib.wires?.length ? lib.wires : undefined;
    infra = await Infra.open(ctx, M, lib, planned);
    mats = makeMaterials(ctx.services.materials, q, Math.min(q === 'low' ? 2 : 8, ctx.renderer.getMaxAnisotropy?.() ?? 4), ctx.data.manifest.bounds);
    withFinishes(M);
    ground = withCurbs(ctx, M, makeGround(ctx, M, mats, worn));
    withApronShading(M, ground);
    if (!ground) worn?.paint(mats.ground);
    M.input.civic = q !== 'low' || undefined;
    lenses = M.input.civic ? new CivicLenses(M, ctx.scene) : new Lenses(M, ctx.scene);
    const hm = mesh(horizon(M.t), mats.horizon, 'world.horizon');
    hm.frustumCulled = false;
    ctx.scene.add(hm);
    console.info(`[world] ${M.g.edges.length} edges, ${M.L.junctions.length} junctions, ${M.sig.list.length} signals, ${M.F.items.length} props, ${lib.models} authored models in ${Math.round(performance.now() - t0)} ms`);
  },
  async start(ctx) {
    const S = ctx.services, marks = S.landmarks?.list ?? [];
    for (const id of lib.replaced) S.buildings?.claim(id);
    const sites = marks.filter((l) => !l.buildingId);
    const off = clearFor(ctx);
    if (M.alleys) S.nature?.keepLawnOff?.(alleyGround(M), 'alleys');
    if (M.kerbs) S.nature?.keepLawnOff?.(pouredBehind(M.kerbs), 'curb-backing');
    warmRoutes();
    S.nature?.keepLawnOff?.(gapCover(M), 'paving-gaps');
    await applyAprons(ctx, M);
    const venues = marks.map((l) => l.buildingId && ctx.geo.buildings.get(l.buildingId)).filter((b) => b && /stadium|arena/.test(b.kind));
    for (const z of M.zones.list) if (z.a.kind === 'pitch' || z.a.kind === 'track') {
      const o = zoneBox(z);
      if (venues.some((b) => b && inPoly(b.polygon, o.cx, o.cz)) || sites.some((l) => Math.hypot(l.at[0] - o.cx, l.at[1] - o.cz) < l.radius * 0.6)) (M.input.bare ??= []).push(z.a.id);
    }
    applyBare(M);
    if (lib.catalog.has('tree_grate')) { const set = grates(ctx, sites); await lib.scatter('tree_grate', set); for (const q of set) held.add(q.x, q.z); }
    await infra?.clear(lib, off);
    startPads(ctx, M, lib.racks(), infra?.plan);
    startFootings(ctx, M, lib, infra?.plan);
    seatAll(M, await seats, lib.laid());
    lib.attach(ctx.scene);
    await infra?.start(shadowReach(ctx));
    water = new WaterView(ctx, M, mats, lib.drawn);
    applyFit(ctx, M, await fit);
    if (lib.streamer && lib.flowing) jets = new LiveSpray(ctx, lib.streamer);
    openChannels(ctx, M);
    const pool = chunkSource(M, lib.drawn, off, (RADII[ctx.config.quality] ?? RADII.high).slice(0, 2), (most = 3) => new Pool(M, lib.drawn, off, Math.max(1, Math.min(most, (navigator.hardwareConcurrency || 4) - 2))));
    pool.hold();
    ctx.events.on('game:ready', () => pool.open());
    const atlas = new SignAtlas(ctx.renderer);
    if (M.input.civic) {
      civic = new Civic(M, lib.drawn, S.materials, ctx.config.quality, SCALE[ctx.config.quality] ?? 1, shadowReach(ctx), { capture: ctx.config.capture, flowing: lib.flowing });
      if (civic.signs.size) useCivicSigns(atlas, civic.signs, lib.signs);
      if (!civic.signs.size) sharpenLabels(atlas.faces, lib.signs);
      civic.settle(ctx.chunks.focus.x, ctx.chunks.focus.z);
      ctx.scene.add(civic.group);
    }
    labels = new Labels(atlas, ctx.scene, lib.signs, lib.hosts);
    if (M.cuts) { collideCuts(ctx, M, M.cuts); guardCourt(ctx, M.cuts); }
    watchGames = gameWatch((tag) => { trails.hide(tag); cols.lend(tag); });
    arenas = { ground: new Arena('world.ground', ground?.material ?? mats.ground), solid: new Arena('world.solid', mats.solid, shadowReach(ctx)), water: new Arena('world.water', water.surface), signs: new Arena('world.signs', atlas.mat) };
    topple = new ToppleView(ctx, { M, lib, labels, atlas, civic, trails, ...arenas });
    cols = new Colliders(M, ctx.physics, lib.solidsOf, topple.topple);
    S.world!.breakables = topple.topple;
    for (const a of Object.values(arenas)) { ctx.scene.add(a.mesh); all.push(a); }
    water.mount(arenas.water.mesh);
    goals = looseGoals(ctx, M, trails, (x, y, z) => topple.seen(x, y, z));
    const before = ctx.scene.onBeforeRender;
    ctx.scene.onBeforeRender = function (...args) { before.apply(this, args); if (args[2] === ctx.camera) { view(ctx.camera, ctx.time); water.view(ctx.camera, ctx.time); } };
    const insets = insetsOf(ctx);
    const posts = new Posts(ctx, S.env, lib, civic, lenses);
    const glows = new Dimmed((l: Library['lights'][number]) => posts.tie(S.env?.addLamp(l, l.color ?? 0xffdca8, l.power ?? 5, l.range ?? 22), l)), lamp = (l: Library['lights'][number]) => { if (!insets.cuts(l.x, l.y, l.z)) glows.add(l); };
    for (const l of lib.lights) lamp(l);

    const lit = new Map<object, (() => void) | undefined>(), st = lib.streamer;
    const kept = new Follow<Item>((it) => { lit.get(it)?.(); lit.delete(it); }, (it) => light(it));
    const outages = new Outages<Item>((it) => { lit.get(it)?.(); lit.delete(it); }, (it) => light(it));
    topple.douse = outages.set;
    const light = (it: Item) => {
      if (kept.dark(it) || outages.has(it)) { kept.add(it); return; }
      const l = it.off ? undefined : glowOf(it);
      if (!l) return;
      const a = lib.light(it), [lx, ly, lz] = a ? [a.at.x, a.at.y - 0.15, a.at.z] : l.at, c = Math.cos(it.yaw), s = Math.sin(it.yaw);
      const off = S.env?.addLamp({ x: it.x + lx * c + lz * s, y: it.y + ly, z: it.z - lx * s + lz * c }, (surveyed(it.src?.tags) && !(a?.own && a.color) ? bulbOf(it.src?.tags) : undefined) ?? a?.color ?? l.color, l.power, a?.range_m ?? l.range);
      lit.set(it, posts.tie(off, it)); kept.add(it);
    };
    for (const it of M.F.items) light(it);
    giveWay(ctx, cols, [lib, civic, labels, glows, kept]);
    loosenCrossings(ctx, M, lib, cols, topple, civic, lenses, arenas, atlas);
    if (st) Object.assign(st, { onLight: lamp, onSigns: (q: SignQuad[]) => labels.add(q), relight: (it: Item) => { lit.get(it)?.(); lit.delete(it); light(it); } });
    const shown = new Set(lib.drawn), first = M.F.items.length + M.F.barriers.length;
    for (let i = 0; i < M.F.peds.length; i++) { const q = M.F.peds[i]; if (q.more?.lamp && !shown.has(first + M.F.poles.length + i)) S.env?.addLamp({ x: q.x, y: q.y + 8, z: q.z }, LAMP.lamp.color, LAMP.lamp.power, LAMP.lamp.range); }
    M.F.poles.forEach((q, i) => {
      if (!q.more?.lamp || shown.has(first + i)) return;
      const c = Math.cos(q.yaw), s = Math.sin(q.yaw);
      S.env?.addLamp({ x: q.x + 2.3 * c, y: q.y + 8.5, z: q.z - 2.3 * s }, bulbOf(q.more.lamp.tags) ?? LAMP.lamp.color, LAMP.lamp.power, LAMP.lamp.range);
    });

    loosenStreetLamps(ctx, M, lib, cols, topple);
    const radii = RADII[ctx.config.quality] ?? RADII.high;
    far = new FarGround(M, pool, ctx.scene, radii[2]);
    const settle = (x: number, z: number) => { settled.x = x; settled.z = z; cols.update(x, z, true); infra?.collide(x, z, true); decals?.update(x, z); return far.update(x, z); };
    const live = new Map<number, number>();
    const mark = (ch: Chunk, n: number) => { const k = cellKey(ch.i, ch.j), v = (live.get(k) ?? 0) + n; live.set(k, v); mats.cover(ch.i, ch.j, v > 0); };
    ctx.chunks.addLayer({
      name: 'world', radii: radii.slice(0, 2),
      async build(ch: Chunk) {
        const f = ctx.chunks.focus;
        const around = ch.lod === 0 && Math.hypot(f.x - settled.x, f.z - settled.z) > 100 ? settle(f.x, f.z) : null;
        const site = lib.stream(ch.i, ch.j);
        const d = Math.hypot((ch.i + 0.5) * CHUNK - f.x, (ch.j + 0.5) * CHUNK - f.z);
        const data = await pool.request(ch.i, ch.j, ch.lod, ch.lod * 10000 + d);
        fill(ch, data, atlas);
        infra?.fill(ch, data.infra);
        mark(ch, 1); ch.onDispose(() => mark(ch, -1));
        await around; await site;
      },
    });
    ctx.events.on('game:ready', () => void settle(ctx.chunks.focus.x, ctx.chunks.focus.z));
    ctx.events.on('player:teleport', (p) => void settle(p.x, p.z));
    releaseModel(M);
    packModel(M);
  },
  update(dt, ctx) {
    const p = ctx.services.player?.position ?? ctx.chunks.focus;
    cols.update(p.x, p.z);
    infra?.update(dt, p.x, p.z);
    if (Math.hypot(p.x - settled.x, p.z - settled.z) < 100) { settled.x = p.x; settled.z = p.z; }
    goals?.update(p.x, p.z);
    decals?.update(p.x, p.z);
    water.update(dt);
    topple.update(dt, p.x, p.z);
    lenses.update(dt, ctx.time);
    if (lib.beacons.size && (lookT -= dt) <= 0) { lookT = 0.5; senseCrossings(ctx, p.x, p.z); }
    if ((farT -= dt) <= 0) { farT = 1; void far.update(p.x, p.z); lookAhead(p.x, p.z); }
  },
  lateUpdate(_dt, ctx) {
    watchGames(ctx.services.activities);
    ground?.update();
    const n = ctx.services.env?.night ?? 0;
    mats.night.value = n;
    if (lenses instanceof CivicLenses) { lenses.night.value = sheetNight.value = n; civic?.setNight(n); }
    lib.setNight(n);
    infra?.setNight(n);
    if (lenses.dirty) lenses.update(0, ctx.time);
  },
});

function senseCrossings(ctx: Ctx, x: number, z: number) {
  const { player, pedestrians } = ctx.services;
  for (const b of lib.beacons) {
    if (Math.hypot(b.x - x, b.z - z) > 250) continue;
    const on = (q: { x: number; z: number }) => crossing(b, q.x, q.z);
    if ((player?.mode === 'foot' && !player.dead && on(player.position)) || pedestrians?.near(b.x, b.z, b.hw + 4).some((q) => /cross|wait|walk/.test(q.state) && on(q.position))) b.until = ctx.time + 8;
  }
}

const settled = { x: 1e9, z: 1e9 };
const look = new THREE.Vector3(), all: Arena[] = [], frustum = new THREE.Frustum(), clipM = new THREE.Matrix4();
function view(cam: THREE.PerspectiveCamera, t: number) {
  const { x, z } = cam.position;
  cam.getWorldDirection(look);
  const l = Math.hypot(look.x, look.z);
  const cone = Math.atan(Math.tan((cam.fov * Math.PI) / 360) * cam.aspect) * 1.1 + Math.asin(Math.min(1, Math.abs(look.y))) * 0.8;
  cam.updateMatrixWorld();
  clipM.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
  frustum.setFromProjectionMatrix(clipM, cam.coordinateSystem, cam.reversedDepth);
  const walls = occlusion(cam);
  for (const a of all) a.update(frustum, clipM, cam.position, walls);
  infra?.view(frustum, clipM, cam.position, walls?.enclosed.occupied ? walls : null);
  trails.update(frustum, clipM, cam);
    lib.setTime(t); lib.streamer?.view(cam, frustum); jets?.view(cam, frustum, t);
  lib.behind(innerWalls(walls));
  if (l > 0.6) lib.update(x, z, look.x / l, look.z / l, cone); else lib.update(x, z);
  labels.update(x, z);
  if (civic) { civic.setTime(t); if (l > 0.6) civic.update(cam.position, look.x / l, look.z / l, cone); else civic.update(cam.position); }
}

function grates(ctx: Ctx, sites: { at: XZ; radius: number }[]) {
  const N = ctx.services.nature, open = lib.catalog.variants('tree_grate')[0]?.extra?.opening_radius_m as number | undefined, out: { x: number; y: number; z: number; yaw: number }[] = [];
  if (!N) return out;
  const paved = (x: number, z: number) => /^(concrete|sidewalk|pavers)$/.test(M.ground(x, z, -1e9).key);
  const cut = insetsOf(ctx), seen = new Set<string>(), reach = open ? open * 1.5 : 0.45;
  for (const zn of M.zones.list) {
    if (zn.a.kind !== 'plaza' || (zn.front ? held.claimed : zn.size < 30)) continue;
    const o = zoneBox(zn), r = Math.hypot(o.hl, o.hw);
    if (r > 250) continue;
    for (const t of N.treesNear(o.cx, o.cz, r)) {
      if (cut.holds(t.x, M.t.at(t.x, t.z), t.z)) continue;
      if (zn.front) {
        const q = !seen.has(t.id) && inPoly(zn.poly, t.x, t.z) ? held.spot(t.x, t.z, t.trunk) : null;
        if (q) { seen.add(t.id); out.push({ x: t.x, z: t.z, ...q }); }
        continue;
      }
      if (seen.has(t.id) || t.trunk > reach || !inPoly(zn.poly, t.x, t.z)) continue;
      seen.add(t.id);
      if (M.F.inBuilding(t.x, t.z, 0.8) || sites.some((l) => Math.hypot(t.x - l.at[0], t.z - l.at[1]) < l.radius)) continue;
      if ([[0, 0], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]].every(([a, b]) => paved(t.x + a, t.z + b))) out.push({ x: t.x, y: M.ground(t.x, t.z, -1e9).y + 0.012, z: t.z, yaw: Math.atan2(-o.uz, o.ux) });
    }
  }
  return out;
}

function stallsNear(x: number, z: number, r: number, painted: boolean) {
  const out: ParkingStall[] = [];
  for (const zn of M.zones.grid.near(x, z, r)) if (zn.a.kind === 'parking')
    for (const s of painted ? M.F.painted(zn) : M.F.stalls(zn)) if (Math.hypot(s.x - x, s.z - z) <= r) out.push({ x: s.x, z: s.z, yaw: s.yaw, width: s.w, length: s.l, areaId: zn.a.id });
  return out;
}

function clearFor(ctx: Ctx) {
  const S = ctx.services, hero = S.heroes?.clearance, marks = [...(S.landmarks?.list ?? []), ...(hero?.sites ?? [])], sites = marks.filter((l) => !l.buildingId);
  const doors: Entrance[] = [];
  for (const l of marks) {
    const b = l.buildingId ? ctx.geo.buildings.get(l.buildingId) : undefined;
    if (b) doors.push(...(S.buildings?.entrances?.(b) ?? []), ...(b.entrances ?? []).filter((e) => e.at));
  }
  const shells: RAPIER.Collider[] = [];
  const ids = new Set(marks.filter((l) => l.buildingId).map((l) => l.buildingId));
  if (marks.length) ctx.physics.world.forEachCollider((c) => {
    const t = ctx.physics.tagOf(c);
    if (t?.kind === 'landmark' || (t?.kind === 'building' && t.id && ids.has(t.id)) || (t?.kind === 'hedge' && t.id)) shells.push(c);
  });
  const small = new RAPIER.Cuboid(0.5, 1.2, 0.5), wide = new RAPIER.Cuboid(1.4, 1.5, 1.4), up = { x: 0, y: 0, z: 0, w: 1 };
  const touches = (it: Item) => shells.some((c) => c.intersectsShape(it.inferred ? wide : small, { x: it.x, y: it.y + (it.inferred ? 1.6 : 1.4), z: it.z }, up));
  const plinth = new RAPIER.Cuboid(1.1, 1.2, 1.1);
  const insets = insetsOf(ctx);
  const grounds = groundsOf(ctx.data);
  const approach = homeApproach(ctx.data);
  const dug = M.cuts?.any ? M.cuts : undefined;
  const off = M.F.clear((it) => {
    if (it.yard) return false;
    if (dug && clearsItem(dug, it, half(it))) return true;
    if (insetClears(insets, it) && !it.src?.tags?.signal_pole) return true;
    if (inSite(it, sites) || (heroClears(hero, it) && !it.src?.tags?.signal_pole)) return true;
    if (it.inferred && !/^(stop_sign|yield_sign|manhole)$/.test(it.kind) && approach(it.x, it.z, half(it))) return true;
    if (grounds && it.inferred && (grounds.clears(it.kind, it.x, it.z) || grounds.drops(it.kind, it.x, it.z) || (it.kind !== 'manhole' && grounds.onApron(it.x, it.z)))) return true;
    if (M.F.holds(it)) return false;
    if (it.kind === 'manhole') return false;
    if (/sign$/.test(it.kind) && !it.inferred) return false;
    if (marks.some((l) => Math.hypot(it.x - l.at[0], it.z - l.at[1]) < l.radius + 25) && (doors.some((e) => clearsDoor(it, e)) || touches(it))) return true;
    if (it.kind === 'post_lamp' && !it.low && surveyed(it.src?.tags) && marks.some((l) => Math.hypot(it.x - l.at[0], it.z - l.at[1]) < l.radius + 10) && shells.some((c) => c.intersectsShape(plinth, { x: it.x, y: it.y + 1.5, z: it.z }, up))) return true;
    return it.inferred && it.kind !== 'stop_sign' && (!!S.nature?.treesNear(it.x, it.z, Math.max(1.3, half(it) + 0.2)).length || !!grounds?.stump(it.x, it.z, Math.max(1.3, half(it) + 0.2)));
  });
  const kerb = new RAPIER.Cuboid(1, 0.45, 1), post = new RAPIER.Cuboid(0.15, 0.45, 0.15);
  const clashes = (b: Barrier) => {
    if ((b.kind !== 'wall' && b.kind !== 'curbwall') || !shells.length) return false;
    const [x0, z0] = b.pts[0];
    if (!marks.some((l) => Math.hypot(x0 - l.at[0], z0 - l.at[1]) < l.radius + 45)) return false;
    const bed = isPlanter(b), near = doors.filter((e) => Math.hypot(e.at[0] - x0, e.at[1] - z0) < 40);
    const reach = new RAPIER.Cuboid(30, 15, 30), mid = { x: x0, y: M.t.at(x0, z0), z: z0 }, here = shells.filter((c) => c.intersectsShape(reach, mid, up));
    if (!here.length && !near.length) return false;
    for (let k = 1; k < b.pts.length; k++) {
      const [ax, az] = b.pts[k - 1], [bx, bz] = b.pts[k], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / 1.5));
      for (let i = 0; i <= n; i++) {
        const x = ax + ((bx - ax) * i) / n, z = az + ((bz - az) * i) / n, y = M.t.at(x, z) + 0.9;
        if (near.some((e) => wallBlocksDoor(b, x, y, z, e)) || here.some((c) => c.intersectsShape(bed ? post : kerb, { x, y, z }, up))) return true;
      }
    }
    return false;
  };
  for (const i of M.F.clearBarriers((b) => (dug && clearsBarrier(dug, b)) || heroClearsBarrier(hero, b) || insetClearsBarrier(insets, b, (x, z) => M.t.at(x, z)) || b.pts.some(([x, z]) => sites.some((l) => Math.hypot(x - l.at[0], z - l.at[1]) < l.radius)) || clashes(b))) off.push(M.F.items.length + i);
  if (M.alleys) {
    const posts = new Grid<{ x: number; z: number; r: number }>(16);
    for (const b of planOf(M)?.bodies ?? []) {
      if (b.type === 'mesh' || b.y > M.t.at(b.x, b.z) + 2) continue;
      const r = b.type === 'post' ? b.r : Math.max(b.w, b.d) / 2;
      posts.add({ x: b.x, z: b.z, r }, b.x - r, b.z - r, b.x + r, b.z + r);
    }
    const probe = (x: number, z: number): Item => ({ id: 'alley:', kind: 'bollard', x, y: M.t.at(x, z), z, yaw: 0, inferred: true });
    off.push(...clearAlleys(M, {
      taken(x, z, r) {
        if (approach(x, z, r) || (grounds && (grounds.clears('dumpster', x, z) || grounds.onApron(x, z))) || posts.some(x, z, r, (q) => Math.hypot(q.x - x, q.z - z) < q.r + r)) return true;
        const it = probe(x, z);
        return insetClears(insets, it) || heroClears(hero, it) || (marks.some((l) => Math.hypot(x - l.at[0], z - l.at[1]) < l.radius + 25) && (doors.some((e) => clearsDoor(it, e)) || touches(it)));
      },
      trunks(a, b, r) {
        const x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2;
        return !!S.nature?.treesNear(x, z, Math.hypot(a[0] - b[0], a[1] - b[1]) / 2 + r + 1).some((t) => segDist(t.x, t.z, a, b) < r + t.trunk);
      },
    }));
  }
  return off;
}

function fill(ch: Chunk, d: ChunkData, atlas: SignAtlas) {
  const unfill = d.ground && arenas.ground.add(d.ground, undefined, !!ground && ch.lod === 0);
  if (d.ground && ground && ch.lod === 0) ch.onDispose(ground.add(d.ground));
  if (unfill) ch.onDispose(unfill);
  if (d.solid) ch.onDispose(arenas.solid.add(d.solid, ch.lod === 0 ? d.cast : undefined));
  if (d.water) ch.onDispose(arenas.water.add(water.tag(d.water)));
  if (d.trails) ch.onDispose(trails.add(d.trails, ch.lod, ground));
  const s = d.signs.length ? atlas.data(d.signs) : null;
  if (s) { ch.onDispose(arenas.signs.add(s)); ch.onDispose(() => atlas.release(s)); }
  ch.onDispose(lenses.add(d.lenses));
  if (d.solid && ch.lod === 0) topple.filled();
}

let warmRoutes: () => unknown = () => 0;

function service(ctx: Ctx) {
  let drive: Router | null = null, walk: Router | null = null;
  const driver = () => {
    if (drive) return drive;
    const skip = new Set(lib.replaced);
    for (const l of ctx.services.landmarks?.list ?? []) if (l.buildingId) skip.add(l.buildingId);
    const g = ctx.services.buildings ? M.g.without(blockages(M.g, ctx.data.roads ?? [], ctx.data.buildings ?? [], (x, z) => M.t.at(x, z), skip)) : M.g;
    return (drive = packRouter(new Router(g, 'drive', (n) => (M.sig.byNode.has(M.g.nodes[n.i]) ? 6 : n.edges.length > 2 ? 1.5 : 0)), M.g));
  };
  const ahead = new WalkAhead(() => ctx.data.roads);
  warmRoutes = () => { driver(); if (!ctx.config.capture) ahead.start(); };
  shareDriveNet(ctx, driver, (n) => (M.sig.byNode.has(M.g.nodes[n.i]) ? 6 : n.edges.length > 2 ? 1.5 : 0));
  const walker = () => {
    if (walk) return walk;
    walk = ahead.take() ?? new Router(new Graph(ctx.data.roads, true), 'walk');
    walk.walkOff = (e, side) => {
      const src = M.g.byRoad.get(e.road.id)?.[0], sd = src && M.L.streets[src.i].side[side > 0 ? 1 : 0];
      return sd?.walk ? e.hw + CURB_W + sd.verge + sd.walk / 2 : Math.max(0, e.hw - 0.8);
    };
    return walk;
  };
  const cache = new Map<string, XZ[]>();
  ctx.services.world = {
    groundY: (x, z, y) => M.ground(x, z, y).y,
    surfaceAt: (x, z, y) => M.ground(x, z, y).key,
    dressGround: (d) => { dressGround(d, [arenas.ground.mesh.material as THREE.Material, mats.far], ctx.services.env?.uniforms?.wetness); trails.dress(d); },
    concreteRoadAt: (x, z, y) => M.concreteRoad(x, z, y),
    roadMarksNear: roadMarks(M, () => (decals instanceof RoadWear ? decals.wear : null)),
    carriageways: () => carriageways(M),
    route(a, b, mode) {
      const k = `${mode}${a[0].toFixed(0)},${a[1].toFixed(0)},${b[0].toFixed(0)},${b[1].toFixed(0)}`;
      let r = cache.get(k);
      if (!r) {
        r = (mode === 'walk' ? walker() : driver()).route(a, b);
        if (cache.size > 200) cache.clear();
        cache.set(k, r);
      }
      return r.map((p) => [p[0], p[1]]);
    },
    streetName(x, z) {
      const hs = M.g.near(x, z, 60, (e) => !!e.road.name && e.cls === 'drive');
      hs.sort((p, q) => p.d - p.e.hw - (q.d - q.e.hw));
      return hs[0]?.e.road.name ?? M.g.near(x, z, 15, (e) => !!e.road.name && e.cls === 'walk')[0]?.e.road.name;
    },
    signal: (n, r) => M.sig.light(n, r, ctx.time),
    scramble(n, r) { const f = M.sig.find(n, r); return !f || f[1] < 0 ? null : scrambleIn(f[0], ctx.time); },
    walkSignal(n, r) { const f = M.sig.find(n, r); return !f || f[1] < 0 ? 'none' : Signals.walk(f[0], f[1], ctx.time); },
    control(n, r) {
      const node = M.g.byId.get(n);
      for (const e of M.g.byRoad.get(r.id) ?? []) {
        const k = e.b === node ? 1 : e.a === node ? 0 : -1;
        if (k === -1) continue;
        const en = M.L.streets[e.i].end[k];
        return { kind: en.ctl === 'yield' ? 'none' : en.ctl, stopDistance: en.stop || en.trim };
      }
      return { kind: 'none', stopDistance: 0 };
    },
    parkingStalls: (x, z, r) => stallsNear(x, z, r, true),
    gridStalls: (x, z, r) => stallsNear(x, z, r, false),
    structures: [],
    grates: (held = new Grates(M, ctx.geo)),
    treeless: creekTreeless(M),
    ...(M.cuts && { cuts: serveCuts(ctx, M.cuts) }),
    alleys: () => alleyFurniture(M),
    lendBins: () => { M.input.lentBins = true; },
    patches: [...M.patches.map(({ id, polygon, clear, trees, felled }) => (felled ? { id, polygon, clear, trees, felled } : { id, polygon, clear, trees })), ...trailsPatches(M), ...deckPatches(M), ...poolPatches(M)],
    railClearance: tracksOf(M.L),
    anchorsNear: (x, z, r, kind) => lib.anchorsNear(x, z, r, kind),
    footprintsNear: (x, z, r) => footprintsNear(M, lib.solidsOf, x, z, r),
    polesNear(x, z, r) {
      const out: { x: number; z: number }[] = [];
      for (let i = Math.floor((x - r) / CHUNK); i <= Math.floor((x + r) / CHUNK); i++) for (let j = Math.floor((z - r) / CHUNK); j <= Math.floor((z + r) / CHUNK); j++) {
        const k = cellKey(i, j);
        for (const p of [...(M.F.poleByChunk.get(k) ?? []), ...(M.F.pedByChunk.get(k) ?? [])]) if (Math.hypot(p.x - x, p.z - z) <= r) out.push({ x: p.x, z: p.z });
      }
      return out;
    },
    propsNear(x, z, r) {
      const out: StreetProp[] = [];
      for (let i = Math.floor((x - r) / CHUNK); i <= Math.floor((x + r) / CHUNK); i++) for (let j = Math.floor((z - r) / CHUNK); j <= Math.floor((z + r) / CHUNK); j++)
        for (const p of M.F.byChunk.get(cellKey(i, j)) ?? []) if (!p.off && !(p.yard && p.kind === 'asset') && Math.hypot(p.x - x, p.z - z) <= r) out.push({ id: p.id, kind: p.kind, x: p.x, y: p.y, z: p.z, yaw: p.yaw, inferred: p.inferred, ...lib.infoOf(p) });
      infra?.propsNear(x, z, r, out);
      return out;
    },
  };
}
