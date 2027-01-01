import * as THREE from 'three/webgpu';
import { offline } from '../../core/offline.ts';
import { chunkKey, type Chunk } from '../../core/chunks.ts';
import { lendShopGlass } from './glass/fronts.ts';
import { SpatialHash } from '../../core/geo.ts';
import { addRooms } from './blur/heroreach-room-view.ts';
import { insetsOf } from '../../core/insets.ts';
import { buried, cutSoup, trimCollider, withoutInset } from './inset.ts';
import type { RAPIER } from '../../core/physics.ts';
import { defineModule, type Ctx, type Quality } from '../../core/types.ts';
import { pacedLayer, TURN_MS } from '../../core/seamless/homedoor-settle.ts';
import { reglaze } from './blur/frontlod-glass.ts';
import type { Cover, FrontSurvey, Storefront } from './api.ts';
import { addSolidFronts } from './blur/frontsolid.ts';
import { frontTag } from './blur/steptag.ts';
import { ChunkBuild, coverOf, liveRadius, propRadius, type Lamp } from './build.ts';
import { knocksOf } from './bugdrive/knock.ts';
import { FixtureModels, type HifiOpts } from './fixture-models.ts';
import { Fixtures, type Fixture } from './fixtures.ts';
import { OnFoot } from './kit/room.ts';
import { leaveTerraces } from './terraces.ts';
import { modelShells } from './terraces-live.ts';
import { claimsOutright } from './kit/claim.ts';
import { keptNear } from './kit/green-added.ts';
import { classOf, levelsOf } from './kit/spec.ts';
import { isOpen } from './hours.ts';
import { HoursFade } from './rendering/lightpop/hours-fade.ts';
import { thinLamps } from './kit/sign-light.ts';
import { entranceShops } from './named-entrances.ts';
import { frontPoint, Layout, type Frontage } from './layout.ts';
import { standingAround } from './standing-live.ts';
import { publishDoors } from './storefronts/drawn-door.ts';
import { canvasTex, disposePage, SignMaterials } from './materials.ts';
import { packPage, splitSigns } from './hillclimb/mem-tex.ts';
import { hideRange, savedOf, type Soup } from './mesh.ts';
import { spendSoups } from './hillclimb/mem-sign-soup.ts';
import { capSigns, type SignCap } from './memcap/index.ts';
import { loadFonts } from './paint.ts';
import { followFrontDoors } from './kit/front-entry.ts';
import { yieldPosts } from './standins.ts';
import { keepOffLots } from './terrainfix/props/live.ts';
import type { Detail } from './style.ts';
import type { Obstacle, Site } from './trucks.ts';
import { settled } from './util.ts';
import { meetDoor } from './meet.ts';
import { NearSigns, type NearHold } from './blur/fronts-near.ts';
import '../render/api.ts';
import '../world/api.ts';
import '../buildings/api.ts';
import { publishWholeFronts } from './kit/whole-fronts.ts';
import { followModelDoors } from './kit/model-door.ts';
import '../interiors/api.ts';
import '../landmarks/api.ts';
import '../heroes/api.ts';
import '../transit/api.ts';
import '../nature/api.ts';
import { hardGrounds, quadsOutline } from '../../core/hard-ground.ts';

const QUALITY: Record<Quality, { radii: number[]; density: number; page: number; tables: number }> = {
  low: { radii: [90, 320], density: 80, page: 2048, tables: 2 },
  medium: { radii: [130, 500], density: 100, page: 2048, tables: 3 },
  high: { radii: [170, 640], density: 128, page: 4096, tables: 4 },
  ultra: { radii: [240, 1000], density: 160, page: 4096, tables: 6 },
};

const STREAM: Record<Quality, HifiOpts> = {
  low: { reach: 0.5, tris: 150_000, low: true, merge: { size: 512, layers: 12, caps: [256, 128, 64], anisotropy: 2 } },
  medium: { reach: 0.75, tris: 400_000, low: false, merge: { size: 1024, layers: 10, caps: [512, 256, 128] } },
  high: { reach: 1, tris: 1_000_000, low: false, merge: { size: 1024, layers: 20, caps: [512, 256, 128], anisotropy: 8 } },
  ultra: { reach: 1.4, tris: 1_800_000, low: false, merge: { size: 1024, layers: 32, caps: [1024, 512, 256], anisotropy: 16 } },
};

