import { startWalkIn } from './hillclimb/walkin-cross.ts';
import { announce, startSeating } from './hillclimb/walkin-dh-seat.ts';
import { slimInside } from './hillclimb/mem-inside.ts';
import { noteFront, offerFronts } from './gameplay/front-doors.ts';
import { holdWhile, inTransit } from '../../core/seamless/lock.ts';
import { openHalls } from './fix/gyms-ways.ts';
import * as THREE from 'three/webgpu';
import { laySteps } from './ewperf/raised-steps.ts';
import { restPlan, restSteps } from './hillclimb/walkin-rest-run.ts';
import { clearEntries } from './climb/sidegrade-clear.ts';
import { arrivalY, arriveLow, sinkInfo } from './climb/sidegrade.ts';
import { pinnedExit } from './climb/sidegrade-well.ts';
import { strideThrough } from './gameplay/way-through.ts';
import { playerWaits } from '../../core/signin.ts';
import type { Building, Business, Entrance, Home, Interior, Opening, XZ } from '../../core/data.ts';
import { SpatialHash, yawForward, yawFromDir } from '../../core/geo.ts';
import { hostIndoors } from '../../core/indoor-resume.ts';
import { encloseFloors } from './hillclimb/scinside.ts';
import { alongside, arrive, gather, trip, waits } from '../../core/indoor-progress.ts';
import { placing } from '../../core/spawn-guard.ts';
import { measured } from '../../core/portals.ts';
import { doorway } from './portals.ts';
import { loadInterior, makeRng } from '../../core/load.ts';
import { GROUP, refreshQueries, type V3 } from '../../core/physics.ts';
import { upTenants } from './climb/uptenants.ts';
import { defineModule, type Ctx } from '../../core/types.ts';
import type { ReservedUnit, UnitRequest, WalkInBuilding, WalkInState } from '../homes/api.ts';
import { COMPACT, PROFILES, styleOf } from '../homes/profiles.ts';
import type { MenuItem } from '../hud/api.ts';
import { shutGapWindows } from './fix/walls-gap.ts';
import type { BuildingScope, MaterialsService } from '../materials/api.ts';
import { stepAside } from './indoor-cars.ts';
import { LockedDoors } from './int-interiors/locked-doors.ts';
import { lowerCeilings, underCeilings } from './fix/ceilings-lower.ts';
import { offPavilionStair, pavilionView, placeLifts, sharePavilions, sharedOf } from './fix/onward-pavilions.ts';
import { clearWells } from './fix/onward-pavilions-draw.ts';
import type { FloorInfo, FurnitureItem, InsideState, InteriorFloor, InteriorLayout, InteriorRoom, InteriorsService, LayoutEditor, RoomDoor, RoomInfo, Spot } from './api.ts';
import { Trim, type Arch } from './arch.ts';
import { heldExit } from './climb/uptenants-hold.ts';
import { Atlas } from './atlas.ts';
import { noteSeats, seatOnce } from './climb/twice.ts';
import { buildSurfaced, surfacesAhead } from './hillclimb/ldmods-surfaces.ts';
import { readFacadeGlass, relayBehindGlass } from './fix/windowfix-facade.ts';
import { build, type Built, type HomeDoor } from './build.ts';
import { CATALOG, itemKind } from './catalog.ts';
import { frontDoors, frontExit } from './climb/frontdoor.ts';
import { opensUnnamed, shareEntrance, shutUnnamed } from './climb/noentry.ts';
import { leadPastGarage } from './fix/windowfix-lobby.ts';
import { CUSTOM, furnish, furnishing, givenItems, inward, settle, stairFlights, stairRect, type FurnishOpts, type Item, type Npc, type Stair } from './furnish.ts';
import { closeLifts, outOfShaft } from './fix/cores-liftfront.ts';
import { mountOnWalls } from './fix/broken-mounts.ts';
import { splitting } from './gen/apartments.ts';
import { doorReach } from './gameplay/door-reach.ts';
import { learnShopDoors } from './fix/doorsigns-prompts.ts';
import { dressBrands } from './gen/brands.ts';
import { closeBlindSides, shelveClosedWalls } from './fix/windowfix-blind.ts';
import { clearOwnShops, ownShops } from './climb/ownshops.ts';
import { dressBars } from './gen/barkit-seen.ts';
import { clearPlan } from './climb/clear-b.ts';
import { allowNecks } from './climb/necks.ts';
import { inPoly, inRect, nearestEdge, rCenter, rd, rectOf, rw, type Frame2, type Rect } from './geom.ts';
import { Hero } from './hero.ts';
import { faceOpen } from './int-interiors/hop-arrival.ts';
import { Peek } from './glass/peek-stream.ts';
import { settleEntries } from './fix/entries-exits.ts';
import { keepsFitting } from './storefronts/kung-fu-tea-2.ts';
import { seatedExit } from './gen/exitseat.ts';
import { nameDoors, reseatShops, shopExit } from './climb/shopseat.ts';
import { shopOf } from './shop-names.ts';
import { fitExits } from './gen/exitseat-fit.ts';
import { allowLandings } from './fix/cores-landing.ts';
import { lineUpExits } from './gen/inline.ts';
import { readShopDoors } from './fix/windowfix-shopdoor.ts';
import { containMended } from './fix/access-trim.ts';
import { containSeated } from './hillclimb/walkin-rest-garages-seat.ts';
import { headFlights } from './fix/cores-flights.ts';
import { watchClimbs } from './fix/cores-climb-live.ts';
import { genStairs, homeStairs, readyStairs, settleStairs, sinkForStairs, stairOpens } from './climb/genstair-source.ts';
import { clearStairs, sinkStairs } from './climb/genstair-build.ts';
import { isJointStair } from './climb/genstair-plan.ts';
import { coreway } from './climb/coreway.ts';
import { underRoof } from './storefronts/fuel-store.ts';
import { covers, exitFor, gap, heroTarget, inherit, readHero, type HeroExit, type HeroHop, type Place } from './hero-spec.ts';
import { isCirculation, tenantKind } from './kinds.ts';
import { settleStack } from './gen/fit-stack.ts';
import { awaitSeat, keepSeat, restLayout, seatOrRest as seatFloors, seatWindows, staleSeat } from './ewperf/cause-seat.ts';
import { clearSeated, readyClearing } from './ewperf/cause-seat-clear.ts';
import { exteriorOf } from './gen/overhang-shells.ts';
import { offerDoor, guideToRows, rowAt } from './gameplay/door-groups.ts';
import { aimedDoor, rowLanding } from './gameplay/door-pairs.ts';
import { fromDoor } from '../player/gameplay/doorstep.ts';
import { partShops } from './climb/lobbymix.ts';
import { gatherShops } from './fix/shops-gather.ts';
import { tuckBackRooms } from './fix/shops-tuck.ts';
import { footprintOf, generate } from './layout.ts';
import { laySpines } from './climb/spinehall.ts';
import { allowAccess, layingHalls } from './fix/access-rooms.ts';
import { returnLabel } from './gameplay/floor-travel.ts';
import { Library } from './library.ts';
import { keepReturns } from './ewperf/reentry.ts';
import { allowShared } from './fix/access-shared.ts';
import { allowWays } from './fix/access-ways.ts';
import { clearOverhangs } from './gen/overhang.ts';
import { contain } from './gen/contain.ts';
import { houseRooms } from './fix/shell-rooms.ts';
import { fitShell } from './gen/shellfit.ts';
import { allowPassages, closeOff } from './climb/closedoff.ts';
import { siteOf, styleOfRoom, type Local, type Style } from './match.ts';
import { Mesher } from './mesher.ts';
import { shopName, shopNameOut } from './shop-names.ts';
import { dropUnfit, offerShopDoors, openShopDoors, seatShops, withShopDoors, withoutShopDoors } from './climb/shopdoors.ts';
import { model } from './models.ts';
import { lowerExits } from './fix/exits-lower.ts';
import { Guard } from './intrusion.ts';
import { startGround } from './hillclimb/walkin-dh-ground.ts';
import { passBy, type PassBy } from './hillclimb/walkin-pass.ts';
import { openAir } from './climb/openair.ts';
import { HALF, Plan, clearHeight, entryFloor, exitGap, floorLabel, frameFor, groundFloor, isBackstage, type Door, type Exit, type PLink, type PRoom, otherEntries } from './plan.ts';
import { addDoor, beginVisit, doorName as shopDoorName, hostPrompts, learnDoors, titleVisit, visitName } from './fix/prompts-names.ts';
import { clearanceOf, withOpenness } from './gen/clearance.ts';
import { WalledDoors } from './gameplay/walled-doors.ts';
import { allowFlats } from './fix/access-flats.ts';
import { openWaysIn } from './fix/entries-through.ts';
import { clearStaged } from './climb/clearway.ts';
import { clearWalks, flightsOffWalks, mendWalks } from './climb/walkstair-draw.ts';
import { keepLids } from './climb/walkstair-lid.ts';
import { isWalking } from './climb/walkstair-spec.ts';
import { stairOut } from './climb/walkstair-out.ts';
import { noInterior } from './gen/closed.ts';
import { leaveBowlOut } from './fix/doorsigns-bowl.ts';
import { showBowl } from './fix/bowl-view.ts';
import { hallEntries } from './climb/hallentry.ts';
import { followRebuild } from './gen/rebuilt.ts';
import { deferWindows, settleWindows } from './gen/rebuilt-windows.ts';
import { pickExit } from './climb/exitpick.ts';
import { doorName } from './gameplay/door-names.ts';
import { replan } from './gen/replan.ts';
import { splitPlan } from './fix/split-rooms.ts';
import { partTenants } from './fix/partywalls-pass.ts';
import { trimArms } from './fix/rooms-arms.ts';
import { exitTitle, leaveName } from './climb/prep-leavename.ts';
import { handOver, rideEnds } from './int-interiors/way-down.ts';
import { mendStrips } from './fix/exits-strips.ts';
import { seatShop } from './gen/shop-seat.ts';
import { mendFronts } from './fix/entries-rooms.ts';
import { layFoyers } from './fix/foyers-halls.ts';
import { sortKitchens } from './fix/exits-kitchens.ts';
import { isShut, mayBeShut, onGarageDoors, openDoors, shutNote, watchGarageDoors } from './fix/access-garagedoors.ts';
import { v2Choose, v2Layout, v2People, v2Plan, v2Site } from './v2/run.ts';
import { swingDoors } from './v2/rule-openings-swing.ts';
import { glowModels } from './v2/glow.ts';
import { lending } from './v2/kits-held.ts';
import { bind, leadWith, looksFor } from './looks/bind.ts';
import { exactModel, pickFor } from './looks/furnish.ts';
import { shape } from './looks/layout.ts';
import { holdSurfaces } from './looks/shell.ts';
import { mayBeClosed, watchVehicleDoors } from './fix/access-vehicledoors.ts';
import { glazeShopfronts } from './fix/windowfix-shopfront.ts';
import { offerInRecesses } from '../buildings/storefronts/wall-cut-door.ts';
import { arrival, comeOff, linkPrompts } from './gen/stairs.ts';
import { stairwayLater } from './climb/stairway.ts';
import { notePrompt } from './fix/leave-ids.ts';
import { backSpots, eachSpot } from './fix/onward-each.ts';
import { backSpot } from './fix/onward-back.ts';
import { coresOf, doorShut } from './climb/staircore-spec.ts';
import { prepareWayfinding, wayOpts } from './gen/wayfinding.ts';
import { carve, coveringBuildings, doorstep, groundSamples, nearestFloor, normalise, seatTenants, usable, type Carved } from './prepare.ts';
import { FloorsAhead } from './seamless/floor-ahead.ts';
import { interiorsHost, type Resuming } from './resume.ts';
import { Stock } from './seamless/stock.ts';
import { seatSuites } from './climb/suites.ts';
import { Surfaces } from './surfaces.ts';
import { shopRooms, type ShopRooms } from './glass/rooms.ts';
import { surveyOf } from './survey.ts';
import { pullApart } from './fix/clutter-apart.ts';
import { authoredSurvey, noteBack } from './hero-survey.ts';
import { stairCrossings } from './climb/walkstair-cross.ts';
import { Roster, tenantsFirst } from './roster.ts';
import { seatLevels } from './hillclimb/walkin-dh-seat2.ts';
import { separateLobby } from './storefronts/green-512.ts';
import { Siting, arrivedOn } from './siting.ts';
import { stackArrivals } from './climb/stack-wells.ts';
import { doorY, passageFrom } from './threshold.ts';
import { seatDoors } from './hillclimb/walkin-dh-cuts.ts';
import { DrawnDoors, guideToDrawn } from './gameplay/drawn-doors.ts';
import { dress } from './variety/index.ts';
import { followDoors, learnDoorstep } from './gameplay/doorsteps.ts';
import { usesVenue } from './venue.ts';
import { liftStops, servedOnly } from './fix/cores-lifts.ts';
import { wireFilled } from './sc-fill/host.ts';
import { unfitted } from './sc-fill/spec.ts';
import { resettle } from './sc-fill/doors.ts';
import { fillFloor, fillLanding, fillOpens, rideFill, usualRides } from './sc-fill/travel.ts';
import { followWayBack, noteWayBack, wayBack } from './gameplay/way-back.ts';
import { inside as insideOf, pointOn, walkInTarget } from './walkin.ts';
import { holdStreet } from '../../core/seamless/leave-anchor.ts';
import { wayOut } from './seamless/leave-way.ts';
import { keepMaterials } from './ewperf/inslice-materials.ts';
import { hidesShell, holdsFloor, keepFloor, staysPut, takeFloor, tickFloor } from './ewperf/inslice.ts';
import { holdInteriors, type IndoorMemory } from './memcap/index.ts';
import { Approach, walkerOf } from './seamless/doors-approach.ts';
import { Beside, Foreload, furnitureOrder } from './seamless/doors-load.ts';
import { both, finishesAhead } from './seamless/doors-surfaces.ts';
import { opaque, restHidden } from '../../core/seamless/doors-rest.ts';

interface Ready { b: Building; L: InteriorLayout; generated: boolean; ents: Entrance[]; units: Carved[]; grade: Map<number, number> }
interface Passage { b: Building; host: Building; door: Entrance }
interface Way { to: string; label: string; spot: XZ; door: Entrance; exit?: Exit }
interface Threshold { b: Building; e: Entrance; at: V3 }
interface HomeFront extends HomeDoor { id: string; spot: XZ }
interface Laid { items: Item[]; npcs: Npc[] }
const modelsIn = (items: Item[]) => items.map((q) => q.model);
interface Staged { plan: Plan; y: number; ways: Way[]; homes: HomeFront[]; stairs: Stair[]; keep: XZ[]; opts: FurnishOpts; laid: Laid }
interface Ahead { id: string; p: Promise<Staged>; of?: { R: Ready; f: InteriorFloor };   now: boolean; drop?: boolean; laid?: (plan: Plan) => void; pace?: { rest(): Promise<void>; turn(): Promise<void>; all<T>(s: Generator<void, T>): Promise<T> } }
interface Live {
  kit: string[];
  R: Ready; plan: Plan; y: number; built: Built; atlas: Atlas; info: FloorInfo; rooms: Map<string, RoomInfo>;
  ways: Way[]; stairs: Stair[]; homes: HomeFront[]; keep: XZ[]; opts: FurnishOpts; defaults: Item[]; off: (() => void)[]; room: number;
}

const UNIT_LIFT = 0.01;
const pause = () => new Promise<void>((r) => setTimeout(r, 20));
const lay = (plan: Plan, homes: HomeDoor[], laid: Laid, keep: XZ[]) => {
  shelveClosedWalls(plan, laid, keep);
  const clear = (it: Item) => !homes.some((h) => dist([it.x, it.z], h.at) < 1 + Math.max(it.w, it.d) / 2) && plan.rooms[it.room]?.kind !== 'reserved';
  settle(plan, underCeilings(plan, laid.items.filter(clear)), keep, true);
  stepAside(plan, laid.npcs);
  return laid;
};
const dist = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

class Interiors implements InteriorsService {
  inside: InsideState | null = null;
  floor: FloorInfo | null = null;
  readonly furnitureKinds = Object.keys(CATALOG);
  private ctx: Ctx;
  private live: Live | null = null;
  private cache = new Map<string, Promise<Ready>>();
  private result = new Map<string, Ready>();
  private authored: Set<string>;
  private tenants = new Map<string, Business[]>();
  private biz = new Map<string, Business>();
  private homesIn = new Map<string, Home[]>();
  private requests = new Map<string, UnitRequest>();
  private editors = new Map<string, LayoutEditor[]>();
  private walkIns = new Map<string, WalkInBuilding>();
  private walked: WalkInBuilding | null = null;
  private heroes = new Roster<Hero>();
  private site: Siting<Hero>;
  private hero: Hero | null = null;
  peek: Peek | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private surf: Surfaces; private lib: Library; private low: boolean;
  private doors = new SpatialHash<Threshold>(64);
  private passages: Passage[] | null = null;
  private walled = new WalledDoors(() => this.ctx, (b) => this.entrances(b), (b, e) => !this.passage(b, e) && this.site.offers({ b, e }), (b) => this.homesIn.has(b.id) || this.heroes.has(b.id));
  private shown = new Map<Threshold, () => void>();
  private scanned: XZ = [Infinity, Infinity];
  private locked: LockedDoors | null = null;
  private drawn!: DrawnDoors;
  private rowHost = (id: string, e: Entrance) => { const h = this.site.pick(id, {}, e); return h ? { spec: h.spec, interior: this.ctx.assets?.get?.(h.spec.id)?.extra?.interior } : null; };
  private from: Entrance | null = null;
  private came: { floor: InteriorFloor; at: XZ; land: XZ; door: Entrance } | null = null;
  private fading = false; private moving = false; private cull = 0;
  private resuming: Resuming | null = null;

  constructor(ctx: Ctx) {
    this.ctx = ctx; this.site = new Siting<Hero>(ctx, this.heroes, {
      enter: (id, o) => { this.entered = null; return this.enter(id, o); }, back: (h, to) => this.serial(async () => { this.entered = null; await this.enterHero(h, {}, to); }), into: (h, to) => this.serial(() => this.enterHero(h, {}, to)),
      here: () => this.hero, go: (fn, sound) => this.go(fn, sound), free: () => this.free(), doors: (b) => this.entrances(b), vacant: (id) => !this.homesIn.has(id) && !this.walkIns.has(id),
      floors: { exitFor: (P, d) => this.exitFor(P, d), lays: (id) => this.layable(id), passage: (b, d) => this.passage(b, d), refresh: () => { this.scanned = [Infinity, Infinity]; } } }); this.low = ctx.config.quality === 'low';
    hostPrompts({ tenants: this.tenants, homes: this.homesIn, doors: (b) => this.entrances(b), site: this.site, exitFor: (P, d) => this.exitFor(P, d) });
    this.surf = new Surfaces(ctx.services.materials, ctx.assets);
    keepMaterials(ctx, () => this.S.materials);
    this.lib = new Library(ctx.assets, ctx.config.quality);
    slimInside(ctx);
    this.beyond = new FloorsAhead<Ready, Staged>({
      stage: (R, f, at, job) => this.stage(R, f, at, job), spare: this.lib.spare, settled: () => this.lib.settled,
      leads: ({ R, plan }, k, i) => {
        if (k.kind === 'elevator' && this.S.hud && !liftStops(R.L, plan, k, R.units.length > 0 || this.homesIn.has(R.b.id)).has(i)) return false;
        const f = R.L.floors[i], hosts = this.heroes.of(R.b.id);
        if (!fillOpens(R.L, f.level)) return false;
        return !hosts.length || this.site.far?.visit?.floor === f || R.units.some((u) => u.level === f.level) || !rideEnds(hosts, R.L, plan.floor.level, f, { kind: k.kind, at: plan.frame.toWorld(k.at[0], k.at[1]) });
      },
      surfaces: (R, { plan }) => void surfacesAhead(this.ctx, this.surf, R.L, plan, this.tenant),
      models: (R, { plan }, at) => {
        const c = plan.frame.toLocal(at[0], at[1]), near = plan.items.filter((q) => q.model).sort((m, n) => dist([m.x, m.z], c) - dist([n.x, n.z], c));
        return [...this.kitFor(R.b, plan).map((a) => this.lib.kitKey(a)), ...glowModels(plan), ...near.map((q) => q.model!)];
      },
    });
    this.authored = new Set(ctx.data.manifest.interiors ?? []);
    const push = <T>(m: Map<string, T[]>, k: string, v: T) => { const l = m.get(k); if (l) l.push(v); else m.set(k, [v]); };
    for (const t of ctx.data.businesses ?? []) {
      this.biz.set(t.id, t); if (t.name) this.biz.set(t.name, t);
      const id = t.buildingId || (t.at ? ctx.geo.buildingAt(t.at[0], t.at[1])?.id : undefined);
      if (id) push(this.tenants, id, t);
    }
    for (const h of ctx.data.homes ?? []) {
      const id = ctx.geo.buildings.has(h.buildingId) ? h.buildingId : h.spawn?.at ? ctx.geo.buildingAt(h.spawn.at[0], h.spawn.at[1])?.id : undefined;
      if (id) push(this.homesIn, id, h);
    }
    this.lib.keepOnGpu(ctx.renderer);
    keepReturns(ctx, this);
  }
  private get S() { return this.ctx.services; }
  private planFor(id: string) { return [this.ctx.geo.buildings.get(id)?.interiorId, ...(this.homesIn.get(id) ?? []).map((h) => h.interiorId), id].find((k) => k && this.authored.has(k)); }
  private tenant = (id: string) => this.biz.get(id);
  private ground(x: number, z: number) { return this.S.world?.groundY(x, z) ?? this.ctx.geo.height(x, z); }

  get stairCrossings() { return stairCrossings; }
  get authoredSurvey() { return this.inside ? authoredSurvey(this.hero, this.live?.info.survey, this.ctx.assets, (id) => this.tenant(id)?.name) : null; }
  get heroGrade() { return this.hero?.grade ?? null; }
  get heroInteriors() { return [...this.heroes.values()].map((h) => h.describe()); }
  private heroOf(id: string) { const h = this.heroes.get(id); return h && !h.broken ? h : null; }

  canEnter(id: string) {
    return this.walkIns.has(id) || this.heroes.has(id) || this.layable(id);
  }
  private layable(id: string) {
    const b = this.ctx.geo.buildings.get(id);
    if (!b?.polygon?.[0]?.length) return false;
    if (noInterior(b) && !this.homesIn.has(id) && !this.planFor(id)) return false;
    if (openAir(b, this.tenants.get(id)) && !this.homesIn.has(id)) return false;
    if (b.name || b.interiorId || this.homesIn.has(id) || this.planFor(id)) return true;
    if (this.tenants.get(id)?.some((t) => (tenantKind(t) ?? 'office') !== 'office')) return true;
    for (const r of this.requests.values()) if (r.buildingId === id) return true;
    if (opensUnnamed(b, this.tenants.get(id))) return true;
    return false;
  }

  private stock: Stock | null = null;
  private memory: IndoorMemory | null = null;
  start() {
    this.memory = holdInteriors(this.ctx, this);
    this.passBy = passBy(this.ctx);
    this.stock = Stock.start(this.ctx, this.surf);
    startSeating(this.ctx);
    holdStreet(this.ctx, { inside: () => !!this.live || !!this.hero, busy: () => this.transit > 0, moving: () => this.moving, way: () => wayOut({ hero: this.hero, entered: this.entered, live: this.live, came: this.came, from: this.from }, this.S.player.position) });
    seatLevels(this.ctx.config);
    for (const e of tenantsFirst(this.ctx.assets?.find?.('interiors') ?? [])) {
      const t = heroTarget(e), b = this.site.find(t);
      if (!b?.polygon?.[0]?.length || this.homesIn.has(b.id) || this.walkIns.has(b.id) || this.heroes.full(b.id, e)) { console.warn(`[interiors] cannot use ${e.id} in ${t.buildingId}`); continue; }
      const ground = (x: number, z: number) => { const g = this.ctx.geo.height(x, z), w = this.ground(x, z); return w > g + 1.5 ? g : Math.max(g, w); };
      let spec;
      try { const was = this.heroes.unclaimed(b.id, this.entrances(b)); spec = readHero(e, b, was, ground, this.site.prepare(e, b, was)); } catch (err) { console.warn(`[interiors] ${e.id}`, err); continue; }
      if (!spec) { console.warn(`[interiors] ${e.id} has no usable extra.interior`); continue; }
      const src = [t.interiorId, this.planFor(b.id)].find((k) => k && this.authored.has(k));
      const S = spec; let known: Promise<void> | undefined;
      const h: Hero = new Hero(this.ctx, e, S, () => (known ??= src ? loadInterior(src, this.ctx.config.params.get('data') ?? 'data').then((raw) => inherit(S, raw as InteriorLayout), () => {}) : Promise.resolve()), {
        free: () => this.free(), go: (fn, sound) => this.go(fn, sound),
        move: (p) => this.serial(() => (this.hero === h ? this.stepTo(h, p) : Promise.resolve())),
        leave: (x) => this.serial(() => (this.hero === h ? this.leaveHero(x) : Promise.resolve())),
        onward: (k) => { if (doorShut(k)) return Promise.resolve(); const rest = () => this.enterVia(b.id, { level: k.to.level, at: k.to.at, yaw: k.to.yaw }, undefined, undefined, k); return this.site.inward(k, rest) ?? rest(); },
        report: (st) => this.setWalkIn(st),
      });
      this.heroes.set(b.id, h);
    }
    this.site.attach(this.doors);
    announce([...this.heroes.values()].map((h) => h.spec));
    this.peek = Peek.start(this.ctx, [...this.heroes.values()].map((h) => h.spec), () => !!this.inside || !!this.hero || this.fading);
    onGarageDoors(() => { this.scanned = [Infinity, Infinity]; });
    for (const b of this.ctx.data.buildings ?? []) {
      if (this.walkIns.has(b.id) || !this.canEnter(b.id)) continue;
      for (const e of this.entrances(b)) {
        if (shutUnnamed(b, e)) continue;
        const [x, z] = e.at;
        this.doors.insert({ b, e, at: doorReach(this.ctx, b, e, { x, y: this.ctx.geo.height(x, z), z }) }, { minX: x, minZ: z, maxX: x, maxZ: z });
      }
    }
    guideToDrawn(this, this.drawn = new DrawnDoors(this.ctx, { tenants: (id) => this.tenants.get(id), doors: (b) => this.entrances(b), free: (b, e) => !this.homesIn.has(b.id) && !this.passage(b, e) && this.site.offers({ b, e }), authored: (b, e) => this.site.pick(b.id, {}, e)?.spec }));
    guideToRows(this.ctx, this, this.rowHost);
    this.shopRooms = shopRooms(this.ctx, this);
    this.ctx.events.on('player:teleport', (p) => {
      this.scan(p.x, p.z);
      const l = this.live;
      if (this.walked && !this.moving && this.strayedFrom(this.walked, p)) this.setWalkIn(null);
      if (!l || this.moving || !this.inside || this.S.homes?.current) return;
      const [x, z] = l.plan.frame.toLocal(p.x, p.z);
      if (!inRect(l.plan.bounds, x, z, 4) || Math.abs(p.y - l.y) > Math.max(3 + (l.info.sunk ?? 0), ...l.plan.rooms.map((r) => r.h))) void this.serial(() => this.teardown());
    });
    offerShopDoors({ ctx: this.ctx, tenants: this.tenants, heroes: this.heroes, doors: this.doors, entrances: (b) => this.entrances(b), free: (id) => !this.homesIn.has(id) && !this.walkIns.has(id) && this.layable(id), exitFor: (P, e) => this.exitFor(P, e), refresh: () => { this.scanned = [Infinity, Infinity]; } });
  }

  private entrances(b: Building): Entrance[] {
    let list: Entrance[] = [];
    try { list = (this.S.buildings?.entrances(b) ?? b.entrances ?? []).filter((e) => e?.at && Number.isFinite(e.at[0] + e.at[1])); } catch { list = b.entrances ?? []; }
    list = frontDoors(b.id, list);
    if (!list.length) list = (b.entrances ?? []).filter((e) => e?.at);
    if (!this.homesIn.has(b.id)) list = nameDoors(b, list, this.tenants.get(b.id), this.tenant);
    if (!list.length) {
      const p = footprintOf(b), ring = p[0];
      let li = 0, ll = 0;
      ring.forEach((a, i) => { const l = dist(a, ring[(i + 1) % ring.length]); if (l > ll) { ll = l; li = i; } });
      const a = ring[li], c = ring[(li + 1) % ring.length], n = nearestEdge(p, (a[0] + c[0]) / 2, (a[1] + c[1]) / 2);
      return [{ at: [n.x, n.z], yaw: yawFromDir(-n.nx, -n.nz), main: true }];
    }
    list = withShopDoors(b.id, list);
    return this.S.world?.cuts ? seatDoors(this.S.world.cuts, b.id, list) : list;
  }

  private passageList() {
    if (this.passages) return this.passages;
    const list: Passage[] = (this.passages = []), usableHere = (b: Building) => !this.walkIns.has(b.id) && this.canEnter(b.id) && !!this.planFor(b.id);
    for (const b of this.ctx.data.buildings ?? []) {
      if (!b.entrances?.some((e) => e?.name) || !usableHere(b)) continue;
      for (const door of this.entrances(b)) {
        const host = door.name ? passageFrom(b, door, this.ctx.geo.buildingsNear(door.at[0], door.at[1], 6)) : null;
        if (host && usableHere(host)) list.push({ b, host, door });
      }
    }
    return list;
  }
  private passage(b: Building, e: Entrance | undefined | null) { return e?.name ? this.passageList().find((q) => q.b.id === b.id && dist(q.door.at, e.at) < 0.01) : undefined; }

  private streetDoor(b: Building, e: Entrance): Entrance {
    const q = this.passage(b, e);
    if (!q) return this.drawn.at(b, e);
    const free = (o: Building) => this.entrances(o).filter((n) => !this.passage(o, n)).sort((m, n) => +!!n.main - +!!m.main)[0];
    return free(q.host) ?? free(b) ?? e;
  }