function streamOpts(c: Ctx): HifiOpts {
  const o = STREAM[c.config.quality] ?? STREAM.high, foot = new OnFoot();
  c.events.on('player:teleport', () => foot.arrive());
  return { ...o, afoot: () => foot.check(c), merge: typeof OffscreenCanvas === 'undefined' ? undefined : { ...o.merge!, renderer: c.renderer, view: { scene: c.scene, camera: c.camera } } };
}

interface Live { meshes: THREE.Mesh[]; owners: Map<string, number>; cols: { c: RAPIER.Collider; b?: string }[]; lamps: { l: Lamp; b?: string; off?: () => void }[]; halo?: THREE.Mesh; near?: NearHold }

let ctxRef: Ctx;

let mats: SignMaterials | undefined;
let fronts: Frontage[] = [];
const live = new Set<Live>();
const hidden = new Set<string>();
let lights: HoursFade | undefined;
let models: FixtureModels | undefined;
let sharp: NearSigns | undefined;
let cap: SignCap | undefined;

let budget = 40;
let slice = 0;
const waiting: (() => void)[] = [];
const share = () => (hurried() ? Math.max(budget, TURN_MS) : budget);
let turn = 0;
const later = () => { const k = ++turn, go = () => { if (k === turn) { turn++; void resume(); } }; if (share() > 3) setTimeout(go, 0); else requestAnimationFrame(go); };
const hurried = pacedLayer('signage', () => { if (waiting.length) later(); });
function breathe(ctx: Ctx): Promise<void> | undefined {
  if (ctx.config.capture) return undefined;
  const now = performance.now(), budget = share();
  if (!waiting.length && now - slice > budget + 50) slice = now;
  if (!waiting.length && now - slice < budget) return undefined;
  if (!waiting.length) later();
  return new Promise((r) => waiting.push(r));
}
async function resume() {
  slice = performance.now();
  const budget = share();
  while (waiting.length && performance.now() - slice < budget) { waiting.shift()!(); await null; }
  if (waiting.length) later();
}

const publish = (f: Frontage): Storefront => ({
  business: f.business, buildingId: f.building?.id, kind: f.style.kind, mode: f.mode === 'directory' ? 'wall' : f.mode,
  door: frontPoint(f, f.door >= 0 ? f.door : f.width / 2, f.truck ? 1.4 : 1), y: f.y, yaw: f.yaw, width: f.width, center: frontPoint(f, f.width / 2, 0),
  colors: { text: f.style.fg, background: f.style.bg, accent: f.style.accent },
});

function applyHidden(l: Live, id: string, h: boolean) {
  const o = l.owners.get(id);
  if (o === undefined) return;
  for (const m of l.meshes) hideRange(m.geometry, o, h);
  l.near?.hide(o, h);
  for (const c of l.cols) if (c.b === id) c.c.setEnabled(!h);
  for (const k of l.lamps) if (k.b === id) { k.off?.(); k.off = h ? undefined : addLamp(k.l); }
}

const addLamp = (l: Lamp) => ctxRef.services.env?.addLamp?.(l.at, l.color, l.intensity, l.range);

async function loadDetails(ctx: Ctx): Promise<Record<string, Detail>> {
  try { const r = await fetch(ctx.asset('modules/signage/details.json')); return r.ok ? (await r.json()).details ?? {} : {}; } catch { return {}; }
}

function setHidden(id: string, h: boolean) {
  if (hidden.has(id) === h) return;
  if (h) hidden.add(id); else hidden.delete(id);
  for (const l of live) applyHidden(l, id, h);
  models?.refresh();
}

const groundOf = (ctx: Ctx) => (x: number, z: number) => {
  const t = ctx.geo.height(x, z), y = ctx.services.world?.groundY?.(x, z, t + 0.3);
  return y !== undefined && Number.isFinite(y) && Math.abs(y - t) < 4 ? y : t;
};

let stops: Obstacle[] | undefined;

function propsAround(ctx: Ctx, x: number, z: number, r: number) {
  return ctx.services.world?.propsNear?.(x, z, r + 15)?.filter((p) => Math.hypot(p.x - x, p.z - z) <= r + (p.radius ? Math.min(p.radius, 15) : 0));
}