  private async hostFloor({ b, L, grade }: Ready, door: Entrance) {
    const q = this.passageList().find((n) => n.door === door && n.host.id === b.id), O = q && (await this.ready(q.b.id).catch(() => null));
    if (!O) return undefined;
    const want = this.baseY(O.b) + (O.grade.get(groundFloor(O.L).level) ?? 0);
    const gap = (f: InteriorFloor) => Math.abs(this.baseY(b) + (grade.get(f.level) ?? 0) - want) + (f.rooms.some((r) => r.kind !== 'void' && (inPoly(r.polygon, ...door.at) || nearestEdge(r.polygon, ...door.at).d < 6)) ? 0 : 100);
    return L.floors.reduce((m, f) => (gap(f) < gap(m) ? f : m));
  }
  private async waysFrom(R: Ready, plan: Plan): Promise<Way[]> {
    const { b, L } = R;
    const out: Way[] = [], here = plan.floor === groundFloor(L);
    for (const q of this.passageList()) {
      if (q.b.id === b.id && here) {
        const exit = plan.exits.slice().sort((m, n) => dist(m.out.at, q.door.at) - dist(n.out.at, q.door.at))[0];
        if (exit && dist(exit.out.at, q.door.at) < 12) out.push({ to: q.host.id, label: q.host.name!, spot: exit.spot, door: q.door, exit });
      } else if (q.host.id === b.id) {
        if ((await this.hostFloor(R, q.door)) !== plan.floor) continue;
        const spot = plan.landingNear(plan.frame.toLocal(...q.door.at));
        if (spot) out.push({ to: q.b.id, label: q.b.name!, spot, door: q.door });
      }
    }
    return out;
  }

  private scan(x: number, z: number) {
    offerFronts(this.ctx, this, x, z);
    this.scanned = [x, z];
    const near = new Set([...this.doors.query(x, z, 60)].filter((t) => !this.walkIns.has(t.b.id) && !this.passage(t.b, t.e) && this.site.offers(t) && !this.walled.closed(t.b, t.e) && !isShut(t.b.id, t.e)));
    dropUnfit(near);
    for (const [t, off] of this.shown) if (!near.has(t)) { off(); this.shown.delete(t); }
    this.drawn.place(near);
    for (const t of near) if (!this.shown.has(t)) {
      const usual = this.site.name(t) || t.b.name || this.tenants.get(t.b.id)?.[0]?.name || t.b.address || 'building';
      const full = (this.site.laidOut(t) && this.shopAt(t.b, t.e, usual)) || usual, name = doorName(full);
      t.at.y = doorY(t.e) ?? this.ground(t.at.x, t.at.z);
      this.shown.set(t, addDoor({ add: (item) => offerDoor(this.ctx, t, item, this.rowHost(t.b.id, t.e)) }, t, full, { label: `Enter ${name}`, at: t.at, radius: 3, reach: { face: yawForward(t.e.yaw), half: (t.e.door === 'overhead' ? 2 : (t.e.width ?? 1.4) / 2) }, enabled: () => !this.inside && this.free(), run: () => this.go(() => this.enterVia(t.b.id, {}, t.e)) }, doorName));
    }
    followDoors(this.ctx, this.shown, (x, z) => this.ground(x, z));
    offerInRecesses(this.ctx, this.shown, (b) => this.entrances(b));
  }
  private shopAt(b: Building, e: Entrance | undefined, usual: string) { return this.homesIn.has(b.id) || !e ? undefined : shopDoorName({ b, e }, shopName(b, e, this.tenants.get(b.id), usual) || usual); }
  private shopOut({ b, L, ents }: Ready, P: Plan, x: Exit) {
    const ts = this.tenants.get(b.id);
    if (!ts || this.homesIn.has(b.id)) return undefined;
    const held = P.rooms[x.door.a]?.src.tenant, occupant = held ? this.tenant(held) : undefined;
    const doors = ents.filter((e) => shopName(b, e, ts, L.name) && this.exitFor(P, e) === x);
    return shopNameOut(b, occupant ? [x.out, ...doors] : doors, ts, L.name, occupant);
  }
  private free() { return !this.fading && !inTransit(this.ctx) && this.S.player?.mode === 'foot' && !this.S.homes?.current; }

  private go(fn: () => Promise<unknown>, sound?: string) {
    if (this.fading) return;
    fn = strideThrough(this.ctx, this, fn, sound);
    const move = fn; fn = async () => { await move(); await this.S.env?.settleLighting?.(); };
    this.fading = true;
    holdWhile(this.ctx, 'interior', () => this.fading);
    const hud = this.S.hud;
    if (sound) this.S.audio?.play(sound);
    const { inside, live, hero, heroes, tenants, shown, came } = this, through = doorway(this.ctx, { inside, live, hero, heroes, tenants, shown, came }, sound);
    void (async () => {
      try { if (through) await through(async () => { await measured(this.ctx, fn); }); else { await hud?.fade(1, 0.15); await measured(this.ctx, fn); } }
      catch (e) { console.warn('[interiors]', e); hud?.toast("Couldn't go in there."); }
      finally { this.fading = false; if (!through) void hud?.fade(0, 0.25); }
    })();
  }
  private serial<T>(fn: () => Promise<T>): Promise<T> {
    const done = () => { this.transit--; }, p = playerWaits(this.queue.then(fn).finally(done));
    this.transit++;
    this.queue = p.catch(() => {});
    return p;
  }

  async layout(id: string): Promise<Interior> {
    if (this.walkIns.has(id)) return this.walkIns.get(id)!.interior;
    const h = this.heroOf(id);
    if (h && !h.spec.partial) { await h.known(); return h.spec.layout; }
    const R = await this.ready(id);
    return this.walkIns.get(id)?.interior ?? R.L;
  }

  private ready(id: string) {
    let p = this.cache.get(id);
    const had = p && this.result.get(id);
    if (had && this.live?.R !== had && staleSeat(this.ctx, had.L)) { this.forget(id); p = undefined; }
    if (p) { this.cache.delete(id); this.cache.set(id, p); return p; }
    const b = this.ctx.geo.buildings.get(id);
    if (!b) return Promise.reject(new Error(`No building ${id}`));
    const mine = (p = this.prepare(b).then((r) => { if (this.cache.get(id) === mine) this.result.set(id, r); return r; }));
    p.catch(() => { if (this.cache.get(id) === mine) this.cache.delete(id); });
    this.cache.set(id, p);
    for (const k of this.cache.keys()) { if (this.cache.size <= 16) break; if (k !== id && k !== this.inside?.building.id) this.forget(k); }
    return p;
  }
  private forget(id: string) {
    if (id === '*') { this.cache.clear(); this.result.clear(); return; }
    this.cache.delete(id); this.result.delete(id);
  }

  private lift(b: Building, L: InteriorLayout) {
    const f = L.floors?.find((q) => q?.level === 0) ?? L.floors?.[0];
    const pts = groundSamples(Array.isArray(f?.rooms) ? f.rooms.map((r) => r?.polygon) : [footprintOf(b)]);
    let top = -Infinity;
    const base = Number.isFinite(b.baseY) ? b.baseY : 0;
    for (const [x, z] of pts) {
      const g = this.ctx.geo.height(x, z), w = this.ground(x, z);
      top = Math.max(top, w > g + 1.5 ? g : Math.max(g, w));
    }
    return Number.isFinite(top) ? Math.max(0.05, top - base + 0.15) : 0.05;
  }

  private settle(L: InteriorLayout, b: Building, generated: boolean, looks: InteriorLayout['looks'] | null, grade: Map<number, number>) {
    if (exteriorOf(this.ctx, b.id)) return;
    const homes = this.homesIn.has(b.id) || [...this.requests.values()].some((r) => r.buildingId === b.id);
    try { settleStack(L, b, { generated, homes, grade, tenants: this.tenants.get(b.id), looks, whole: unfitted(this.heroes, b.id) }); } catch (err) { console.warn(`[interiors] could not fit storeys of ${b.id}`, err); }
  }

  private async prepare(b: Building): Promise<Ready> {
    const homes = (this.homesIn.get(b.id) ?? []).map((h) => (h.spawn?.at ? h : { ...h, spawn: { at: footprintOf(b)[0][0], yaw: 0 } }));
    const coming = looksFor(b, (p) => this.ctx.asset(p));
    let ents = this.entrances(b).slice().sort((p, q) => +!!q.main - +!!p.main);
    ents = withoutShopDoors(ents);
    const src = this.planFor(b.id);
    let looks = await coming;
    ents = leadWith(looks, b, ents);
    const own = ownShops(b, this.heroes, this.tenants.get(b.id) ?? [], ents, homes.length > 0 || [...this.requests.values()].some((r) => r.buildingId === b.id));
    if (own) { ents = own.ents; looks = own.looks(looks); }
    let L: InteriorLayout | null = null, generated = false;
    const grade = new Map<number, number>();
    if (src) {
      try {
        const raw = (await loadInterior(src, this.ctx.config.params.get('data') ?? 'data')) as InteriorLayout;
        for (const f of Array.isArray(raw?.floors) ? raw.floors : []) if (f && Number.isFinite(f.y)) grade.set(f.level, f.y);
        L = normalise(raw, this.lift(b, raw));
      } catch (e) { console.warn(`[interiors] could not load ${src}`, e); }
      if (L && !generated && !homes.length) noteSeats(L, this.tenants.get(b.id) ?? []);
      if (L) seatTenants(L, this.tenants.get(b.id) ?? []);
      if (L && !generated && !homes.length) seatOnce(L, this.tenants.get(b.id) ?? [], ents);
      if (L && looks) L.looks = looks;
      if (L) { L.id ??= src; L.buildingId = b.id; L.name ||= b.name ?? 'Building'; L.provenance ??= { status: 'inferred', sources: [src] }; }
      if (L) this.settle(L, b, false, looks, grade);
      if (L && !homes.length) try { L = replan(L, b, ents); } catch (err) { console.warn(`[interiors] could not replan ${src}`, err); }
      if (L && !homes.length) seatShop(L, b.id, ents, (id) => { const q = this.ctx.services.signage?.get?.(id); return q && q.center[1] + q.width / 2; });
      if (L && !homes.length && L.floors.length) lowerExits(L, groundFloor(L));
    }
    const make = () => {
      generated = true; grade.clear();
      const g = (own ? own.generate() : generate({ building: b, tenants: this.tenants.get(b.id) ?? [], homes, entrances: ents })) as InteriorLayout;
      const made = normalise(g, this.lift(b, g))!;
      this.settle(made, b, true, looks, grade);
      return made;
    };
    L ??= make();
    if (generated && !homes.length && ![...this.requests.values()].some((r) => r.buildingId === b.id)) L = seatShops(L, b, ents);
    if (looks) {
      const was = L;
      if (!homes.length) try { L = normalise(shape(structuredClone(was), b, ents, looks), -Infinity) ?? was; } catch (err) { console.warn(`[interiors] could not shape ${b.id}`, err); L = was; }
      try { bind(L, L.looks ?? looks, ents, (id) => this.tenant(id)?.name); } catch (err) { console.warn(`[interiors] could not apply looks in ${b.id}`, err); }
    }
    if (!generated && !homes.length) leaveBowlOut(L, b);
    if (!generated) ents = separateLobby(L, b, ents, (id) => !!this.heroOf(id));
    if (!homes.length) sortKitchens(L, this.tenant);
    if (!homes.length) L = v2Layout(L, b, this.tenants.get(b.id) ?? [], ents, generated, this.tenant, (q) => normalise(q, -Infinity));
    for (const ed of [...(this.editors.get('*') ?? []), ...(this.editors.get(b.id) ?? [])]) {
      const before: InteriorLayout = structuredClone(L);
      try { L = normalise((ed(L, b) ?? L) as InteriorLayout, -Infinity) ?? before; }
      catch (e) { console.warn('[interiors] layout editor failed in', b.id, e); L = before; }
    }
    containMended(containSeated(contain, this, this.ctx), L, b, ents, generated, homes.length > 0 || unfitted(this.heroes, b.id) || [...this.requests.values()].some((r) => r.buildingId === b.id), this.ctx);
    if (generated && !homes.length) shareEntrance(L, b, ents);

    watchVehicleDoors(b, L, ents, homes.length > 0 || this.heroes.has(b.id) || [...this.requests.values()].some((r) => r.buildingId === b.id));
    allowNecks(L, generated || homes.length > 0 || this.homesIn.has(b.id));
    const low = groundFloor(L);
    if (!homes.length && !this.heroes.has(b.id)) L = stairwayLater(L, b, ents, generated, this.tenants.get(b.id), this.ctx.geo);
    await readFacadeGlass(this.ctx, b, L, this.baseY(b), homes.length > 0 || unfitted(this.heroes, b.id) || [...this.requests.values()].some((r) => r.buildingId === b.id));
    allowShared(L, generated || homes.length > 0 || [...this.requests.values()].some((r) => r.buildingId === b.id));
    if (!generated && (grade.get(low.level) ?? 0) < -1) {
      const box = rectOf(low.rooms.flatMap((q) => q.polygon[0])), under = coveringBuildings(low, b, this.ctx.geo.buildingsNear(...rCenter(box), Math.max(rw(box), rd(box)) / 2));
      if (under.length) low.under = under;
    }
    L = clearOwnShops(L, b, this.heroes, this.tenants.get(b.id) ?? [], ents, generated, homes.length > 0 || [...this.requests.values()].some((r) => r.buildingId === b.id));

    const kept = keepsFitting(b.id, this.heroes), held = this.heroes.has(b.id) && !kept;
    if (!generated && !homes.length && !held && !this.editors.has(b.id) && ![...this.requests.values()].some((r) => r.buildingId === b.id)) openWaysIn(b, L, ents, (P, e) => this.exitFor(P, e));
    await clearOverhangs(this.ctx, b, L, ents, { generated, grade, homes: homes.length > 0 || [...this.requests.values()].some((r) => r.buildingId === b.id) });
    if (!generated && !homes.length) mendStrips(L, b, ents);
    if (!generated && !homes.length && !held && !this.editors.has(b.id) && ![...this.requests.values()].some((r) => r.buildingId === b.id)) mendFronts(b, L, ents, (P, e) => this.exitFor(P, e));
    allowFlats(L, generated || homes.length > 0 || [...this.requests.values()].some((r) => r.buildingId === b.id));
    const units: Carved[] = [], all = this.ctx.data.homes ?? [];
    if (!generated && !homes.length) L = reseatShops(L, b, ents, this.tenants.get(b.id));
    if (!generated && !homes.length) L = frontExit(L, b, ents);
    if (!generated && !homes.length && !this.heroes.has(b.id) && !this.editors.has(b.id) && ![...this.requests.values()].some((r) => r.buildingId === b.id)) leadPastGarage(b, L, ents);
    for (const r of this.requests.values()) {
      if (r.buildingId !== b.id) continue;
      const i = all.findIndex((h) => h.id === r.homeId), home = all[i];
      const sizes = [...PROFILES[styleOf(home ?? ({ id: r.homeId } as Home), b, Math.max(0, i))].sizes, ...COMPACT];
      const cur = L, gen = generated;
      const ok = (c: Carved) => usable(cur, c, b, ents, gen) && units.every((u) => u.level !== c.level || usable(cur, u, b, ents, gen));
      const c = carve(cur, r, footprintOf(b), home?.name ?? 'Home', units, sizes, ok);
      if (c) units.push(c);
    }
    underRoof(b, L);
    allowAccess(L, generated || units.length > 0 || homes.length > 0);
    if (!generated && !units.length && !homes.length && (kept || !this.heroes.get(b.id))) settleEntries(b, L, ents, groundFloor(L), otherEntries(L, ents, b.entrances), (x, z) => this.ctx.geo.height(x, z));
    houseRooms(this.ctx, b, L, ents, generated, grade, homes.length > 0 || units.length > 0 || unfitted(this.heroes, b.id) || this.editors.has(b.id) || [...this.requests.values()].some((r) => r.buildingId === b.id));
    seatFloors(this.ctx, this, { b, L, generated, ents }, homes.length > 0 || units.length > 0 || held || [...this.requests.values()].some((r) => r.buildingId === b.id));
    const seating = L;
    await fitShell(this.ctx, b, L, ents, generated, homes.length > 0 || unfitted(this.heroes, b.id) || [...this.requests.values()].some((r) => r.buildingId === b.id));
    fitExits(b, L, ents, generated, units.length > 0 || homes.length > 0, () => this.passageList());
    if (!homes.length && !units.length && !unfitted(this.heroes, b.id) && ![...this.requests.values()].some((r) => r.buildingId === b.id)) await followRebuild(this.ctx, b, L, this.baseY(b));
    if (!generated && !homes.length && !units.length && !this.heroes.has(b.id) && !this.editors.has(b.id)) layFoyers(b, L, ents, (P, e) => this.exitFor(P, e), () => this.passageList(), (x, z, y) => !this.ctx.geo.buildingsNear(x, z, 0).some((o) => o !== b && o.kind !== 'canopy' && o.baseY + o.height > this.baseY(b) + y + 1 && inPoly(o.polygon, x, z)));
    laySpines(L, b, ents, generated || units.length > 0 || homes.length > 0 || !!this.homesIn?.has(b.id) || !!this.heroes?.has(b.id) || !!this.editors?.has(b.id) || [...(this.requests?.values() ?? [])].some((r) => r.buildingId === b.id));
    allowLandings(L, generated || units.length > 0 || homes.length > 0);
    hallEntries(L, b, ents, generated || units.length > 0 || homes.length > 0 || !!this.homesIn?.has(b.id) || !!this.heroes?.has(b.id) || !!this.editors?.has(b.id) || [...(this.requests?.values() ?? [])].some((r) => r.buildingId === b.id), { pick: (q, e) => this.exitFor?.(q, e), known: this.result, passages: () => this.passageList?.() ?? [], near: (x, z, r) => this.ctx.geo.buildingsNear(x, z, r) });
    if (!homes.length && !units.length && !this.heroes.has(b.id)) coreway(L, b, ents, generated, this.tenants.get(b.id), this.ctx.geo);
    if (!generated && !homes.length && !units.length && !this.heroes.has(b.id) && ![...this.requests.values()].some((r) => r.buildingId === b.id)) L = seatSuites(L, b, this.tenants.get(b.id));
    if (!homes.length && !generated && !units.length && !this.heroes.has(b.id) && ![...this.requests.values()].some((q) => q.buildingId === b.id)) L = upTenants(L, b, ents, this.tenants.get(b.id), { ctx: this.ctx, all: this.entrances(b), pick: (q, e) => this.exitFor?.(q, e) });
    allowPassages(L, b, this.tenants.get(b.id), generated || units.length > 0 || homes.length > 0 || !!this.homesIn?.has(b.id), { heroes: this.heroes, site: this.site, near: (x, z, r) => this.ctx.geo.buildingsNear(x, z, r), from: this.ctx.services });
    openHalls(L, b, ents, generated || units.length > 0 || homes.length > 0);
    allowLandings(L, generated || units.length > 0 || homes.length > 0);
    allowWays(L, generated || units.length > 0 || homes.length > 0 || this.heroes.has(b.id) || this.editors.has(b.id) || [...this.requests.values()].some((r) => r.buildingId === b.id));
    openShopDoors(b, L, ents, generated, units.length > 0 || homes.length > 0);
    watchGarageDoors(b, L, ents, units.length > 0 || homes.length > 0 || !!this.heroOf(b.id));
    keepSeat(seating, L);
    restLayout(this.ctx, this, { b, L, generated, ents });
    readShopDoors(this.ctx, b, L, ents, this.baseY(b), units.length > 0 || homes.length > 0 || held || [...this.requests.values()].some((r) => r.buildingId === b.id));
    lineUpExits(this.ctx, L, b, ents, generated, units.length > 0 || homes.length > 0 || this.homesIn.has(b.id) || (held && !this.heroes.of(b.id).every((h) => h.spec.partial)) || this.editors.has(b.id) || [...this.requests.values()].some((r) => r.buildingId === b.id), { pick: (q, e) => this.exitFor(q, e), street: (e) => this.streetDoor(b, e), serves: (e) => !this.heroes.has(b.id) || !this.site.pick(b.id, {}, e) });
    return sharePavilions({ b, L, generated, ents, units, grade }, { ctx: this.ctx, doors: (o) => this.entrances(o), lift: (o, q) => this.lift(o, q), normalise, adopt: (q, o, d) => { const ts = this.tenants.get(o.id) ?? []; seatTenants(q, ts); return v2Layout(q, o, ts, d, false, this.tenant, (n) => normalise(n, -Infinity)); },
      free: (id) => !this.heroes.has(id) && !this.walkIns.has(id) && !this.homesIn.has(id) && !this.editors.get(id)?.length && ![...this.requests.values()].some((r) => r.buildingId === id) });
  }

  reserveUnit(req: UnitRequest) {
    if (!req?.homeId || !req.buildingId || this.walkIns.has(req.buildingId)) return;
    const old = this.requests.get(req.homeId);
    if (old) this.forget(old.buildingId);
    this.requests.set(req.homeId, req);
    this.forget(req.buildingId);
  }

  reservedUnit(homeId: string): ReservedUnit | null {
    const req = this.requests.get(homeId);
    if (!req) return null;
    const R = this.live?.R.b.id === req.buildingId ? this.live.R : this.result.get(req.buildingId);
    const c = R?.units.find((u) => u.homeId === homeId);
    if (!R || !c) return null;
    const i = R.L.floors.findIndex((f) => f.level === c.level);
    return { level: c.level, y: this.baseY(R.b) + R.L.floors[i].y + UNIT_LIFT, height: clearHeight(R.L, i, R.generated) - UNIT_LIFT, corners: c.corners.map((p): XZ => [p[0], p[1]]) as Carved['corners'], door: c.frame.toWorld(c.door[0], c.door[1]) };
  }
  private baseY(b: Building) { return Number.isFinite(b.baseY) ? b.baseY : 0; }

  customize(id: string, edit: LayoutEditor): () => void {
    if (this.walkIns.has(id)) return () => {};
    const l = this.editors.get(id) ?? [];
    l.push(edit); this.editors.set(id, l); this.forget(id);
    return () => { const i = l.indexOf(edit); if (i >= 0) l.splice(i, 1); this.forget(id); };
  }
  replaceUnit(id: string, level: number, key: string, rooms: InteriorRoom[], openings: Opening[] = []) {
    return this.customize(id, (L) => {
      const f = (L as InteriorLayout).floors.find((q) => q.level === level);
      if (!f) return;
      f.rooms = [...f.rooms.filter((r) => r.unit !== key && r.id !== key), ...structuredClone(rooms)];
      f.openings.push(...structuredClone(openings));
    });
  }
  async findUnit(buildingId: string, id: string) {
    const L = (await this.layout(buildingId)) as InteriorLayout;
    for (const f of L.floors ?? []) {
      const hit = f.rooms.find((r) => r.unit === id || r.home === id || r.id === id);
      if (hit) return { level: f.level, unit: hit.unit ?? hit.id, rooms: f.rooms.filter((r) => r === hit || (!!hit.unit && r.unit === hit.unit)) };
    }
    return null;
  }

  registerWalkIn(w: WalkInBuilding) {
    const id = w?.buildingId;
    if (!id || !w.interior || !this.ctx.geo.buildings.has(id)) { console.warn('[interiors] cannot register walk-in building', id); return; }
    this.walkIns.set(id, w);
    this.site.drop(id); this.heroes.empty(id);
    this.forget(id); this.editors.delete(id);
    for (const [k, r] of this.requests) if (r.buildingId === id) this.requests.delete(k);
    for (const [t, off] of this.shown) if (t.b.id === id) { off(); this.shown.delete(t); }
    if (this.walked?.buildingId === id) { this.walked = w; this.inside!.interior = w.interior; }
    else if (this.live?.R.b.id === id) void this.teardown();
  }

  setWalkIn(s: WalkInState | null) {
    const ev = this.ctx.events;
    if (!s) {
      if (this.walked) void this.teardown();
      return;
    }
    const w = this.walkIns.get(s.buildingId) ?? (this.hero?.spec.b.id === s.buildingId ? this.hero.walkIn : undefined);
    if (!w) return;
    const room = s.roomId == null ? null : w.interior.floors?.find((f) => f?.level === s.level)?.rooms?.find((r) => r?.id === s.roomId) ?? null;
    const moved = this.walked !== w || !this.floor || this.floor.level !== s.level || this.floor.floorY !== s.floorY || this.floor.height !== s.height;
    if (this.walked !== w && this.inside) void this.teardown();
    if (this.floor && this.floor.level !== s.level) this.floor.group.removeFromParent();
    if (moved) {
      const group = this.floor?.level === s.level ? this.floor.group : new THREE.Group();
      group.name = 'custom'; group.userData.shell = true; group.userData.open = !!w.open; group.userData.walked = this.walkIns.get(w.buildingId) === w; this.ctx.scene.add(group);
      this.floor = { level: s.level, floorY: s.floorY, height: s.height, rooms: [], group };
    }
    if (this.walked !== w) {
      const st: InsideState = { building: this.ctx.geo.buildings.get(s.buildingId)!, interior: w.interior, level: s.level, room };
      this.walked = w; this.inside = st;
      this.S.env?.setIndoors(true);
      ev.emit('interior:enter', st);
      return;
    }
    const st = this.inside!, changed = st.room !== room || st.level !== s.level;
    st.level = s.level; st.room = room;
    if (moved) this.S.env?.setIndoors(true);
    if (changed) ev.emit('interior:room', st);
  }

  private strayedFrom(w: WalkInBuilding, p: V3) {
    const pts: XZ[] = [w.inside.at, ...(this.inside?.building.polygon?.[0] ?? [])];
    for (const f of w.interior.floors ?? []) for (const q of [f?.outline, ...(f?.rooms ?? []).map((r) => r?.polygon)]) if (q?.[0]) for (const v of q[0]) pts.push(v);
    return !inRect(rectOf(pts), p.x, p.z, 10);
  }

  private async walkTo(w: WalkInBuilding, o: { level?: number; at?: XZ; yaw?: number }, here?: XZ) {
    await waits('load', w.prepare?.(), this.ctx, 'walkIn');
    if (here && this.walked?.buildingId !== w.buildingId) return;
    w = this.walkIns.get(w.buildingId)!;
    if (this.walked !== w) await this.teardown();
    const { spot, state } = walkInTarget(w, this.baseY(this.ctx.geo.buildings.get(w.buildingId)!), o, here, here ? this.floor?.level : undefined);
    await this.put(spot.at, spot.yaw, spot.y);
    this.setWalkIn(state);
  }

   
  private async enterHero(h: Hero, o: { level?: number; at?: XZ; yaw?: number } = {}, via?: Place) {
    trip(this.ctx, 'hero', { load: h.describe().object, parts: !h.spec.parts || this.hero === h, upgrade: true });
    try { await waits('load', h.load()); if (h.spec.parts && this.hero !== h) await waits('parts', h.ready(h.target({ ...o, via }))); } catch { return false; }
    const id = h.spec.b.id;
    if (this.hero !== h) {
      if (this.inside) await this.teardown(this.inside.building.id === id);
      if (this.ahead) this.ahead.drop = true;
      this.ahead = null; void this.lib.use([]);
      this.site.far!.visit = null;
      this.S.buildings?.setHidden(id, true);
      this.hero = h; h.show();
    }
    try { await this.stepTo(h, h.target({ ...o, via })); }
    catch (e) { if (this.inside) await this.teardown(); else { this.dropHero(); this.S.buildings?.setHidden(id, false); this.S.env?.setIndoors(false); } throw e; }
    return true;
  }
  private async stepTo(h: Hero, p: Place) {
    h.stand();
    const wait = h.ready(p);
    if (wait) await waits('parts', wait, this.ctx, 'hop');
    if (this.hero !== h) return;
    p = faceOpen(h, p);
    await this.put(p.at, p.yaw, p.y);
    if (this.hero !== h) return;
    const now = this.S.player.position;
    if (Math.hypot(now.x - p.at[0], now.z - p.at[1]) > 10 && this.strayedFrom(h.walkIn, now)) {
      if (this.inside) await this.teardown(); else { this.dropHero(); this.S.buildings?.setHidden(h.spec.b.id, false); this.S.env?.setIndoors(false); }
      return;
    }
    h.arrived(p);
    const drawing = h.precompile();
    if (drawing) await drawing;
  }
  private dropHero(keep = false) {
    const h = this.hero;
    if (!h) return;
    this.hero = null;
    if (keep) h.hide(); else h.release();
  }
  private entered: { exit: HeroExit; door: Entrance } | null = null;
  private async leaveHero(x?: HeroExit) {
    const h = this.hero!, st = this.inside!, b = st.building, p = this.S.player.position;
    const cost = (q: HeroExit) => gap(q.at.at, [p.x, p.z]) + Math.abs(q.at.y - p.y) * 4;
    const e = x ?? h.spec.exits.slice().sort((m, n) => cost(m) - cost(n))[0];
    const out = this.streetDoor(b, h.spec.behind?.host?.exits[0]?.door ?? (e && this.entered?.exit === e ? this.entered.door : e?.door) ?? this.entrances(b).slice().sort((m, n) => +!!n.main - +!!m.main)[0]);
    const row = rowAt(this.ctx, b, out, this.rowHost(b.id, out));
    this.entered = null;
    this.unload(); this.inside = null; this.walked = null; this.left = b.id;
    this.S.buildings?.setHidden(b.id, false);
    this.S.env?.setIndoors(false);
    const mid = this.site.out(out, (u, v, y) => this.footing(u, v, y));
    const step = rowLanding(mid, out, row, mid.y ?? this.ground(mid.at[0], mid.at[1]), (u, v, w) => {
      const g = this.footing(u, w, v), body = (this.S.player as unknown as { body?: { free?(x: number, y: number, z: number, mask: number): boolean } }).body;
      return g !== undefined && body?.free?.(u, g, w, GROUP.ground | GROUP.static | GROUP.prop) !== false ? g : undefined;
    });
    if (step !== mid) fromDoor(this.ctx, aimedDoor(out, row), step);
    await this.put(step.at, out.yaw, step.y, true);
    this.ctx.events.emit('interior:exit', { building: b });
  }
  private returns(l: Live, landed?: HeroHop) {
    const h = this.heroes.host(l.R.b.id, landed);
    if (!h?.spec.partial) return;
    const far = this.site.far!, q = this.S.player.position;
    if (!landed && far.visit?.spec === h.spec) {
      const on = () => this.live === l && this.free();
      const titled = visitName(l, '');
      const out = far.way(l, doorName((titled !== (l.R.L.name || 'building') && titled) || this.shopAt(l.R.b, far.visit.route.door, l.R.L.name)) || leaveName(l.R.b, l.R.L.name, this.tenants.get(l.R.b.id)), on, () => this.go(() => this.serial(() => this.leave(undefined, true))));
      if (out) l.off.push(this.ctx.interactions.add(out));
      const ways = far.onward(l.R.L, l.plan, [q.x, q.z]);
      for (const w of ways) l.off.push(this.ctx.interactions.add({ label: w.label, at: this.W(l, w.at), radius: 2.3, priority: 1, enabled: on, run: () => this.go(() => this.serial(() => this.enterHero(h, {}, w.to)), 'door_metal') }));
      if (ways.length) return;
    }
    const hops = h.spec.hops.filter((k) => k.leave && !doorShut(k) && nearestFloor(l.R.L, k.to.level) === l.plan.floor);
    const any = h.spec.hops.find((q) => q.leave && !doorShut(q)), here: XZ | undefined = this.live === l && landed ? [q.x, q.z] : undefined;
    const each = hops.length ? backSpots(l.plan, l.R.L, hops, landed, h.spec, this.tenant, here) : null;
    for (const k of hops.length ? hops : any ? [any] : []) {
      const s = each ? undefined : backSpot(l.plan, k, l.plan.exits[0]?.spot ?? l.plan.links[0]?.spot, false);
      const at = each ? each.get(k) : s && l.plan.frame.toWorld(s[0], s[1]);
      if (!at) continue;
      const back = Hero.back(k), label = returnLabel(h.spec, this.ctx.assets?.get(h.spec.id), k, back, l.plan.floor.level);
      noteBack(l.info.survey, h, { at, radius: 2.3, label, to: back });
      l.off.push(this.ctx.interactions.add(notePrompt({ label, at: { x: at[0], y: l.y, z: at[1] }, radius: 2.3, priority: 1, enabled: () => this.live === l && this.free() && !isWalking(k), run: () => this.go(() => this.serial(() => this.enterHero(h, {}, back)), 'door_metal') }, k)));
    }
  }