function obstaclesFor(ctx: Ctx, f: Frontage): Obstacle[] {
  const [x, z] = frontPoint(f, f.width / 2, 4), r = f.width / 2 + 10, world = ctx.services.world;
  const live = propsAround(ctx, x, z, r);
  const trees = ctx.services.nature?.treeCount ? ctx.services.nature.treesNear?.(x, z, r) : undefined;
  const out: Obstacle[] = f.nearby.filter((p) => (!live || /tree|barrier|stop/.test(p.kind)) && !(trees && /tree/.test(p.kind))).map((p) => ({ x: p.at[0], z: p.at[1], r: propRadius(p.kind, p.radius) }));
  for (const t of trees ?? []) out.push({ x: t.x, z: t.z, r: (t.trunk || 0.25) + 0.5 });
  for (const p of live ?? []) if (!(trees && /tree/.test(String(p.kind)))) out.push({ x: p.x, z: p.z, r: liveRadius(String(p.kind), p.radius) });
  for (const s of (world?.gridStalls ?? world?.parkingStalls)?.(x, z, r) ?? []) out.push({ x: s.x, z: s.z, r: Math.max(s.width, s.length) * 0.45 });
  if (f.building) for (const e of ctx.services.buildings?.entrances?.(f.building) ?? f.building.entrances ?? []) {
    if (!e?.at || Math.hypot(e.at[0] - x, e.at[1] - z) > r) continue;
    for (let d = 0.5; d < 10; d += 1) out.push({ x: e.at[0] - Math.sin(e.yaw || 0) * d, z: e.at[1] - Math.cos(e.yaw || 0) * d, r: 0.6 });
  }
  if (!stops && ctx.services.transit?.stops) stops = ctx.services.transit.stops().map((s) => ({ x: s.at[0], z: s.at[1], r: s.shelter ? 3 : 1.2 }));
  for (const s of stops ?? []) if (Math.abs(s.x - x) < r && Math.abs(s.z - z) < r) out.push(s);
  return out;
}

function siteAround(ctx: Ctx, x: number, z: number, r: number): Site {
  const { world, nature } = ctx.services, trees = nature?.treeCount ? nature.treesNear?.(x, z, r) : undefined;
  const surface = world?.surfaceAt ? (px: number, pz: number) => world.surfaceAt(px, pz, ctx.geo.height(px, pz) + 0.3) : undefined;
  const props = propsAround(ctx, x, z, r);
  if (!props && !trees) return { surface };
  const list: Obstacle[] = (trees ?? []).map((t) => ({ x: t.x, z: t.z, r: (t.trunk || 0.25) + 0.9 }));
  for (const p of props ?? (ctx.data.props ?? []).filter((q) => q.at && !q.points && Math.abs(q.at[0] - x) < r && Math.abs(q.at[1] - z) < r).map((q) => ({ kind: q.kind, x: q.at[0], z: q.at[1], radius: undefined as number | undefined }))) {
    const k = String(p.kind);
    if ((trees && /tree/.test(k)) || /manhole|meter|crossing|crosswalk|marking|decal/.test(k)) continue;
    list.push({ x: p.x, z: p.z, r: /hydrant/.test(k) ? 3 : liveRadius(k, p.radius) });
  }
  return { surface, obstacles: list };
}