  enter(id: string, o: { level?: number; at?: XZ; yaw?: number } = {}) { return this.enterVia(id, o); }

  private enterVia(id: string, o: { level?: number; at?: XZ; yaw?: number }, via?: Entrance, through?: Entrance, hop?: HeroHop) {
    via = noteFront(this.ctx, this, via);
    return this.serial(async () => {
      if (this.walkIns.has(id)) return this.walkTo(this.walkIns.get(id)!, o);
      const found = via && !through && !hop ? await this.sideDoor(id, via) : null;
      if (found === false && !this.resuming) return;
      const side = found || null;
      const h = hop || side || this.resuming ? null : this.site.pick(id, o, via ?? through);
      id = this.heroes.home(id);
      if (h) {
        const p = this.S.player.position, exits = h.spec.exits;
        let door = via ?? through;
        if (!door && !this.inside) door = this.site.near(id, h.spec, p);
        if (covers(h.spec, o)) {
          const x = door && exitFor(h.spec, door);
          const keep = !x || (x === exits[0] && !through && x.inside.level === h.spec.spawn.level && dist(x.inside.at, h.spec.spawn.at) < 8);
          if (await this.enterHero(h, o, keep ? undefined : x.inside)) { if (x && door && !through) this.entered = { exit: x, door }; return; }
        }
      }
      const onward = !!hop && this.hero?.spec.b.id === id;
      if (!side) trip(this.ctx, 'enter', { layout: this.result.has(id), models: !this.lib.match.size });
      const R = await waits('layout', this.unseen(() => this.ready(id))), { L, b, ents } = R;
      if (!L.floors.length) { const whole = this.heroes.of(b.id).find((q) => !q.broken && coresOf(q.spec).length); if (whole) { if (this.hero !== whole) await this.enterHero(whole, o); return; } }
      if (this.walkIns.has(id)) return this.walkTo(this.walkIns.get(id)!, o);
      if (via && !through && !hop && !side && !this.resuming && mayBeShut(L, via)) {
        const behind = this.floorBehind(R, via), st = await waits('plan', this.staged(R, behind));
        if (this.ahead) this.ahead.drop = true;
        this.ahead = { id, of: { R, f: behind }, now: true, p: Promise.resolve(st) };
        if (isShut(id, via)) { this.S.audio?.play('door_locked'); this.S.hud?.toast(shutNote(id, via), 4); return; }
      }
      const p = this.S.player.position, here: XZ = [p.x, p.z];
      const door = via ?? (this.inside ? undefined : ents.filter((e) => dist(e.at, here) < 15 && !isShut(id, e)).sort((m, n) => dist(m.at, here) - dist(n.at, here))[0]);
      if (this.inside) await this.teardown(this.inside.building.id === b.id);
      let f = o.level !== undefined && Number.isFinite(o.level) ? nearestFloor(L, o.level) : o.at ? groundFloor(L) : this.floorBehind(R, door ?? ents[0]);
      f = fillFloor(L, hop, f);
      if (through && !this.passage(b, through)) f = await this.hostFloor(R, through) ?? f;
      this.from = door ?? ents[0];
      if (hidesShell(this)) this.S.buildings?.setHidden(b.id, true);
      const goal = o.at ?? this.from?.at;
      const outside = goal && Number.isFinite(goal[0] + goal[1]) && dist(goal, here) > 60 ? alongside(() => this.ctx.chunks?.settle(goal[0], goal[1]).catch(() => {})) : undefined;
      try {
        const st: InsideState = { building: b, interior: L, level: f.level, room: null };
        beginVisit(R, through || hop ? undefined : door, side, o.at);
        const live = await (outside ? this.load(R, f, o.at, undefined, door ?? ents[0]) : this.unseen(() => this.load(R, f, o.at, undefined, door ?? ents[0])));
        await outside;
        this.site.far!.visit = side && side.floor === f ? side : null;
        titleVisit(st, live);
        this.inside = st; this.live = live; this.floor = live.info;
        const way = through && live.ways.find((w) => w.door === through);
        this.came = null;
        const used = !side && door && !through && (!o.at || this.resuming) && !R.generated ? this.exitFor(live.plan, door) : undefined;
        if (used && door && dist(used.out.at, door.at) > 0.01 && !live.ways.some((w) => w.exit === used)) this.came = { floor: f, at: live.plan.frame.toWorld(used.door.at[0], used.door.at[1]), land: live.plan.frame.toWorld(...(used.land ?? used.spot)), door };
        const land = onward && !hop!.exact && o.at ? live.plan.landingNear(live.plan.frame.toLocal(...o.at), hop!.id) : arrivedOn(live.plan);
        await this.arrive(live, this.resuming ? this.resuming.spot(live) : fillLanding(live, onward ? hop : undefined) ?? eachSpot(live, onward ? hop : undefined, onward ? this.heroes.host(id, hop) : null, this.tenant, land, o.yaw) ?? (side && side.floor === f ? this.spot(live, side.at, this.facing(live.plan, side.at, side.inward)) : land ? this.spot(live, land, o.yaw === undefined ? this.outlook(live.plan, land) : o.yaw - live.plan.frame.angle) : way && !way.exit ? this.spot(live, way.spot, this.outlook(live.plan, way.spot)) : this.spotFor(live, o.at, o.yaw, way?.exit?.out ?? door)));
        this.returns(live, hop);
        noteWayBack(this, live, used, door);
        this.S.env?.setIndoors(true);
        this.light(live);
        this.ctx.events.emit('interior:floor', { ...st, floor: live.info });
        this.ctx.events.emit('interior:enter', st);
      } catch (e) {
        this.unload(); this.inside = null; this.floor = null; void this.lib.use([]);
        this.S.buildings?.setHidden(b.id, false); this.S.env?.setIndoors(false);
        await outside;
        throw e;
      }
    });
  }

  private async sideDoor(id: string, via: Entrance) {
    const far = this.site.far!, spec = this.site.beside(id, via);
    if (spec) {
      try {
        trip(this.ctx, 'enter', { layout: this.result.has(id), models: !this.lib.match.size });
        const R = await waits('layout', this.ready(id)), f = this.floorBehind(R, via), st = await waits('plan', this.staged(R, f));
        if (this.ahead) this.ahead.drop = true;
        const v = far.judge(spec, via, R, st);
        this.ahead = v ? { id, of: { R, f }, now: true, p: Promise.resolve(st) } : null;
        if (v) return v;
      } catch (e) { console.warn(`[interiors] no floor behind a door of ${id}`, e); far.close(spec, via); }
    } else if ((via.kind === 'garage' || via.kind === 'loading') && !this.resuming) {
      const R = await waits('layout', this.ready(id));
      if (mayBeClosed(R.L, via)) {
        const f = this.floorBehind(R, via), st = await waits('plan', this.staged(R, f));
        if (this.ahead) this.ahead.drop = true;
        this.ahead = { id, of: { R, f }, now: true, p: Promise.resolve(st) };
      }
      if (!this.site.closed(id, via)) return null;
    } else if (!this.site.closed(id, via)) return null;
    this.S.audio?.play('door_locked');
    this.S.hud?.toast(this.site.lockedNote(id, via), 4);
    return false as const;
  }
  waysIn(id: string, any?: boolean) { return this.site.waysIn(id, any) ?? openDoors(id); }
  authoredSites() { return this.site.sites(); }
  offeredDoors(id: string) { return this.site.offered(id); }

  goTo(level: number, at?: XZ, yaw?: number) {
    const id = this.hero && !covers(this.hero.spec, { level, at }) ? this.hero.spec.b.id : null;
    return id ? this.enter(id, { level, at, yaw }) : this.serial(() => this.travel(level, { at, yaw }));
  }

  private async travel(level: number, o: { at?: XZ; yaw?: number; link?: { kind: PLink['kind']; at: XZ } }) {
    if (this.hero && this.floor) {
      const p = this.S.player.position, h = this.hero;
      return this.stepTo(h, h.target({ level, at: o.at, yaw: o.yaw }, { at: [p.x, p.z], y: p.y, yaw: this.S.player.yaw, level: this.floor.level }));
    }
    if (this.walked) { const p = this.S.player.position; return this.walkTo(this.walked, { level, at: o.at, yaw: o.yaw }, [p.x, p.z]); }
    const st = this.inside, prev = this.live;
    if (!st || !prev) return;
    const f = nearestFloor(prev.R.L, level);
    if (f !== prev.plan.floor && await rideFill<Hero>(prev, f.level, o.link, (h, to) => this.enterHero(h, {}, to), (n) => this.travel(n, o))) return;
    if (f === prev.plan.floor) {
      if (o.at || o.link) await this.arrive(prev, this.spotFor(prev, o.at, o.yaw));
      this.track();
      return;
    }
    if (usualRides(prev.R.L, prev.plan.floor.level) && await handOver(this.heroes.of(prev.R.b.id), prev, f, o.link, this.site.far?.visit?.floor, (h, to) => this.enterHero(h, {}, to))) return;
    let live: Live;
    trip(this.ctx, 'floor', { models: !this.lib.match.size });
    try { live = await this.load(prev.R, f, o.at ?? o.link?.at, prev); }
    catch (e) { if (!this.live) await this.teardown(); throw e; }
    st.level = f.level; this.live = live; this.floor = live.info;
    let to = this.spotFor(live, o.at, o.yaw);
    if (o.link) {
      const q = live.plan.frame.toLocal(o.link.at[0], o.link.at[1]);
      const l = live.plan.links.slice().sort((m, n) => dist(m.at, q) + (m.kind === o.link!.kind ? 0 : 8) - dist(n.at, q) - (n.kind === o.link!.kind ? 0 : 8))[0];
      if (l) { const s = offPavilionStair(live.plan, l, comeOff(live.plan, l)); to = this.spot(live, s.at, s.yaw); }
    }
    await this.arrive(live, to);
    this.returns(live);
    this.light(live);
    this.ctx.events.emit('interior:floor', { ...st, floor: live.info });
    this.ctx.events.emit('interior:room', st);
  }

  private async arrive(l: Live, s: Spot) {
    s = outOfShaft(l.plan, s, arrival);
    await this.put(s.at, s.yaw, s.y);
    l.room = this.roomUnder(l);
    if (this.inside) this.inside.room = l.plan.rooms[l.room]?.src ?? null;
    this.cullNow(l);
    l.built.update();
  }
  private async put(at: XZ, yaw: number, y?: number, out = false) {
    const stay = out ? undefined : staysPut(this);
    if (stay === true) { guard?.sync(); return; }
    if (stay) ({ at, yaw } = stay);
    this.moving = true; guard?.sync();
    try { await placing(this.ctx, out ? 'outdoor' : 'indoor', at[0], at[1], () => arrive(this.ctx, () => this.S.player.teleport(at[0], at[1], yaw, y))); } finally { this.moving = false; }
  }

  private spot(l: { plan: Plan; y: number }, p: XZ, yaw: number): Spot { return { at: l.plan.frame.toWorld(p[0], p[1]), y: arrivalY(l, p), yaw: yaw + l.plan.frame.angle }; }
  private W(l: { plan: Plan; y: number }, p: XZ, dy = 0): V3 { const [x, z] = l.plan.frame.toWorld(p[0], p[1]); return { x, y: arrivalY(l, p) + dy, z }; }