export default defineModule({
  name: 'signage',
  order: 45,
  async init(ctx) {
    publishWholeFronts(ctx);
    ctxRef = ctx;
    const { data } = ctx, ground = groundOf(ctx), any = !!data.businesses?.length;
    const fonts = any ? loadFonts(ctx.asset) : Promise.resolve();
    const details = any ? await loadDetails(ctx) : {};
    const insets = insetsOf(ctx), cuts = insets.list, library = () => withoutInset([...(ctx.assets?.entries?.values() ?? [])].filter((e) => !ctx.services.heroes?.clearance?.hides(e.id)), insets, data.props ?? [], ground);
    const owned = new Set((ctx.services.landmarks?.list ?? []).flatMap((l) => (Array.isArray(l.ownsStorefronts) ? l.ownsStorefronts : [])));
    fronts = new Layout({
      geo: ctx.geo, details, businesses: any ? [...data.businesses, ...entranceShops(data.buildings ?? [], data.businesses)] : data.businesses ?? [], areas: data.areas ?? [],
      props: [...(data.props ?? []), ...(data.transit?.stops ?? []).map((s) => ({ id: s.id, kind: s.shelter ? 'shelter' : 'stop', at: s.at, radius: 2 }))],
      site: (x, z, r) => siteAround(ctx, x, z, r), landmark: (b) => !!ctx.services.landmarks?.get?.(b.id), owns: (id, b) => { if (insets.owns(id)) return 'outright'; const hero = b && ctx.services.heroes?.get(b.id), o = hero && hero.spec.ownsStorefronts; if (hero && claimsOutright(hero, ctx.assets?.get?.(hero.id), id)) return 'outright'; return owned.has(id) || o === true || (!!o && o.includes(id)) || (!!b && ctx.services.landmarks?.get?.(b.id)?.ownsStorefronts === true); },
      hero: (b) => !!ctx.services.heroes?.get(b.id),
      later: true,
      standing: (x, z, r) => standingAround(ctx, x, z, r),
      groundFloor: ctx.services.buildings?.groundFloor ? (b, at, all, reach) => ctx.services.buildings!.groundFloor!(b.id, at, all, reach) : undefined,
      signWall: ctx.services.buildings?.signWall ? (b, at, all, lo, hi) => (ctx.services.heroes?.get(b.id) ? undefined : ctx.services.buildings!.signWall!(b.id, at, all, lo, hi)) : undefined,
      groundY: ground, entrances: (b) => ctx.services.buildings?.entrances?.(b) ?? b.entrances ?? [], seed: ctx.config.seed,
    }).run();

    const filled = fronts.length ? modelShells(ctx) : undefined;
    if (filled) leaveTerraces(fronts, { geo: ctx.geo, ground, filled, modelled: (b) => !!ctx.services.landmarks?.get?.(b.id) || !!ctx.services.heroes?.get(b.id)?.ownsCollision, entrances: (b) => ctx.services.buildings?.entrances?.(b) ?? b.entrances ?? [], obstacles: (x, z, r) => siteAround(ctx, x, z, r).obstacles ?? [] });
    yieldPosts(library(), fronts);
    keepOffLots(ctx, fronts, ground);
    const all: Storefront[] = [], byId = new Map<string, [Frontage, Storefront]>(), byB = new Map<string, Storefront[]>(), hash = new SpatialHash<Storefront>(64);
    for (const f of fronts) {
      if (f.side || byId.has(f.id)) continue;
      const s = publish(f); all.push(s); byId.set(f.id, [f, s]);
      if (s.buildingId) { const l = byB.get(s.buildingId); if (l) l.push(s); else byB.set(s.buildingId, [s]); }
    }
    const found = new Fixtures(fronts.length ? library() : [], fronts, data.props ?? [], ground);
    followFrontDoors(found, ctx.services.buildings);
    followModelDoors(found, byId.values(), hash);
    for (const [f, pins] of found.pins) if (!f.ctl?.sized && !f.ctl?.squat && pins.some((p) => p.fx.wall && !p.fx.kit)) delete f.height;
    const covered = new Map<string, Frontage[]>();
    for (const f of fronts) if (f.building && byId.get(f.id)?.[0].building?.id === f.building.id) {
      const l = covered.get(f.id);
      if (l) l.push(f); else covered.set(f.id, [f]);
    }
    publishWholeFronts(ctx, found);
    publishDoors(fronts, byId, ground, found);
    for (const [id, l] of covered) {
      const [f, s] = byId.get(id)!;
      if (l.length === 1 && f.mode === 'directory' && !f.ctl?.form && !found.namers(f).length) s.listed = true;
    }
    for (const [id, l] of covered) settled(byId.get(id)![1], 'cover', () => { const c = l.flatMap((f) => coverOf(f, found)); return c.length ? c : undefined; });
    for (const [id, l] of covered) if (l.some((f) => f.mode === 'wall' && 'seat' in f)) byId.get(id)![1].unseated = () => l.flatMap((f) => coverOf(f, found, false));
    const hour = () => ctx.services.env?.time ?? 12;
    ctx.services.signage = {
      all, get: (id) => byId.get(id)?.[1],
      forBuilding: (id) => byB.get(id) ?? [],
      near: (x, z, r) => hash.query(x, z, r).filter((s) => Math.hypot(s.door[0] - x, s.door[1] - z) <= r),
      isOpen: (id, h = hour()) => { const f = byId.get(id)?.[0]; return !!f && isOpen(f.hours, h); },
      setHidden,
      hiddenParts: (id) => (hidden.has(id) ? [...live].flatMap((l) => { const o = l.owners.get(id); return o === undefined ? [] : l.meshes.flatMap((m) => { const idx = m !== l.halo && m.visible ? savedOf(m.geometry, o) : null; return idx ? [{ mesh: m, idx }] : []; }); }) : []),
      meetDoor: (id, name, ways) => {
        const f = meetDoor(byB.has(id) ? fronts.filter((q) => q.building?.id === id && byId.get(q.id)?.[0] === q) : [], name, ways, found);
        if (f) { byId.get(f.id)![1].door = frontPoint(f, f.door, 1); ctx.chunks.invalidate('signage'); }
      },
      plan: () => {
        const out: { id: string; x: number; z: number }[] = [], cost = (fx: Fixture) => levelsOf(fx.entry, classOf(fx)).base.triangles ?? 200;
        const list = new Fixtures(found.all.filter((fx) => fx.scope.hifi).map((fx) => fx.entry), fronts, data.props ?? [], ground);
        for (const fx of list.all) fx.tinted = true;
        const cells = new Map<string, Frontage[]>();
        for (const f of [...fronts, ...list.loose]) if (list.uses(f, 0).size) { const k = chunkKey(...frontPoint(f, f.width / 2, 0)); cells.set(k, [...(cells.get(k) ?? []), f]); }
        const id = (f: Frontage) => f.building?.id ?? '~';
        for (const l of cells.values()) {
          const cb = new ChunkBuild({ lod: 0, density: 20, ground, detail: 4, obstacles: (f) => obstaclesFor(ctx, f), fixtures: { list, cost } });
          for (const f of l.sort((a, b) => (id(a) < id(b) ? -1 : 1))) cb.add(f, 0);
          for (const s of cb.spots) out.push({ id: s.fx.id, x: Math.round(s.x), z: Math.round(s.z) });
        }
        return out;
      },
      survey: (id) => {
        const out: FrontSurvey[] = [];
        for (const f of fronts) if ((!id || f.id === id) && (f.mode === 'full' || f.mode === 'office')) new ChunkBuild({ lod: 1, density: 30, ground, detail: 2, obstacles: () => [], survey: (g, s) => out.push({ id: g.id, buildingId: g.building?.id, side: !!g.side, left: [g.ox, g.oz], center: frontPoint(g, g.width / 2, 0), width: g.width, y: g.y, yaw: g.yaw, ...s }) }).add(f, 0);
        return out;
      },
    };
    if (!fronts.length) return;
    if (offline.on) {
      const q = QUALITY[ctx.config.quality] ?? QUALITY.high, fixtures = found.all.length ? new FixtureModels(ctx.assets, () => true, 50, { x: 0, z: 0 }, { reach: 1, tris: 900_000, low: false }) : undefined;
      const cells = new Map<string, Frontage[]>();
      for (const f of [...fronts, ...found.loose]) { const k = chunkKey(...frontPoint(f, f.width / 2, 0)); cells.set(k, [...(cells.get(k) ?? []), f]); }
      offline.plans.signage = [...cells.values()].map((list) => ({ at: frontPoint(list[0], 0, 0), async build() {
        if (fixtures) await fixtures.load(new Set(list.flatMap((f) => [...found.uses(f, 0)])), 0);
        const cb = new ChunkBuild({ lod: 0, density: q.density * 0.35, ground, detail: q.tables, obstacles: (f) => obstaclesFor(ctx, f), fixtures: fixtures && { list: found, cost: fixtures.cost.bind(fixtures) } });
        [...list].sort((a, b) => ((a.building?.id ?? '~') < (b.building?.id ?? '~') ? -1 : 1)).forEach((f, i) => cb.add(f, i));
        return { soups: [cb.b.solid, cb.win], pieces: fixtures?.piecesOf(cb.spots) ?? [] };
      } }));
      return;
    }
    ctx.events.on('game:ready', () => { budget = 3; });
    await fonts;

    const q = { ...(QUALITY[ctx.config.quality] ?? QUALITY.high) };
    q.page = Math.min(q.page, (ctx.renderer as unknown as { backend?: { gl?: WebGL2RenderingContext } }).backend?.gl?.getParameter(3379) ?? 4096);
    const aniso = Math.min(8, ctx.renderer.getMaxAnisotropy?.() ?? 4);
    const once = !!(ctx.renderer.backend as { isWebGPUBackend?: boolean } | undefined)?.isWebGPUBackend;
    const m = (mats = new SignMaterials(fronts.length, ctx.services.env?.uniforms, ctx.config.quality === 'low' || ctx.config.quality === 'medium'));
    m.split = splitSigns(ctx.renderer, aniso);
    lights = HoursFade.follow(ctx, fronts, m);

    const fixtures = found.all.length ? (models = new FixtureModels(ctx.assets, (s) => !hidden.has(fronts[s.owner]?.building?.id ?? ''), q.radii[0] * 0.3, { get x() { return ctx.chunks.focus.x; }, get z() { return ctx.chunks.focus.z; } }, cuts.length ? { ...streamOpts(ctx), cuts } : streamOpts(ctx))) : undefined;
    fixtures?.glazeWith(m.window);
    if (fixtures) { ctx.scene.add(fixtures.group); fixtures.streaming = false; ctx.events.on('game:ready', () => fixtures.stream()); }
    const kit = fixtures && { list: found, cost: (fx: Fixture, lod: number) => (keptNear(fx.id, lod) ? 0 : fixtures.cost(fx, lod)) };

    reglaze(fixtures, m.window, () => new ChunkBuild({ lod: 0, density: q.density, ground: () => 0, detail: 0, obstacles: () => [] }), cuts);
    const rooms = addRooms(ctx, fixtures, found, m.state, (s) => !hidden.has(fronts[s.owner]?.building?.id ?? ''), fronts);
    const byChunk = new Map<string, Frontage[]>();
    for (const f of [...fronts, ...found.loose]) { const k = chunkKey(...frontPoint(f, f.width / 2, 0)); const l = byChunk.get(k); if (l) l.push(f); else byChunk.set(k, [f]); }

    ctx.events.on('interior:enter', (e) => { if (e?.building?.id) setHidden(e.building.id, true); });
    ctx.events.on('interior:exit', (e) => { if (e?.building?.id) setHidden(e.building.id, false); });
    lendShopGlass(fronts, live, m.window, (f) => isOpen(f.hours, hour()), m.night);
    cap = capSigns(ctx, fixtures, () => sharp);

    const build = async (c: Chunk, list: Frontage[]) => {
      let dead = false;
      c.onDispose(() => { dead = true; });
      const pause = () => breathe(ctx);
      if (fixtures) { await fixtures.load(new Set(list.flatMap((f) => [...found.uses(f, c.lod)]).filter((fx) => !keptNear(fx.id, c.lod))), c.lod); if (dead) return; }
      await pause();
      const surface = ctx.services.world?.surfaceAt ? (x: number, z: number) => /grass|lawn|dirt|soil|mud|mulch/.test(ctx.services.world.surfaceAt(x, z, ctx.geo.height(x, z) + 0.3) ?? '') : undefined;
      const paved = c.lod === 0 && hardGrounds.wants(`s:${c.key}`) ? [] : undefined;
      const cb = new ChunkBuild({ paved, lod: c.lod, density: c.lod ? q.density * 0.35 : q.density, ground, detail: q.tables, obstacles: (f) => obstaclesFor(ctx, f), walkways: ctx.services.world?.walkways, lawn: surface, fixtures: kit });
      const l: Live = { meshes: [], owners: new Map(), cols: [], lamps: [] };
      const sorted = [...list].sort((a, b) => ((a.building?.id ?? '~') < (b.building?.id ?? '~') ? -1 : 1));
      let owner = -1, prev: string | undefined | null = null;
      for (const f of sorted) {
        if (f.building?.id !== prev || !f.building) { prev = f.building?.id; owner++; if (prev) l.owners.set(prev, owner); }
        cb.add(f, owner);
        await pause(); if (dead) return;
      }
      if (paved && hardGrounds.claim(`s:${c.key}`)) hardGrounds.add(quadsOutline(paved));
      cb.atlas.pack(q.page);
      await pause();
      const canvases: HTMLCanvasElement[] = [];
      const abandon = () => { for (const cv of canvases.splice(0)) cv.width = cv.height = 0; };
      for (const cv of cb.atlas.render()) { if (cv) canvases.push(cv); await pause(); if (dead) return abandon(); }
      if (dead) return abandon();

      const add = (s: Soup, mat: THREE.Material, name: string, shadow = false) => {
        let g = s.build(); if (g && cuts.length) g = cutSoup(g, cuts); if (!g) return undefined;
        const mesh = new THREE.Mesh(g, mat); mesh.name = `signage-${name}`;
        mesh.castShadow = shadow && c.lod === 0; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
        c.group.add(mesh); l.meshes.push(mesh); return mesh;
      };
      add(cb.b.solid, m.solid, 'solid', true);
      await pause(); if (dead) return abandon();
      add(cb.win, m.window, 'windows');
      const owned: THREE.MeshStandardNodeMaterial[] = [];
      const pages = cb.finishSigns().map((s, i) => {
        const t = canvasTex(canvases[i], once); t.anisotropy = aniso;
        const mat = m.atlas(t, cb.atlas.masked(i)); owned.push(mat); const mesh = add(s, mat, 'signs'); packPage(ctx.renderer, t, mesh, cb.atlas, i); return mesh;
      });
      canvases.length = 0;
      const drop = () => { for (const mat of owned) { if (mat.map) disposePage(mat.map); mat.dispose(); } };
      await pause(); if (dead) return drop();
      if ((l.halo = add(cb.halo, m.glow, 'glow'))) { l.halo.renderOrder = 2; l.halo.receiveShadow = false; l.halo.visible = m.night.value > 0.01; }
      spendSoups(cb);
      if (cap) c.onDispose(cap.add(cb.atlas, pages));

      if (c.lod === 0) {
        addSolidFronts(ctx, cb, fronts, fixtures, found, ground);
        for (const k of cuts.length ? cb.colliders.flatMap((q) => trimCollider(q, cuts)) : cb.colliders) l.cols.push({ c: ctx.physics.addBox(k.c, k.s, k.yaw, frontTag(k)), b: fronts[k.owner]?.building?.id });
        for (const k of thinLamps(cuts.length ? cb.lamps.filter((q) => !insets.cuts(q.at.x, q.at.y, q.at.z)) : cb.lamps)) {
          l.lamps.push({ l: k, b: fronts[k.owner]?.building?.id, off: addLamp(k) });
        }
      }
      rooms?.(cb.spots, l.meshes);
      if (fixtures) c.onDispose(fixtures.add(cuts.length ? cb.spots.filter((s) => !buried(s, cuts)) : cb.spots));
      if (c.lod === 0 && sharp) { l.near = sharp.add(c.group, cb.atlas, pages); c.onDispose(l.near.drop); }
      for (const id of hidden) applyHidden(l, id, true);
      live.add(l);
      if (fixtures && c.lod === 0) c.onDispose(knocksOf(ctx, fixtures).add(cb.spots, l.cols, l.meshes));
      c.onDispose(() => {
        live.delete(l);
        for (const k of l.cols) ctx.physics.remove(k.c);
        for (const k of l.lamps) k.off?.();
        drop();
      });
    };

    sharp = NearSigns.make(ctx, m, aniso);
    ctx.chunks.addLayer({ name: 'signage', scenery: true, radii: q.radii, build(c) { const list = byChunk.get(c.key); if (list) return build(c, list); } });
  },
  lateUpdate(dt, ctx) {
    if (!mats) return;
    sharp?.update(dt);
    cap?.update(dt);
    const env = ctx.services.env, n = THREE.MathUtils.smoothstep(env?.night ?? 0, 0.05, 0.6);
    if (models) { if (n !== mats.night.value) models.setNight(n); models.follow(); models.update(); }
    mats.night.value = n; mats.clock.value = ctx.time;
    models?.rooms?.update();
    for (const l of live) if (l.halo) l.halo.visible = n > 0.01;
    lights?.update(dt, env);
  },
});