  private sightline(plan: Plan, p: XZ, yaw: number) {
    const [fx, fz] = yawForward(yaw);
    for (let d = 0.4; d < 24; d += 0.4) {
      const k = plan.grid.idx(p[0] + fx * d, p[1] + fz * d);
      if (k < 0 || plan.cellRoom[k] < 0 || plan.block[k] === 1) return d;
    }
    return 24;
  }
  private view(plan: Plan, p: XZ, yaw: number) {
    const [fx, fz] = yawForward(yaw);
    let d = 0;
    while (d < 20 && plan.free(plan.grid.idx(p[0] + fx * d, p[1] + fz * d))) d += 0.4;
    return d;
  }
  private outlook(plan: Plan, p: XZ, only?: number) {
    let best = only ?? 0, bl = 0;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      if (only !== undefined && Math.cos(a - only) < -0.1) continue;
      const d = only === undefined ? this.view(plan, p, a) : this.sightline(plan, p, a);
      if (d > bl) { bl = d; best = a; }
    }
    return best;
  }
  private facing(plan: Plan, p: XZ, yaw: number) {
    const ahead = this.view(plan, p, yaw);
    if (ahead >= 3) return yaw;
    let best = yaw, bl = ahead;
    for (let i = 1; i < 32; i++) {
      const a = yaw + (i / 32) * Math.PI * 2, d = this.view(plan, p, a);
      if (d > bl + 0.3) { bl = d; best = a; }
    }
    return bl < 1.5 ? this.outlook(plan, p) : best;
  }
  private spotFor(l: Live, at?: XZ, yaw?: number, door?: Entrance): Spot {
    const P = l.plan, local = yaw !== undefined && Number.isFinite(yaw) ? yaw - P.frame.angle : undefined;
    if (at && Number.isFinite(at[0] + at[1])) {
      const [x, z] = P.frame.toLocal(at[0], at[1]), s = P.spotAt(x, z, 30) ?? P.spotNear(...P.pt(P.root));
      if (s) return this.spot(l, s, local ?? this.outlook(P, s));
    }
    const e = this.exitFor(P, door);
    if (e?.look) { const p = e.land ?? e.spot; return this.spot(l, p, local ?? yawFromDir(e.look[0] - p[0], e.look[1] - p[1])); }
    if (e?.land) {
      return this.spot(l, e.land, local ?? this.facing(P, e.land, this.outlook(P, e.land, yawFromDir(e.door.n[0], e.door.n[1]))));
    }
    if (e) {
      const ahead = pavilionView(P, e) ?? yawFromDir(e.door.n[0], e.door.n[1]);
      return arriveLow(l, e, this.spot(l, e.spot, local ?? (this.sightline(P, e.spot, ahead) < 4 ? this.facing(P, e.spot, this.outlook(P, e.spot, ahead)) : ahead)), local !== undefined);
    }
    const k = P.links[0];
    if (k) { const s = comeOff(P, k); return this.spot(l, s.at, local ?? s.yaw); }
    const s = P.pt(Math.max(0, P.root));
    return this.spot(l, s, local ?? this.outlook(P, s));
  }
  private exitFor(P: Plan, door?: Entrance): Exit | undefined {
    const pinned = pinnedExit(P, door);
    if (pinned) return pinned;
    const tied = seatedExit(P, door);
    if (tied) return tied;
    { const shop = shopExit(P, door); if (shop) return shop; }
    const far = !!door && P.exits.length > 0 && P.exits.every((q) => exitGap(q, door) > 15);
    { const up = heldExit(P, door); if (up) return up; }
    const rank = (q: Exit) => {
      if (door) {
        const gap = exitGap(q, door);
        const k = P.rooms[q.door.a].kind, works = !!door.kind && door.kind !== 'storefront';
        return (far ? dist(door.at, P.frame.toWorld(q.door.at[0], q.door.at[1])) + (isCirculation(k) ? -6 : isBackstage(k) && !works ? 10 : 0) : gap) + ((doorY(door) ?? 0) === (doorY(q.out) ?? 0) ? 0 : 5);
      }
      const r = P.rooms[q.door.a], k = r.kind;
      return (k === 'lobby' ? -3 : isCirculation(k) ? 0 : isBackstage(k) ? 20 : 6) - (q.out.main ? 4 : 0) - q.door.w - this.sightline(P, q.spot, yawFromDir(q.door.n[0], q.door.n[1])) / 6;
    };
    { const pick = pickExit(P, door, rank, { tenant: this.tenant, tenants: this.tenants, homesIn: this.homesIn, result: this.result }); if (pick) return pick; }
    return P.exits.reduce<Exit | undefined>((m, q) => (!m || rank(q) < rank(m) ? q : m), undefined);
  }

  private cross(w: Way) { return this.enterVia(w.to, {}, w.exit ? undefined : w.door, w.door); }
  private floorBehind(R: Ready, e: Entrance | undefined) { return R.generated ? groundFloor(R.L) : entryFloor(R.L, R.ents, e, R.b.entrances); }
  exit() { return this.serial(() => this.leave()); }
  private async leave(via?: Exit, retraced = false) {
    if (this.hero) return this.leaveHero();
    if (this.walked) {
      const w = this.walked;
      await w.prepare?.();
      await this.put(w.outside.at, w.outside.yaw, w.outside.y, true);
      if (this.walked?.buildingId === w.buildingId) this.setWalkIn(null);
      return;
    }
    const l = this.live;
    if (!l) return;
    let e = wayBack(l, via, this.S.player.position);
    if (!e && l.plan.exits.length) {
      const p = this.S.player.position, P = l.plan, q = P.frame.toLocal(p.x, p.z);
      const mine = P.wings.length ? P.flood([P.nearest(q[0], q[1], 6)]) : null, walk = (n: Exit) => !mine || !!mine[P.grid.idx(n.spot[0], n.spot[1])];
      const cost = (n: Exit) => dist(n.door.at, q) + (this.passage(l.R.b, n.out) || this.walled.withheld(P, n) ? 1000 : 0);
      e = (P.exits.some(walk) ? P.exits.filter(walk) : P.exits).reduce((m, n) => (cost(n) < cost(m) ? n : m));
    }
    const came = this.came?.floor === l.plan.floor ? this.came : null, p = this.S.player.position;
    const again = e && came && (dist(came.at, l.plan.frame.toWorld(e.door.at[0], e.door.at[1])) < 0.5 || (via && dist(came.land, [p.x, p.z]) < 3));
    const far = this.site.far!, back = (retraced ? far.visit?.route.door : far.out(l.plan, e, [p.x, p.z])) ?? (came && again ? came.door : e?.out);
    this.came = null; far.visit = null;
    const out = this.streetDoor(l.R.b, back ?? this.from ?? l.R.ents[0]), st = this.inside!;
    if (!keepFloor(this)) { this.unload(); void this.lib.use([]); }
    this.left = st.building.id;
    this.inside = null;
    this.S.buildings?.setHidden(st.building.id, false);
    this.S.env?.setIndoors(false);
    learnDoorstep(this.ctx, st.building, out, true);
    const step = this.site.out(out, (x, z, y) => this.footing(x, z, y));
    await this.put(step.at, step.yaw ?? out.yaw, step.y, true);
    this.ctx.events.emit('interior:exit', { building: st.building });
  }
  private footing(x: number, z: number, y: number) {
    const ph = this.ctx.physics;
    if (!ph) return y;
    refreshQueries(ph);
    return ph.raycast({ x, y: y + 0.6, z }, { x: 0, y: -1, z: 0 }, 1.8, GROUP.ground | GROUP.static)?.point.y;
  }
  private async teardown(stayHidden = false) {
    const st = this.inside;
    if (!st) return;
    const walked = !!this.walked && !this.hero;
    if (stayHidden) this.dropHero(true);
    this.unload(); this.inside = null; this.walked = null;
    if (!stayHidden) { void this.lib.use([]); this.site.far!.visit = null; }
    if (!walked && !stayHidden) this.S.buildings?.setHidden(st.building.id, false);
    if (!stayHidden) this.S.env?.setIndoors(false);
    this.ctx.events.emit('interior:exit', { building: st.building });
  }
  private unload() {
    const l = this.live;
    this.beyond.clear();
    this.dropHero();
    if (this.walked) { this.floor?.group.removeFromParent(); this.floor = null; }
    if (!l) return;
    if (this.inside) this.ctx.events.emit('interior:unload', { ...this.inside, floor: l.info });
    l.off.forEach((f) => f()); l.built.dispose(); l.atlas.dispose(); this.surf.release();
    this.live = null; this.floor = null;
  }

  private async load(R: Ready, f: InteriorFloor, at?: XZ, prev?: Live, door?: Entrance): Promise<Live> {
    const pre = takeFloor(this, R, f, at, prev, door); if (pre) return pre;
    const mats: Partial<MaterialsService> | undefined = this.S.materials, id = R.b.id;
    const ahead = mats?.forBuilding && usesVenue((mats.buildingMaterials?.(id) ?? []), R.L) ? mats.forBuilding(id).catch(() => undefined) : undefined;
    try { return await this.raise(R, f, ahead, at, prev, door); }
    catch (e) { (await ahead)?.release(); throw e; }
  }

  private kitFor(b: Building, plan: Plan): Arch[] {
    if (this.low || !this.lib.arch.length) return [];
    const probe = new Trim(this.lib.arch.filter((a) => !a.buildings.length || a.buildings.includes(b.id)), b, undefined, plan.family), roles = [...new Set(this.lib.arch.map((a) => a.role))], out = new Set<Arch>();
    for (const r of plan.rooms) for (const role of roles) for (const a of probe.of(role, r)) out.add(a);
    return [...out];
  }

  private async raise(R: Ready, f: InteriorFloor, ahead: Promise<BuildingScope | undefined> | undefined, at?: XZ, prev?: Live, door?: Entrance): Promise<Live> {
    const { L } = R, st = await waits('plan', this.staged(R, f, at, prev)), { plan, y, ways, homes, stairs, keep, opts } = st;
    const surfaces = prev ? surfacesAhead(this.ctx, this.surf, L, plan, this.tenant) : this.surfacesFor(R, plan);
    const skins = L.looks ? holdSurfaces(this.ctx, this.surf, plan).catch(() => () => {}) : undefined;
    if (prev) this.beyond.passing(() => this.unload());
    this.left = null;
    const lib = this.lib, all = modelsIn(plan.items).filter((k): k is string => !!k), kit = this.kitFor(R.b, plan), kitKeys = [...kit.map((a) => lib.kitKey(a)), ...glowModels(plan)];
    void lib.readable(plan.items);
    this.fore.stop();
    let atlas = new Atlas(this.low ? 1024 : 2048), again = false, parted: typeof st.laid | undefined;
    const make = () => buildSurfaced(this.ctx, this.surf, () => {
      if (parted !== st.laid && !this.homesIn.has(R.b.id)) { parted = st.laid; pullApart(plan, st.laid.npcs, keep, lib.chosen); }
      if (again) { atlas.dispose(); atlas = new Atlas(this.low ? 1024 : 2048); }
      again = true;
      return build({ ctx: this.ctx, plan, layout: L, y, surf: this.surf, lib: this.lib, atlas, tenant: this.tenant, stairs, homes, trim: kit.length ? new Trim(kit.filter((a) => lib.models.has(lib.kitKey(a))), R.b, undefined, plan.family) : undefined });
    }, (p) => waits('surfaces', p));
    let beside: Beside<Built> | null = null, adopted = false;
    const adopt = (scope: BuildingScope | undefined) => { if (!adopted) { adopted = true; this.surf.adopt(scope); } };
    const pick = opts.modelOf, failed = () => !!pick && plan.items.some((q) => q.model && lib.broken.has(q.model));
    if (all.length || kitKeys.length) {
      const { all: keys, first } = furnitureOrder(plan.items, this.landing(plan, at, door), kitKeys);
      const room = this.memory?.claim(keys);
      const models = waits('models', gather('models', () => lib.use(keys, first)));
      if (!prev && this.fading && opaque() && first.some((k) => !lib.models.has(k))) beside = new Beside(Promise.all([lib.add(kitKeys), surfaces, ahead, skins]).then(async ([, , scope]) => { adopt(scope); await lib.readable(plan.items); }), make);
      await models;
      if (room) void lib.settled.then(room);
    } else await waits('models', lib.use([]));
    if (pick && failed()) {
      await beside?.drop(); beside = null;
      opts.modelOf = (...a) => { const c = pick(...a); return c && lib.broken.has(c.key) ? null : c; };
      st.laid = v2People(plan, lay(plan, homes, furnish(plan, opts), keep));
      mountOnWalls(plan, lib.chosen);
    }
    const { laid } = st;
    if (surfaces) await waits('surfaces', surfaces);
    adopt(await waits('surfaces', ahead));
    await lib.readable(plan.items);
    const free = (await skins)?.();
    const built = (await beside?.take()) ?? await make();
    const unpacked = this.S.materials?.uploaded?.();
    if (unpacked) await unpacked;
    this.ctx.scene.add(built.group);
    const over = (f.under ?? []).filter((o) => !this.S.buildings?.isHidden?.(o));
    for (const o of over) this.S.buildings?.setHidden(o, true);
    const group = new THREE.Group(); group.name = 'custom'; this.ctx.scene.add(group);
    const info: FloorInfo = { level: f.level, floorY: y, height: plan.height, rooms: [], group };
    const live: Live = { kit: kitKeys, plan, y, R, built, atlas, info, ways, rooms: new Map(), stairs, homes, keep, opts, defaults: plan.items.slice(), off: [() => group.removeFromParent(), ...(free ? [free] : []), () => { for (const o of over) this.S.buildings?.setHidden(o, false); }], room: -1 };
    for (const r of plan.rooms) { const ri = withOpenness(live, this.describe(live, r)); info.rooms.push(ri); live.rooms.set(r.src.id, ri); }
    const bowl = showBowl(this.ctx, R.b.id, L, plan, y);
    if (bowl) live.off.push(bowl);
    live.off.push(clearWells(this.ctx, plan, y));
    this.wire(live);
    void lib.settled.then(() => { if (this.live === live && lib.broken.size && plan.items.some((q) => q.model && lib.broken.has(q.model))) built.rebuildFurniture(); });
    const crowd = live.off.length;
    this.populate(live, laid.npcs);
    info.survey = surveyOf(plan, L, laid.npcs, [...homes.map((h) => h.spot), ...ways.filter((w) => !w.exit).map((w) => w.spot)], live.off.slice(crowd), this.ctx.assets?.entries);
    this.walled.unlist(plan, info);
    return live;
  }

  private ahead: Ahead | null = null;
  private beyond: FloorsAhead<Ready, Staged>;
  private warming = false; private look = 0;
  private left: string | null = null;
  private transit = 0;
  private approach = new Approach<Threshold>();
  private fore = new Foreload({ use: (k, f, g) => this.lib.use(k, f, g) });
  private unseen<T>(work: () => Promise<T>) { return this.fading && !this.ctx.config.capture ? restHidden(work) : work(); }
  private landing(plan: Plan, at?: XZ, door?: Entrance): XZ {
    const exit = plan.exits.slice().sort((m, n) => (door ? exitGap(m, door) - exitGap(n, door) : 0))[0];
    return at && Number.isFinite(at[0] + at[1]) ? plan.frame.toLocal(at[0], at[1]) : exit?.land ?? exit?.spot ?? plan.links[0]?.spot ?? plan.pt(Math.max(0, plan.root));
  }
  private surfacesFor(R: Ready, plan: Plan) {
    const trim = () => { const kit = this.kitFor(R.b, plan); return kit.length ? new Trim(kit, R.b, undefined, plan.family) : undefined; };
    return both(surfacesAhead(this.ctx, this.surf, R.L, plan, this.tenant), finishesAhead(this.ctx, this.surf, R.L, plan, this.tenant, trim));
  }
  private foresee(job: Ahead, door: Entrance | undefined, plan: Plan) {
    const R = job.of!.R;
    if (this.ahead !== job || this.left === job.id || this.transit || this.inside) return;
    void this.surfacesFor(R, plan);
    if (this.memory?.mayWarm !== false) this.fore.start(furnitureOrder(plan.items, this.landing(plan, undefined, door), [...this.kitFor(R.b, plan).map((a) => this.lib.kitKey(a)), ...glowModels(plan)]), this.approach.holding);
  }
  private warm(id: string, via?: Entrance) {
    if (this.heroOf(id) || this.ahead?.id === id || this.warming || this.walkIns.has(id)) return;
    const job: Ahead = { id, now: false, p: this.ready(id).then(async (R) => {
      const p = this.S.player.position, here: XZ = via?.at ?? [p.x, p.z];
      const door = R.ents.slice().sort((m, n) => dist(m.at, here) - dist(n.at, here))[0], f = this.floorBehind(R, door);
      job.of = { R, f };
      job.laid = (plan) => this.foresee(job, door, plan);
      await pause();
      const st = await this.stage(R, f, undefined, job);
      if (job.drop) throw new Error('abandoned');
      return st;
    }) };
    this.warming = true;
    job.p.catch(() => { if (this.ahead === job) this.ahead = null; }).finally(() => { this.warming = false; });
    this.ahead = job;
  }
  private staged(R: Ready, f: InteriorFloor, at?: XZ, prev?: Live) {
    const job = this.ahead, beyond = this.beyond.take(R, f, at, prev);
    this.fore.stop(); this.approach.used();
    if (beyond) { if (job) job.drop = true; this.ahead = null; return beyond; }
    this.ahead = null;
    if (job && (at || job.of?.R !== R || job.of.f !== f)) job.drop = true;
    if (!job || at || job.of?.R !== R || job.of.f !== f) return this.stage(R, f, at);
    job.now = true;
    return job.p;
  }

  private async planOf(R: Ready, f: InteriorFloor, frame: Frame2, paced: <T>(steps: Generator<void, T>) => Promise<T>, gap: () => Promise<unknown> | undefined) {
    const { L, b, ents, generated } = R, i = L.floors.indexOf(f), units = R.units.filter((u) => u.level === f.level);
    const y = this.baseY(b) + f.y;
    deferWindows(L);
    const build = () => new Plan(L, i, b, frame, ents, generated, (x, z) => !this.ctx.geo.buildingsNear(x, z, 0).some((o) => o !== b && o.kind !== 'canopy' && o.baseY + o.height > y + 1 && inPoly(o.polygon, x, z)));
    const shaped = R.units.length || this.homesIn.has(b.id) || this.editors.has(b.id) ? build() : partTenants(generated ? splitPlan(build, L, b) : trimArms(L, splitPlan(build, L, b), () => (deferWindows(L), build())), build, L, b, (q, e) => this.exitFor(q, e));
    const again = () => (deferWindows(L), build()), free = !R.units.length && !this.homesIn.has(b.id) && !this.editors.has(b.id);
    const tucked = free && !generated && !this.heroes.has(b.id) ? tuckBackRooms(shaped, L, b, ents, this.tenants.get(b.id), (q, e) => this.exitFor(q, e), again) : shaped;
    const plan = free ? gatherShops(tucked, L, b, ents, this.tenants.get(b.id), generated, { heroes: this.heroes, site: this.site, near: (x, z, r) => this.ctx.geo.buildingsNear(x, z, r), pick: (q, e) => this.exitFor?.(q, e) }, again) : tucked;
    await gap();
    if (!R.units?.length && !this.homesIn?.has(b.id)) partShops(plan, L, b, ents, this.tenants.get(b.id), generated, { heroes: this.heroes, site: this.site, near: (x, z, r) => this.ctx.geo.buildingsNear(x, z, r), pick: (q, e) => this.exitFor?.(q, e) });
    dressBrands(plan, this.tenants.get(b.id) ?? [], this.tenant);
    dressBars(plan);

    const homes: HomeFront[] = [];
    if (!R.units?.length && !this.homesIn?.has(b.id)) closeOff(plan, L, b, ents, this.tenants.get(b.id), generated, { heroes: this.heroes, site: this.site, near: (x, z, r) => this.ctx.geo.buildingsNear(x, z, r), pick: (q, e) => this.exitFor?.(q, e), from: this.ctx.services, match: this.lib?.match });
    for (const u of units) {
      const name = this.ctx.data.homes?.find((h) => h.id === u.homeId)?.name ?? 'home';
      if (u.frame === frame) homes.push({ id: u.homeId, at: u.face, n: u.n, label: name, spot: doorstep(plan, u) ?? [u.face[0] + u.n[0], u.face[1] + u.n[1]] });
    }
    if (!generated) await paced(splitting(plan, { relay: !sharedOf(plan) && v2Site(L), keep: homes.map((h) => h.spot), finishes: L.finishes, looks: L.looks, homes: (this.homesIn.get(b.id) ?? []).map((home) => ({ home, reserved: R.units.some((u) => u.homeId === home.id) })) }));
    if (!this.homesIn.has(b.id) && !R.units.length && !v2Site(L)) lowerCeilings(plan, b, L, this.tenants.get(b.id));
    await gap();
    if (!sharedOf(plan)) v2Plan(L, plan);
    await gap();
    learnDoors(R, plan);
    if (!homes.length && !this.homesIn.has(b.id)) clearPlan(plan, b.id);
    relayBehindGlass(plan);
    mendWalks(plan);
    return { plan, homes };
  }

  private async stage(R: Ready, f: InteriorFloor, at?: XZ, gently?: Ahead): Promise<Staged> {
    if (!this.live) this.lib.forgive();
    const owing = awaitSeat(this.ctx, R.L);
    if (owing) await owing;
    keepLids(R.L);
    const gap = () => gently?.pace?.turn();
    const rest = () => (gently && !gently.now ? gently.pace?.rest() ?? pause() : undefined);
    const paced = async <T>(steps: Generator<void, T>): Promise<T> => {
      if (gently?.pace) return gently.pace.all(steps);
      let step = steps.next();
      for (let t = performance.now(); !step.done; step = steps.next()) {
        if (gently?.drop) throw new Error('abandoned');
        if (!gently || gently.now || performance.now() - t < 4) continue;
        await pause(); t = performance.now();
      }
      return step.value;
    };
    const { L, b, ents, generated } = R, i = L.floors.indexOf(f), units = R.units.filter((u) => u.level === f.level);
    sinkForStairs(this.ctx, this, R);
    if (!R.units.length && !this.homesIn.has(b.id)) settleStairs(this, R);
    const frame: Frame2 = units[0]?.frame ?? frameFor(f, footprintOf(b));
    const y = this.baseY(b) + f.y;
    if (gently) await paced(layingHalls(L, i, frame));
    const plain = async (k: number, fr: Frame2) => {
      await paced(layingHalls(L, k, fr));
      const q = (await this.planOf(R, L.floors[k], fr, paced, gap)).plan;
      settleWindows(q);
      return q;
    };
    const walks = !R.units.length && !this.homesIn.has(b.id);
    if (walks) await readyStairs(this, R, i, plain);
    const { plan, homes } = await this.planOf(R, f, frame, paced, gap);
    const usual = flightsOffWalks(plan, walks ? headFlights(plan, stairFlights(plan), stairRect) : stairFlights(plan));
    const stairs = walks ? await genStairs(this, R, plan, usual, plain) : homeStairs(R, plan, usual);

    for (const s of stairs) {
      if (isJointStair(s)) continue;
      const i = s.link.room, land = plan.grid.idx(s.at[0], s.at[1]);
      if (land >= 0 && plan.cellRoom[plan.root] === i && plan.cellRoom[land] === i) { plan.block[land] = 0; plan.root = land; }
      if (land >= 0 && plan.cellRoom[land] === i) plan.wings = plan.wings.map((k) => { if (plan.cellRoom[k] !== i) return k; plan.block[land] = 0; return land; });
      plan.grid.forRect(stairRect(s, 0.25), (k) => { if (plan.cellRoom[k] === i && k !== plan.root && !plan.wings.includes(k)) plan.block[k] = 1; });
    }
    if (stairs.length) plan.reach = plan.flood(plan.starts());
    for (const l of plan.links) {
      const s = stairs.find((q) => q.link.room === l.room);
      if (!s) continue;
      const k = plan.nearest(s.at[0], s.at[1], 3, (q) => plan.cellRoom[q] === l.room && !!plan.reach[q]);
      l.spot = k >= 0 ? plan.pt(k) : plan.spotNear(s.at[0], s.at[1], -1, 10) ?? plan.pt(plan.root);
      l.room = plan.cellRoom[plan.grid.idx(l.spot[0], l.spot[1])];
    }
    placeLifts(plan);
    settleWindows(plan);
    if (!gently || gently.now) void surfacesAhead(this.ctx, this.surf, L, plan, this.tenant);

    await rest();
    const ways = generated ? [] : await this.waysFrom(R, plan);
    glazeShopfronts(this.ctx, b, L, plan, this.baseY(b), R.units.length > 0 || this.homesIn.has(b.id) || this.heroes.has(b.id));
    if (!this.homesIn.has(b.id) && learnShopDoors(R, plan, { tenants: this.tenants, find: this.tenant, named: (q, e, ts) => shopOf(q, e, ts, q.name || ts[0]?.name || q.address)?.name, floorOf: (e) => this.floorBehind(R, e), exitFor: (P, e) => this.exitFor(P, e) })) {
      for (const [t, off] of this.shown) if (t.b === b) { off(); this.shown.delete(t); }
      this.scanned = [Infinity, Infinity];
    }
    const keep = [...homes, ...ways.filter((w) => !w.exit)].map((h) => h.spot);
    await shutGapWindows(this.ctx, b, plan, R.units.length > 0 || this.homesIn.has(b.id) || unfitted(this.heroes, b.id));
    const arrivals = stackArrivals(L, f, this.heroes.of(b.id));
    if (arrivals) for (const q of arrivals) keep.push(frame.toLocal(q[0], q[1]));
    else if (at && Number.isFinite(at[0] + at[1]) && !this.resuming) keep.push(frame.toLocal(at[0], at[1]));
    const seed = Math.floor(makeRng(7, b.id)() * 1e9), styles = new Map<number, Style>(), lib = this.lib;
    if (gently?.pace) await gap();
    closeBlindSides(this.ctx, b, plan, this.baseY(b), R.units.length > 0 || this.homesIn.has(b.id) || unfitted(this.heroes, b.id));
    seatWindows(this.ctx, plan, y);
    resettle(L, plan);
    restPlan(this.ctx, this, R, f, plan, y);
    const opts: FurnishOpts = { density: this.low ? 0.6 : 1, keep, tenant: this.tenant, building: b.id };
    if (lib.match.size || this.ctx.assets?.entries?.size) {
      const here = this.tenants.get(b.id) ?? [], own = new Map<number, Local[] | undefined>();
      const local = (r: PRoom) => {
        if (!own.has(r.i)) own.set(r.i, lib.match.at(siteOf(b.id, r.src, r.kind, here, (r.src.tenant && this.tenant(r.src.tenant)) || undefined)));
        return own.get(r.i);
      };
      opts.knows = (s, r) => lib.match.has(s, local(r));
      opts.local = (r) => (isBackstage(r.kind) ? [] : lib.match.featured(local(r)));
      opts.modelOf = (kind, src, r, vary) => {
        let style = styles.get(r.i);
        if (!style) styles.set(r.i, (style = styleOfRoom(r.kind, L.kind || b.kind, !!r.src.unit)));
        const c = lib.choose(kind, src, { style, seed: seed + vary * 7919, local: local(r) });
        return c && lib.broken.has(c.key) ? null : c;
      };
      if (L.looks) { opts.exact = exactModel(lib, this.ctx.assets); opts.modelOf = pickFor(opts.modelOf, opts.exact); }
      opts.lineup = (kind, src, r) => {
        const ask = { style: styleOfRoom(r.kind, L.kind || b.kind, !!r.src.unit), seed };
        return lib.match.lineup(src, ask, lib.match.choose(kind, src, ask)?.e.id);
      };
    }
    if (gently?.pace) await gap();
    if (!sharedOf(plan)) v2Choose(L, plan, stairs, keep, opts, () => (opts.modelOf ? lending(opts.exact ?? exactModel(lib, this.ctx.assets), lib, (id) => this.ctx.assets?.get(id)) : () => null));
    if (gently?.pace) await gap();
    const made = await paced(furnishing(plan, opts));
    await rest();
    const laid = v2People(plan, lay(plan, homes, made, keep));
    if (gently?.pace) await gap();
    dress(plan, lib, this.ctx.assets?.entries?.values() ?? [], laid.npcs, { building: b.id, host: L.kind || b.kind, quality: this.ctx.config.quality, keep, tenant: this.tenant, local: (r) => lib.match.at(siteOf(b.id, r.src, r.kind, this.tenants.get(b.id) ?? [], (r.src.tenant && this.tenant(r.src.tenant)) || undefined)) });
    if (gently?.pace) await gap();
    clearWalks(plan, laid.npcs);
    clearStaged(plan, stairs, ways, laid.npcs, homes.length + units.length, this.heroes.has(b.id), L);
    if (!R.units.length && !this.homesIn.has(b.id)) closeLifts(plan, ways.map((w) => w.spot), laid.npcs);
    if (gently?.pace) await gap();
    mountOnWalls(plan, lib.chosen);
    gently?.laid?.(plan);
    const staged = { plan, y, ways, homes, stairs, keep, opts, laid };
    await paced(restSteps(this.ctx, this, R, f, staged, () => laySteps(this.ctx, this, R, f, staged)));
    if (gently && !gently.now) { await rest(); await paced(prepareWayfinding(plan, L, wayOpts(plan, this.tenant, this.low, homes))); }
    if (clearWalks(plan, laid.npcs)) laid.items = plan.items.slice();
    if (clearStairs(plan, laid.npcs)) laid.items = plan.items.slice();
    readyClearing(plan, y);
    return staged;
  }

  private light(l: Live) {
    const env = this.S.env;
    if (!env?.addLamp) return;
    const p = this.S.player.position;
    let list = l.built.lamps;
    if (list.length > 300) list = list.slice().sort((a, c) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(c.x - p.x, c.z - p.z)).slice(0, 300);
    for (const q of list) l.off.push(env.addLamp({ x: q.x, y: q.y, z: q.z }, q.color, q.power, q.range));
  }

  private describe(l: Live, r: PRoom): RoomInfo {
    const { plan } = l, fr = plan.frame, c = rCenter(r.inner), w = { ...this.W(l, c), y: l.y };
    const group = new THREE.Group(); group.name = `room:${r.src.id}`; group.position.set(w.x, w.y, w.z); group.rotation.y = fr.angle;
    l.info.group.add(group);
    const door = (d: Door): RoomDoor => {
      const n = inward(d, r.i), o = d.a === r.i ? d.b : d.a;
      return { at: fr.toWorld(d.at[0], d.at[1]), yaw: yawFromDir(n[0], n[1]) + fr.angle, width: d.w, height: d.h, kind: d.kind, to: plan.rooms[o]?.src.id ?? null };
    };
    return {
      room: r.src, kind: r.kind, area: r.area, floorY: l.y, height: r.h,
      box: { center: [w.x, w.z], yaw: fr.angle, width: Math.max(0, rw(r.inner) - HALF * 2), depth: Math.max(0, rd(r.inner) - HALF * 2) },
      spot: this.spot(l, r.spot, this.outlook(plan, r.spot)),
      doors: r.doors.map(door), windows: r.windows.map(door),
      walls: r.walls.map((q) => { const s = q.left === r.i ? 1 : -1; return { a: fr.toWorld(q.a[0], q.a[1]), b: fr.toWorld(q.b[0], q.b[1]), yaw: yawFromDir(-q.dz * s, q.dx * s) + fr.angle, exterior: q.left < 0 || q.right < 0 }; }),
      furniture: this.list(l, r.i), group,
    };
  }
  private list(l: Live, i: number): FurnitureItem[] {
    return l.plan.items.filter((it) => it.room === i).map((it) => ({ kind: it.src ?? it.kind, at: l.plan.frame.toWorld(it.x, it.z), yaw: it.yaw + l.plan.frame.angle, size: [it.w, it.h, it.d] }));
  }

  private wire(l: Live) {
    const { plan, R } = l, I = this.ctx.interactions, on = () => this.live === l && this.free();
    clearSeated(this.ctx, l);
    const floors = R.L.floors;
    clearEntries(this.ctx, plan, l.y, l.off); sinkInfo(l); sinkStairs(l);
    for (const w of l.ways) l.off.push(I.add({ label: `Enter ${w.label}`, at: this.W(l, w.spot), radius: 2.5, enabled: on, run: () => this.go(() => this.cross(w), 'door_metal') }));
    const shut = this.walled.exits(R.b, plan, (e) => l.ways.some((w) => w.exit === e));
    for (const e of plan.exits) {
      if (l.ways.some((w) => w.exit === e) || shut.has(e)) continue;
      const d = Math.min(1, dist(e.spot, e.door.at));
      const quit = () => this.go(() => this.serial(() => this.leave(e))), shop = this.shopOut(R, plan, e);
      const name = `Leave ${exitTitle(l, e, shop, this.tenants.get(R.b.id))}`;
      const at: XZ = [e.door.at[0] + e.door.n[0] * d, e.door.at[1] + e.door.n[1] * d], radius = Math.max(2.3, dist(e.spot, at) + 0.5, dist(e.spot, e.door.at));
      const reach = { own: 0.6, also: [this.W(l, e.spot)] };
      l.off.push(I.add({ label: name, at: this.W(l, at), radius, reach, enabled: on, run: quit }));
      if (plan.links.some((k) => dist(k.spot, at) < radius + 3.5)) l.off.push(I.add({ label: name, at: this.W(l, at), radius, reach, action: 'vehicle', priority: -1, enabled: on, run: quit }));
      if (e.land) l.off.push(I.add({ label: name, at: this.W(l, [e.land[0] - e.door.n[0], e.land[1] - e.door.n[1]]), radius: 1.8, reach: { also: [this.W(l, e.land)] }, priority: -1, enabled: on, run: quit }));
    }
    for (const k of wireFilled(this, l) ? [] : plan.links) {
      const back = { kind: k.kind, at: plan.frame.toWorld(k.at[0], k.at[1]) }, offer = linkPrompts(plan, k, l.y, I);
      const ride = (i: number) => this.go(() => this.serial(() => (this.live === l ? this.travel(floors[i].level, { link: back }) : Promise.resolve())), k.kind === 'elevator' ? 'elevator_ding' : 'door_metal');
      const at = this.W(l, k.spot), radius = k.kind === 'elevator' ? 2 : 1.9;
      if (k.kind === 'elevator' && this.S.hud?.menu) {
        const items: MenuItem[] = servedOnly(floors.map((f, i) => {
          const home = R.units.find((u) => u.level === f.level);
          return { label: floorLabel(f), detail: i === plan.index ? 'You are here' : home ? this.ctx.data.homes?.find((h) => h.id === home.homeId)?.name : undefined, disabled: i === plan.index, run: () => ride(i) };
        }), liftStops(R.L, plan, k, R.units.length > 0 || this.homesIn.has(R.b.id))).reverse();
        l.off.push(offer({ label: 'Take elevator', at, radius, priority: 1, enabled: on, run: () => this.S.hud.menu('Elevator', items) }));
        continue;
      }
      const what = k.kind === 'ramp' ? 'ramp' : k.kind === 'elevator' ? 'elevator' : 'stairs';
      if (k.up) l.off.push(offer({ label: `Take ${what} up to ${floorLabel(floors[plan.index + 1])}`, at, radius, priority: 1, enabled: () => on() && !stairOpens(plan, k, true), run: () => ride(plan.index + 1) }));
      if (k.down) l.off.push(offer({ label: `Take ${what} down to ${floorLabel(floors[plan.index - 1])}`, at, radius, priority: 1, action: k.up ? 'vehicle' : 'interact', enabled: () => on() && !stairOpens(plan, k, false), run: () => ride(plan.index - 1) }));
    }
    for (const h of l.homes) l.off.push(I.add({ label: `Enter ${h.label}`, at: this.W(l, h.spot), radius: 2, priority: 1, enabled: () => on() && !!this.S.homes, run: () => void this.S.homes.goHome(h.id) }));
    if (!plan.exits.length && !plan.links.length) { const out = stairOut(plan, l.y, this.heroes.of(R.b.id), I); l.off.push(I.add({ label: 'Exit building', at: null, priority: -1, enabled: () => on() && !out(this.S.player.position), run: () => this.go(() => this.exit()) })); }
  }

  private populate(l: Live, npcs: Npc[]) {
    const peds = this.S.pedestrians, { plan, R } = l;
    if (!peds?.spawnNpc) return;
    const rnd = makeRng(this.ctx.config.seed ?? 1, `npc:${R.b.id}:${plan.floor.level}`);
    const origins = plan.starts().map((k) => plan.pt(Math.max(0, k))), max = this.low ? 6 : 14;
    const lean = (n: Npc) => Math.min(...origins.map((o) => dist([n.x, n.z], o))) - (plan.rooms[n.room].look?.set ? 25 : 0);
    const list = npcs.filter((n) => plan.rooms[n.room] && (n.role !== 'sit' || plan.items.some((it) => it.x === n.x && it.z === n.z))).sort((a, c) => lean(a) - lean(c));
    const open = plan.rooms.filter((r) => r.reached && r.area > 20 && (isCirculation(r.kind) || r.kind === 'lounge'));
    for (let i = 0; i < 40 && list.length < 4 && open.length; i++) {
      const r = open[i % open.length], q: Rect = r.box, x = q.x0 + rnd() * rw(q), z = q.z0 + rnd() * rd(q), k = plan.nearest(x, z, 3, (c) => plan.cellRoom[c] === r.i && !!plan.reach[c] && plan.roomy(c, 0.8));
      if (k >= 0) { const p = plan.pt(k); list.push({ x: p[0], z: p[1], yaw: this.outlook(plan, p), role: 'guest', room: r.i }); }
    }
    const busy = [...plan.exits.map((e) => e.spot), ...plan.exits.flatMap((e) => (e.land ? [e.land] : [])), ...plan.links.map((k) => k.spot), ...plan.links.map((k) => arrival(plan, k).at), ...l.keep, ...plan.doors.map((d) => d.at), ...(this.resuming ? [plan.frame.toLocal(...this.resuming.at)] : [])];
    const placed: XZ[] = [];
    const studenty = /academic|research|dorm|library|union|dining/.test(R.L.kind ?? R.b.kind);
    for (const n of list) {
      if (placed.length >= max) break;
      const p: XZ = [n.x, n.z];
      if (placed.some((q) => dist(p, q) < 1.2) || (n.role !== 'sit' && busy.some((q) => dist(p, q) < 1.6))) continue;
      const k = plan.rooms[n.room].kind, outfit = n.role === 'staff' ? 'staff' : k === 'gym' || k === 'fitness' ? 'athlete' : studenty ? 'student' : 'casual';
      const anim = n.role === 'sit' ? 'sit' : n.role === 'staff' ? 'idle' : rnd() < 0.35 ? 'phone' : 'idle';
      placed.push(p);
      l.off.push(peds.spawnNpc(this.W(l, p), n.yaw + plan.frame.angle, { indoor: true, anim, appearance: { seed: Math.floor(rnd() * 1e9), outfit, backpack: outfit === 'student' && n.role !== 'sit' && rnd() < 0.6 } }));
    }
  }

  room(id: string) { return (this.hero ? this.hero.room(id) : this.live?.rooms.get(id)) ?? null; }
  get clearance() { return this.hero ? null : clearanceOf(this.live); }
  unitRooms(unit: string) { return this.hero ? this.hero.unit(unit) : this.live?.info.rooms.filter((r) => r.room.unit === unit) ?? []; }
  freeSpot(at?: XZ, roomId?: string): Spot | null {
    if (this.hero) return this.hero.freeSpot(at, roomId);
    const l = this.live;
    if (this.walked && this.floor) {
      const w = this.walked, f = w.interior.floors?.find((q) => q?.level === this.floor!.level), p = this.S.player.position;
      const r = roomId !== undefined ? f?.rooms?.find((q) => q?.id === roomId && q.polygon?.[0]?.length) : undefined;
      if (roomId !== undefined && !r) return null;
      const s = r ? (at && inPoly(r.polygon, at[0], at[1]) ? [at[0], at[1]] as XZ : insideOf(r.polygon)) : pointOn(f, at ?? [p.x, p.z]);
      return s && { at: s, y: this.floor.floorY, yaw: w.inside.yaw };
    }
    if (!l) return null;
    const r = roomId !== undefined ? l.plan.rooms.find((q) => q.src.id === roomId) : undefined;
    if (roomId !== undefined && !r) return null;
    const p = this.S.player.position, q: XZ = at ? l.plan.frame.toLocal(at[0], at[1]) : r ? r.spot : l.plan.frame.toLocal(p.x, p.z);
    const s = r ? l.plan.spotNear(q[0], q[1], r.i, Math.max(rw(r.box), rd(r.box))) : l.plan.spotAt(q[0], q[1], 40);
    return s ? outOfShaft(l.plan, this.spot(l, s, this.outlook(l.plan, s)), arrival) : null;
  }
  setFurniture(id: string, items: FurnitureItem[] | null) {
    const l = this.live, r = l?.plan.rooms.find((q) => q.src.id === id);
    if (!l || !r || r.kind === 'reserved') return;
    const next = items ? givenItems(l.plan, r, items, l.opts).filter((it) => inPoly(r.poly, it.x, it.z)) : l.defaults.filter((it) => it.room === r.i);
    settle(l.plan, [...l.plan.items.filter((it) => it.room !== r.i), ...next], l.keep, false);
    l.built.rebuildFurniture();
    if (this.lib.match.size) {
      void this.serial(async () => {
        if (this.live !== l) return;
        await this.lib.use([...l.kit, ...modelsIn([...l.plan.items, ...l.defaults])]);
        if (this.live === l && next.some((it) => it.model && this.lib.broken.has(it.model))) l.built.rebuildFurniture();
      });
    }
    const info = l.rooms.get(id)!;
    info.furniture = this.list(l, r.i); info.spot = this.spot(l, r.spot, this.outlook(l.plan, r.spot));
  }
  createFurniture(kind: string, size?: [number, number, number]) {
    const g = new THREE.Group(), k = itemKind(kind), lent = this.lib.lend(this.lib.choose(k ?? CUSTOM, kind, {})?.key ?? '');
    g.name = kind;
    if (lent) {
      const d = lent.m.c.def.size, s = size ?? d, inner = new THREE.Group();
      inner.scale.set(s[0] / d[0], s[1] / d[1], s[2] / d[2]); g.add(inner);
      for (const p of lent.parts) { const m = new THREE.Mesh(p.geo, p.mat); m.applyMatrix4(p.m); inner.add(m); }
      return g;
    }
    const M = new Mesher(), key = k ?? 'crates', [w, h, d] = size ?? CATALOG[key].size;
    model(M, { kind: key, x: 0, y: 0, z: 0, yaw: 0, w, h, d, solid: false, tint: 0, room: 0 }, () => [0, 0, 1, 1]);
    this.surf.meshes(M, g, true);
    return g;
  }

  private roomUnder(l: Live) {
    const p = this.S.player.position, [x, z] = l.plan.frame.toLocal(p.x, p.z);
    return l.plan.roomAt(x, z);
  }
  private track() {
    const l = this.live, st = this.inside;
    if (!l || !st) return;
    followWayBack(l, this.S.player.position);
    const r = this.roomUnder(l);
    if (r < 0 || r === l.room) return;
    l.room = r; st.room = l.plan.rooms[r].src;
    this.ctx.events.emit('interior:room', st);
  }
  private cullNow(l: Live) {
    const c = this.ctx.camera.position, far = this.low ? 45 : 80;
    for (const t of l.built.tiles) t.g.visible = Math.hypot(t.x - c.x, t.z - c.z) - t.r < far;
  }
  late() { this.live?.built.update(); this.hero?.late(); }
  private reach = 0;
  private passBy: PassBy | null = null;
  private stream(p: V3) {
    if (this.transit) return;
    const v = this.S.player?.vehicle;
    let best: Hero | null = null, bd = v && Math.abs(v.speed) > 3 ? 0 : 12;
    this.passBy?.read();
    for (const t of this.shown.keys()) {
      const h = this.heroes.at(t.b.id, t.e), d = Math.hypot(t.at.x - p.x, t.at.z - p.z);
      if (h && !this.inside && d < bd && this.site.warms(h.spec, t, this.left) && !this.passBy?.passes(t)) { best = h; bd = d; }
    }
    for (const [id, h] of this.heroes) {
      if (h.broken && !this.inside && h.mend()) {
        this.forget(id); this.scanned = [Infinity, Infinity];
        for (const [t, off] of this.shown) if (t.b.id === id || this.heroes.get(t.b.id) === h) { off(); this.shown.delete(t); }
        if (this.ahead?.id === id) { this.ahead.drop = true; this.ahead = null; }
      }
      if (h === best) { if (this.memory?.mayPreload(h) !== false) h.preload(); continue; }
      if (!h.loading || h === this.hero || this.inside?.building.id === id) continue;
      if (this.inside || this.site.away(h.spec, p)) h.release();
    }
  }
  private shopRooms: ShopRooms | undefined;
  update(dt: number) {
    this.shopRooms?.update(dt);
    const p = this.S.player?.position;
    if (!p) return;
    this.stock?.update(dt, !this.inside && !this.fading && !this.transit);
    tickFloor(this, dt);
    this.memory?.update(dt);
    if (Math.hypot(p.x - this.scanned[0], p.z - this.scanned[1]) > 20) this.scan(p.x, p.z);
    if (!this.inside && !this.fading && (this.look -= dt) <= 0 && this.S.player.mode === 'foot') {
      this.look = 0.5;
      followDoors(this.ctx, this.shown, (x, z) => this.ground(x, z));
      this.site.raised.lift(this.shown.keys(), p);
      let near: Threshold | undefined, nd = 12;
      for (const t of this.shown.keys()) { const d = Math.hypot(t.at.x - p.x, doorY(t.e) === undefined ? 0 : t.at.y - p.y, t.at.z - p.z); if (d < nd) { nd = d; near = t; } }
      offerFronts(this.ctx, this);
      const aim = this.low || this.ctx.config.capture ? near : this.approach.pick(walkerOf(this.approach, this.S.player, this.ctx.time), this.shown.keys(), near, (t) => !this.heroOf(t.b.id) && !this.walkIns.has(t.b.id) && !this.homesIn.has(t.b.id) && t.b.id !== this.left && Math.abs((doorY(t.e) ?? p.y) - p.y) < 6);
      if (holdsFloor(this)) {   }
      else if (aim) { this.warm(aim.b.id, aim === near ? undefined : aim.e); if (aim === near && this.ahead?.id === aim.b.id) this.fore.near(); }
      else if (!this.transit && (this.ahead || this.left) && ![...this.shown.keys()].some((t) => this.site.same(t.b.id, this.ahead?.id ?? this.left) && Math.hypot(t.at.x - p.x, t.at.z - p.z) < 25)) {
        this.left = null;
        if (this.ahead) this.ahead.drop = true;
        this.fore.stop();
        this.ahead = null; void this.lib.use([]);
      }
    }
    if (this.heroes.size) (this.locked ??= new LockedDoors(this.ctx, { doors: this.doors, heroes: this.heroes, free: () => !this.inside && this.free() })).update(dt, p);
    if (this.heroes.size && (this.reach -= dt) <= 0) { this.stream(p); this.reach = this.passBy?.every ?? 0.5; }
    if (this.hero && !this.moving) this.hero.update(dt, p);
    if (!this.live || this.moving) return;
    const on = this.live;
    watchClimbs(on.plan, p, this.free() && !this.transit, (k, level) => this.go(() => this.serial(() => (this.live === on ? this.travel(level, { link: { kind: k.kind, at: on.plan.frame.toWorld(k.at[0], k.at[1]) } }) : Promise.resolve()))), on.R.L);
    this.track();
    swingDoors(this.live.plan, dt);
    if (!this.transit && !this.fading && !this.ctx.config.capture) { const l = this.live, u = l.R.units[0]; this.beyond.update(dt, l, p, u && l.R.L.floors.findIndex((f) => f.level === u.level)); }
    if ((this.cull -= dt) <= 0) { this.cull = 0.25; this.cullNow(this.live); }
  }
}

export type { Interiors };
let svc: Interiors, guard: Guard | undefined, walkIn: ReturnType<typeof startWalkIn> = null;
export default defineModule({
  name: 'interiors',
  order: 100,
  init(ctx) { ctx.services.interiors = svc = new Interiors(ctx); encloseFloors(ctx); hostIndoors(ctx, interiorsHost(ctx, svc)); },
  start(ctx) { startGround(ctx); svc.start(); guard = new Guard(ctx, svc); walkIn = startWalkIn(ctx, svc); },
  update(dt) { walkIn?.update(dt); svc.update(dt); },
  lateUpdate(dt) { svc.late(); svc.peek?.update(dt); guard?.tick(dt); },
});
