import { playBounds } from '../../cutover/build-bounds.ts';
import { occupied, startGuard } from './peaceful-impact/part.ts';
import { guardEvents, refuse, refuseRide, sparedKind } from './peaceful-impact/block.ts';
import { idleSigns } from './memcap/idle-signs.ts';
import { underfoot } from '../../core/paved-floors.ts';
import { inTransit } from '../../core/seamless/lock.ts';
import { streetFiller } from '../../core/seamless/tripflow-street.ts';
import * as THREE from 'three/webgpu';
import { waitLean } from '../characters/animseat/waiting.ts';
import { spawnGuard } from '../../core/spawn-guard.ts';
import { isDrivable, wrapAngle, yawForward, yawFromDir, type RoadHit } from '../../core/geo.ts';
import { GROUP, groups, RAPIER } from '../../core/physics.ts';
import type { Ctx } from '../../core/types.ts';
import { settle } from './nstuck/footing.ts';
import type { DamageOpts, LockOpts, SpawnOpts, SpawnSpotOpts, Vehicle, VehicleKind, VehiclesService } from './api.ts';
import { corralSlots, KIND_OF, roleOf, type Role } from './assets.ts';
import { pullOff, stepPulled } from './nbridge1/pulled.ts';
import { keepDark } from './nsound/ignition.ts';
import { garageCars, inGarage, openGarages, tendGarages } from './drive-garages/fleet.ts';
import { Strays } from './bugdrive/stray.ts';
import { headFirst } from './drive-lights/chain.ts';
import { buried, foundBuried } from './bugseat/buried.ts';
import { rehomeBike, rehomeSpot } from './nbike/rehome.ts';
import { roomy } from './cabinfit/room.ts';
import { plainDrivers } from './cabby-fleet/drivers.ts';
import { Chassis, createBody, idleControls, rearBox } from './chassis.ts';
import { Durability } from './durable/index.ts';
import { guard, mendGlass, spareGlass } from './wipeout/pane.ts';
import { Impacts } from './impact/index.ts';
import { switchOff } from './ncarin2/switchoff.ts';
import { tendSiren } from './drive-popin/leftsiren.ts';
import { RainLights } from './ngarage/rainlights.ts';
import { attend } from './nstuck/attend.ts';
import { feel, sway } from './handling/sway.ts';
import { towSpot } from './nstuck/tow.ts';
import { brakeLock } from './braking.ts';
import { offDeck } from './nstuck/rescue.ts';
import { isHub, visitorAt } from './sites.ts';
import { GlSkins } from './drive-pixels/gl-skins.ts';
import { tellJolt } from './ncam/jolt.ts';
import { Garage } from './garage.ts';
import { OwnFirst } from './popin/gaps-first.ts';
import { capVehicles } from './memcap/index.ts';
import { ashore } from './nwater/ashore.ts';
import { singleSpeed } from './ninput/motor.ts';
import { Sheltered } from './intrusion.ts';
import { WalkShare } from './hillclimb/ppwalkcars-share.ts';
import { clampIn, EDGE, extentX, extentZ, hold, inset, inward, NEAR_EDGE, TURN_BACK, waterDepth } from './limits.ts';
import type { Model } from './model.ts';
import { Displays } from './display.ts';
import { DetailGate } from './popin/detail-gate.ts';
import type { DisplaySpot } from './api.ts';
import { driverOf, noteDriver, onFoot } from './occupant.ts';
import { keptOf, sunk } from './kept.ts';
import { ParkingIndex, type Pose, type Spot } from './parking.ts';
import { crowds } from './spacing.ts';
import { keepOwnCar } from './ncarin1/owncar.ts';
import { held, openLot } from './njobs/held.ts';
import type { WorldArea } from './drive-hooks/api.ts';
import { Reserves, sight } from './drive-hooks/reserve.ts';
import { sheltered } from './ngarage/shelter.ts';
import { settleLoan } from './nheavy/berth.ts';
import { RoadLife } from './roadlife/index.ts';
import { crossing } from './drive/curbs.ts';
import { FuelCustomers } from './storefronts/fuel-customers.ts';
import { isOwnPassenger, mayBorrow, mayReenter } from '../../core/peaceful-borrow/borrow.ts';
import { droveAway, giveKeys, mayDrive, spawnSeated, theftAllowed } from './peaceful-entry/keys.ts';
import { borrowBegan, borrowBegin, borrowLeft, borrowMayNow } from './peaceful-entry/borrow.ts';
import { prepare } from './drive/feedback.ts';
import { afloat, level, riding, settleAll } from './nwater/settle.ts';
import { clearLodged } from './npark/lodged.ts';
import { turnAxles } from './nroad/axles.ts';
import { halfTrack, PAINTS, SPECS, SPORT_PAINTS, TRUCK_PAINTS } from './specs.ts';
import type { Pool } from './uses.ts';
import { Car, type Host } from './vehicle.ts';
import { siteGround, sited, sitedBike } from './readiness/siting.ts';
import { nameVeo, shareKit } from './veo/index.ts';
import { QUALITY, VehicleView } from './view.ts';
import { makeChassis, rideAfter, rideBefore, rideInput, rideOff } from './twowheel/index.ts';
import { tickRiders } from './riders-shared/punch.ts';
import { RiderGuard } from './peaceful-riders/guard.ts';
import { shielded } from './peaceful-riders/rules.ts';
import { spareRiders } from './peaceful-riders/crash.ts';
import './riders-shared/punch-parts.ts';
import { clearOfRails, offRails } from './rails.ts';
import { disabledText, firstDrive, flippedText, schemed } from './keys-drive/hints.ts';
import { rescueOf, rescueOffered } from './keys-drive/rescue.ts';
import { coverTheftOff } from './peaceful-cover/off.ts';

const early = (r: Role) => KIND_OF[r] === 'bus' || r === 'foodtruck' || r === 'moped';
const twoWheeled = (k: VehicleKind) => k === 'bike' || k === 'scooter';
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const UP = new THREE.Vector3(0, 1, 0), DOWN = { x: 0, y: -1, z: 0 };
const tm = new THREE.Matrix4(), tq = new THREE.Quaternion();
const tv = new THREE.Vector3(), tw = new THREE.Vector3(), eu = new THREE.Euler(0, 0, 0, 'YXZ');
const SOLID = GROUP.static | GROUP.prop | GROUP.vehicle;
const FAR = 40;
const spring = (x: number, v: number, to: number, w: number, dt: number) => v + ((to - x) * w * w - v * w * 1.1) * dt;
const SURFACE: Record<string, number> = { grass: 0.82, dirt: 0.8, gravel: 0.8, mulch: 0.75, sand: 0.65, snow: 0.6, water: 0.6 };

export class Fleet implements VehiclesService, Host {
  readonly all: Car[] = [];
  current: Car | null = null;
  private ctx: Ctx;
  private view: VehicleView;
  private garage: Garage;
  private garageT = 0;
  private envelope = new Map<Role, { w: number; l: number } | undefined>();
  private rng: () => number;
  private visitRng: () => number;
  private next = 1;
  private awake = new Set<Car>();
  private parking!: ParkingIndex;
  private parked = new Map<string, Car>();
  private taken = new Set<string>();
  private reserves: Reserves<Car>;
  private q: (typeof QUALITY)['high'];
  private scanT = 0; private parkT = 0; private parkX = 1e9; private parkZ = 1e9;
  private target: Car | null = null;
  private promptAt = new THREE.Vector3();
  private impacts = new Map<Car, { other: RAPIER.Collider; force: number }>();
  private hinted = false;
  private lastRecover = -9;
  private lastWarn = -9;
  private under: number[] = [];
  private lastBump = -9; private lastBoost = -9; private lastChirp = -9;
  private visitAt = 0;
  private timers: { at: number; fn: () => void }[] = [];
  private movers: Car[] = [];
  private populated = false;
  private starter: Car | null = null;
  private unmark: (() => void) | null = null;
  private life: RoadLife;
  private customers: FuelCustomers<Car> | null = null;
  private hits: Impacts;
  private strays: Strays | null = null;
  private durable: Durability;
  private shelter: Sheltered;

  constructor(ctx: Ctx) {
    this.ctx = ctx;
    guardEvents(ctx.events);
    startGuard(ctx, this);
    openLot(this, () => this.parked.values(), (v) => this.life.kept(v as Car));
    this.q = QUALITY[ctx.config.quality] ?? QUALITY.high;
    this.reserves = new Reserves<Car>(this, { parked: () => this.parked.values(), kept: (v) => this.life.kept(v), remove: (v) => this.remove(v), restream: () => { this.parkX = 1e9; }, seen: sight(ctx, this.q.radius), ground: (x, z) => this.groundY(x, z), radius: this.q.radius });
    this.rng = ctx.rng('vehicles'); this.visitRng = ctx.rng('visitors');
    this.view = new VehicleView(ctx);
    this.shelter = new Sheltered(ctx, this);
    this.garage = new Garage(ctx.assets, this.q.variants, this.q.detailMB, this.q.maxTex, (p) => this.view.release(p), () => this.arrived());
    this.garage.packs = true;
    ctx.physics.beforeStep.add((dt) => this.beforeStep(dt));
    this.garage.manage(this.view.pixels ?? GlSkins.open(ctx.renderer));
    if (!ctx.config.capture) this.garage.walkShare = WalkShare.of(ctx.assets, this.q, ctx.camera, (m) => !!this.view.displays?.holds(m));
    ctx.physics.afterStep.add((dt) => this.afterStep(dt));
    if (!ctx.config.capture) this.garage.gate = new DetailGate(this.q.lod[0], (m) => !!this.view.displays?.holds(m));
    this.crash = spareRiders(ctx, this.crash.bind(this));
    ctx.physics.onImpact((a, b, force) => { this.impact(a, b, force); this.impact(b, a, force); });
    this.hits = new Impacts(ctx, (v) => {
      this.wake(v);
      if (v.spot) { this.taken.add(v.spot); this.parked.delete(v.spot); v.spot = null; v.used = true; v.leftAt = ctx.time; }
    });
    this.durable = new Durability(ctx.physics, (v, loss) => this.life.hurt(v, loss), ctx.events);
    this.life = new RoadLife(ctx, this, { parking: () => this.parking, envelope: (k) => this.garage.envelope(k) });
  }

  load() { const [x, z] = this.ctx.data.manifest?.spawn?.at ?? [0, 0]; return this.garage.boot(x, z); }

  private arrived() {
    for (const v of this.all) {
      const w = v.waiting;
      if (!w) continue;
      if (w.id && this.garage.awaiting(w.id)) continue;
      let asked = w.id ? this.garage.want(v.kind, w.id) : null;
      let model = asked && asked !== true ? asked : this.garage.pick(w.role, w.r, w.pool);
      if (!asked && this.garage.pending(w.role)) continue;
      const other = !asked && w.room ? roomy(this.garage, this.ctx.assets.entries.values(), v.kind, w.room, model, false, w.r) : undefined;
      if (other) {
        asked = this.garage.want(v.kind, other);
        if (asked === true) { w.id = other; continue; }
        if (asked) model = asked;
      }
      v.waiting = null;
      if (model === v.model) continue;
      const had = !!v.body, awake = !!v.chassis;
      this.dropBody(v); this.view.drop(v);
      v.dress(model, w.color ?? this.paint(v.kind, model, w.r));
      nameVeo(v);
      if (!awake) this.orient(v, true);
      if (awake) this.wake(v); else if (had) this.addBody(v);
      if (v.kinematic && v.body) this.movers.push(v);
    }
    this.parkX = 1e9;
  }

  start() {
    const { ctx } = this, S = ctx.services;
    const W = S.world, N = S.nature;
    this.parking = new ParkingIndex(ctx.data, ctx.geo, (n) => ctx.rng(n), {
      rails: W?.railClearance,
      parkingStalls: (W?.gridStalls ?? W?.parkingStalls)?.bind(W), paintedStalls: W?.gridStalls && W.parkingStalls?.bind(W), propsNear: W?.propsNear?.bind(W),
      walkways: W?.walkways, groundY: W?.groundY?.bind(W), surfaceAt: W?.surfaceAt?.bind(W), treesNear: N?.treesNear?.bind(N),
      sizeOf: (k) => { if (!this.envelope.has(k)) this.envelope.set(k, this.garage.envelope(k)); return this.envelope.get(k); },
      has: (r) => (early(r) ? this.garage.has(r) : this.garage.sets.has(r)),
      share: (['bike', 'scooter'] as const).filter((k) => this.garage.hasShared(k)),
      corral: corralSlots(ctx.assets.entries.values()),
      kept: keptOf(S),
      budget: this.q.bikes,
    });
    ctx.interactions.add({
      action: 'vehicle', at: this.promptAt, radius: 6, reach: false,
      label: () => (this.target ? this.life.label(this.target) : ''),
      enabled: () => !!this.target?.alive && S.player.mode === 'foot' && mayDrive(this.target),
      run: () => { if (this.target) this.life.board(this.target); },
    });
    ctx.interactions.add({ action: 'vehicle', at: null, label: () => (this.current && this.life.exitLabel(this.current)) ?? (this.current?.spec.two ? 'Get off' : 'Exit vehicle'), enabled: () => !!this.current && S.player.mode === 'drive', run: () => this.life.leave() });
    if (!ctx.config.capture) this.garage.first = new OwnFirst(() => this.current ?? (ctx.services.player?.vehicle as Car | null | undefined));
    openGarages(ctx, this, this.parked, this.taken, this.garage, this.life, (...a) => this.make(...a), this.q.radius);
    this.life.start();
    if (!ctx.config.capture) capVehicles(ctx, { all: this.all, current: () => this.current, starter: () => this.starter }, this.garage, this.view, this.q.lod);
    keepOwnCar(ctx, this.all, this.promptAt, () => this.target, (v) => this.life.label(v), (v) => this.life.board(v));
    this.customers = new FuelCustomers(ctx, this.parked, (v, a, why, line) => this.life.people.adopt(v, a, why, line));
    ctx.events.on('player:teleport', () => { this.parkT = 0; this.scanT = 0; });
    const fleet = this;
    streetFiller(ctx, {
      downloads: true,
      get filling() { const p = ctx.services.player.position; return fleet.parkT <= 0 || Math.hypot(p.x - fleet.parkX, p.z - fleet.parkZ) >= 15 || !fleet.parkingReady(p.x, p.z, 40); },
      hurry(ms) { if (ms) fleet.parkT = fleet.scanT = 0; },
    });
    ctx.services.spareGlass = { ...spareGlass, throwing: (v) => this.durable.throwing(v as Car), holding: (v) => this.hits.heaves.dragOn(v) }; ctx.events.on('vehicle:repaired', (e) => mendGlass(e.vehicle));
    ctx.events.on('player:died', () => this.exit());
    ctx.events.on('traffic:handover', (e) => { const v = e.vehicle as Car; if (v.signalled) { v.indicator = null; v.signalled = false; } });
  }

  private populate() {
    this.populated = true;
    const { player: p, hud } = this.ctx.services, { x, z } = p.position;
    this.ctx.physics.world.step();
    const keep = (kind: VehicleKind, at: Pose, o: SpawnOpts = {}) => {
      const v = this.spawn(kind, at.x, at.z, at.yaw, o) as Car;
      v.used = true; v.leftAt = Infinity;
      giveKeys(v);
      return v;
    };
    const own = this.garage.takeOwn(), kind = own?.kind ?? 'sports';
    const ground = siteGround(this.ctx.services.world, this.ctx.geo);
    const car = sited(ground, SPECS[kind], (cx, cz, yaw) => this.free(cx, cz, yaw, 1.1, 2.6) && !this.near(cx, cz, 5).length, (free) => this.parking.starter(kind, x, z, free));
    if (car) this.starter = keep(kind, car, { color: '#e2571e', ...(own && { modelId: own.id }) });
    if (!car || Math.hypot(car.x - x, car.z - z) > FAR) {
      const [fx, fz] = yawForward(p.yaw);
      const bike = sitedBike(ground, SPECS.bike, (bx, bz, yaw) => this.standable(bx, bz, yaw, 0.6, 1.4), (free) => this.parking.ride(x, z, p.yaw, car ?? { x: x + fx * 50, z: z + fz * 50, yaw: p.yaw }, free));
      if (bike) keep('bike', bike);
      const name = kind === 'sports' ? 'Sports car' : 'Your car';
      if (car && hud) this.unmark = hud.addMarker({ id: 'vehicles:starter', at: [car.x, car.z], kind: 'car', icon: 'car', color: '#e2571e', label: car.street ? `${name} on ${car.street}` : name });
    }
    this.garage.moveTo(x, z);
    this.stream(true);
    this.scan();
    this.garage.pump();
  }


  display(spots: DisplaySpot[], seen?: (i: number) => boolean) {
    return (this.view.displays ??= new Displays(this.ctx, this.garage, this.view.lender(), (k, m, r) => this.paint(k, m, r))).show(spots, seen);
  }
  get offered() { return this.life.target; }
  status(v: Vehicle) { return this.life.status(v); }
  setLocked(v: Vehicle, on: boolean, o?: LockOpts) { this.life.setLocked(v, on, o); }
  holdDriver(v: Vehicle, why: string | null) { this.life.holdDriver(v, why); guard(v, { held: why }); }
  repair(v: Vehicle, health?: number) { this.life.repair(v, health); }
  setDamageRules(v: Vehicle, r: DamageOpts | null) { this.life.setDamageRules(v, r); guard(v, { rules: r }); }
  models(k: VehicleKind) { return SPECS[k] ? this.life.lineup.of(k) : []; }
  loadModel(k: VehicleKind, id: string) { return this.garage.preload(k, id); }
  findSpawnSpot(k: VehicleKind, x: number, z: number, o?: SpawnSpotOpts) { return this.life.findSpawnSpot(k, x, z, o); }
  canSpawn(k: VehicleKind, x: number, z: number, yaw: number, y?: number) {
    const s = SPECS[k] ?? SPECS.sedan;
    return clearOfRails(this.ctx.services.world?.railClearance, x, z, yaw, s.w, s.l, y ?? this.groundY(x, z, this.ctx.geo.height(x, z)));
  }

  readonly share = shareKit({
    has: (k) => this.garage.hasShared(k),
    make: (k, x, z, yaw, o) => {
      const v = this.settle(this.make(k, x, z, yaw, o, this.rng, k, 'shared'));
      if (this.focusDist(x, z) < 90) this.addBody(v);
      return v;
    },
    ride: (x, z, yaw) => {
      const [fx, fz] = yawForward(yaw);
      return sitedBike(siteGround(this.ctx.services.world, this.ctx.geo), SPECS.bike, (bx, bz, by) => this.standable(bx, bz, by, 0.5, 1.1), (free) => this.parking?.ride(x, z, yaw, { x: x + fx * 50, z: z + fz * 50, yaw }, free) ?? null);
    },
  });

  spawn(kind: VehicleKind, x: number, z: number, yaw: number, o: SpawnOpts = {}): Vehicle {
    if (!SPECS[kind]) kind = 'sedan';
    const v = this.settle(this.make(kind, x, z, yaw, o, this.rng));
    if (o.owner === 'activities' && o.y === undefined && settleLoan(this.ctx, v, this.all, (k) => this.garage.envelope(k), (px, pz, y) => this.groundY(px, pz, y))) { this.orient(v, true); v.cur.copy(v.position); v.prev.copy(v.position); v.curQ.copy(v.object.quaternion); v.prevQ.copy(v.curQ); this.settle(v); }
    if (!v.kinematic && v.driver === 'ai') this.wake(v);
    else if (this.focusDist(v.position.x, v.position.z) < 90) this.addBody(v);
    if (o.driver === 'player') { spawnSeated(v); this.enter(v); }
    return v;
  }

  visitingBus(x: number, z: number, yaw: number, major: boolean, o: SpawnOpts = {}): Vehicle | null {
    const { ctx } = this;
    if (!this.parking || ctx.time < this.visitAt || !(this.garage.sets.has('coach') || this.garage.sets.has('school'))) return null;
    const sites = this.parking.busSites(), pick = visitorAt(sites, x, z, major, ctx.services.env?.time ?? 12, this.visitRng(), this.visitRng());
    if (!pick || !this.garage.sets.has(pick.role)) return null;
    if (!this.canSpawn('bus', x, z, yaw, o.y)) return null;
    const v = this.settle(this.make('bus', x, z, yaw, o, this.rng, pick.role)), sign = pick.hub ? sites.find(isHub)?.signs?.[0] : undefined;
    this.dressSign(v, sign);
    this.visitAt = ctx.time + 90;
    return v;
  }

  private dressSign(v: Car, sign: string | undefined) {
    const found = sign && v.model.sign?.presets?.find((q) => q.text.toUpperCase() === sign);
    if (found) v.label = found.text;
  }

  private paint(kind: VehicleKind, model: Model, r: number) {
    const own = model.palette?.length ? model.palette : null;
    const pal = own ?? (kind === 'sports' ? SPORT_PAINTS : kind === 'truck' || kind === 'van' ? TRUCK_PAINTS : PAINTS);
    return (own ? undefined : model.spec.color) ?? pal[Math.floor(r * 104729) % pal.length];
  }

  private settle(v: Car) {
    const q = v.kinematic ? null : this.offTracks(v, v.position.x, v.position.y, v.position.z, v.yaw);
    if (q) this.put(v, q.x, q.y, q.z, q.yaw, 0);
    return v;
  }
  private offTracks(v: Car, x: number, y: number, z: number, yaw: number) {
    const { services, geo } = this.ctx, rails = services.world?.railClearance;
    return !rails || !Number.isFinite(x + z) || clearOfRails(rails, x, z, yaw, v.spec.w, v.spec.l, y) ? null : offRails(rails, this.life.ground, (px, pz) => geo.height(px, pz), v.spec, x, z, yaw, v);
  }

  private make(kind: VehicleKind, x: number, z: number, yaw: number, o: SpawnOpts, rng: () => number, role: Role = roleOf(kind, o.body), pool?: Pool) {
    const s = SPECS[kind], r = rng();
    let id = o.modelId, asked = id ? this.garage.want(kind, id) : null;
    if (o.room && !asked) { id = roomy(this.garage, this.ctx.assets.entries.values(), kind, o.room, this.garage.pick(role, r, pool), this.garage.pending(role), r); asked = id ? this.garage.want(kind, id) : null; }
    const model = asked && asked !== true ? asked : this.garage.pick(role, r, pool);
    const color = o.color ?? this.paint(kind, model, r);
    const v = new Car(this, this.next++, kind, model, color, o, kind === 'sports' || s.emergency || s.two ? 0.1 : rng() * 0.5);
    if (asked === true) v.waiting = { role, r, pool, color: o.color, since: this.ctx.time, id, room: o.room };
    else if (!asked && this.garage.pending(role)) { v.waiting = { role, r, pool, color: o.color, since: this.ctx.time, room: o.room }; this.garage.pump(role); }
    v.position.set(x, o.y ?? this.groundY(x, z, this.ctx.geo.height(x, z)), z);
    v.yaw = v.lastYaw = wrapAngle(yaw || 0);
    this.orient(v, true);
    v.cur.copy(v.position); v.prev.copy(v.position); v.curQ.copy(v.object.quaternion); v.prevQ.copy(v.curQ);
    this.view.root.add(v.object); this.shelter.arrived(v);
    this.all.push(v);
    if (kind === 'taxi') plainDrivers(this.ctx.services.characters);
    nameVeo(v);
    return v;
  }

  remove(veh: Vehicle) {
    const v = veh as Car;
    if (!v?.alive) return;
    if (v === this.current) this.exit();
    if (v === this.starter) { this.unmark?.(); this.unmark = null; this.starter = null; }
    v.alive = false; this.life.forget(v);
    this.dropBody(v);
    this.view.drop(v);
    idleSigns.release(v.sign);
    v.object.removeFromParent();
    if (v.spot) this.parked.delete(v.spot);
    if (this.target === v) this.target = null;
    const i = this.all.indexOf(v);
    if (i >= 0) this.all.splice(i, 1);
  }

  reserve(area: WorldArea) { return this.reserves.reserve(area); }
  parkingReady(x: number, z: number, r?: number) { return this.reserves.ready(x, z, r); }

  unpark(v: Car) { if (v.spot) { this.taken.add(v.spot); this.parked.delete(v.spot); v.spot = null; } }
  vacate(spot: string) {
    this.taken.add(spot);
    const v = this.parked.get(spot);
    if (v && !this.life.kept(v) && v.driver === 'none' && mayBorrow(v)) this.remove(v);
  }

  near(x: number, z: number, r: number): Vehicle[] {
    const out: Vehicle[] = [], r2 = r * r;
    for (const v of this.all) { const dx = v.position.x - x, dz = v.position.z - z; if (dx * dx + dz * dz <= r2) out.push(v); }
    return out;
  }

  mayReenter(v: Vehicle) { return mayReenter(v); }
  isOwnPassenger(v: Vehicle, who: object) { return isOwnPassenger(v, who); }

  enter(veh: Vehicle): boolean { if (veh && !mayDrive(veh as Car, true)) return false;
    const v = veh as Car, S = this.ctx.services;
    if (!v?.alive || this.current || !S.player || S.player.mode !== 'foot' || shielded(v) || !borrowMayNow(v)) return false;
    this.shelter.show(v);
    const borrowing = borrowBegin(v);
    const stolen = v.driver === 'ai' && theftAllowed();
    droveAway(v);
    this.life.taking(v);
    if (stolen) { noteDriver(S.characters, v); pullOff(this.ctx, v, () => this.eject(v)); }
    v.driver = 'player'; v.kinematic = false; v.used = true; v.indicator = null; v.lightsManual = false;
    if (v.spot) { this.taken.add(v.spot); this.parked.delete(v.spot); v.spot = null; }
    Object.assign(v.ctl, idleControls());
    this.wake(v);
    this.view.drop(v);
    this.current = v; this.target = null;
    this.under.length = 0;
    if (v === this.starter) { this.unmark?.(); this.unmark = null; }
    S.player.attach(v, 'drive');
    if (!this.hinted && !v.spec.two) { this.hinted = true; S.hud?.toast(schemed(this.ctx.input) ? firstDrive(this.ctx.input, v) : `Space: handbrake turn · Shift: boost · H: ${v.spec.emergency ? 'siren' : 'horn'} · L: lights · U: reset`, 5); }
    borrowBegan(borrowing);
    this.life.entered(v, stolen);
    this.ctx.events.emit('vehicle:enter', { vehicle: v, stolen });
    return true;
  }

  exit() {
    const v = this.current, S = this.ctx.services;
    if (!v) return;
    this.current = null;
    v.driver = 'none'; v.leftAt = this.ctx.time; v.idle = 0;
    switchOff(this.ctx, v);
    Object.assign(v.ctl, idleControls());
    this.view.drop(v);
    if (S.player.vehicle === v) rideOff(this, v, () => S.player.attach(null));
    borrowLeft(v);
    this.ctx.events.emit('vehicle:exit', { vehicle: v });
  }

  private eject(v: Car) {
    if (coverTheftOff()) return;
    const S = this.ctx.services;
    if (!S.pedestrians || v.kind === 'police' || this.life.eject(v)) return;
    const ex = v.model.exit, side = ex ? Math.sign(ex[0]) || -1 : -1;
    const at = this.local(v, side * Math.max(v.spec.w / 2 + 0.9, ex ? Math.abs(ex[0]) + 0.3 : 0), 0, (ex ? ex[2] : v.seat.z) + 1.2);
    at.y = this.groundY(at.x, at.z, v.position.y);
    const off = S.pedestrians.spawnNpc({ x: at.x, y: at.y, z: at.z }, v.yaw + (side * Math.PI) / 2, { ...onFoot(driverOf(S.characters, v)), anim: 'cower' });
    this.timers.push({ at: this.ctx.time + 6, fn: off });
  }

  honk(v: Car) {
    if (!v.alive) return;
    this.ctx.events.emit('vehicle:horn', { vehicle: v });
  }

  recover(v: Car) {
    if (!v.alive) return;
    const b = v === this.current ? playBounds(this.ctx.data.manifest.bounds) : this.ctx.data.manifest.bounds, geo = this.ctx.geo;
    let { x, z } = v.position, yaw = v.yaw, near = v.position.y + v.sunk;
    const freed = !!v.spec.two && schemed(this.ctx.input) && rescueOf(this).wedged(v);
    const again = this.ctx.time - this.lastRecover < 4 || this.life.wedged(v) || freed;
    if (v === this.current) this.lastRecover = this.ctx.time;
    const hw = v.spec.w / 2, hl = v.spec.l / 2, m = Math.max(hw, hl) + EDGE;
    const lost = !Number.isFinite(x + z + near) || inset(b, x, z) < 0 || near < geo.height(x, z) - 5;
    const stranded = lost || v.flooded || this.wet(x, z, near);
    if (lost) {
      if (!Number.isFinite(x + z)) [x, z] = v.safe ? [v.safe.x, v.safe.z] : this.ctx.data.manifest.spawn?.at ?? [0, 0];
      [x, z] = clampIn(b, x, z, NEAR_EDGE);
      near = geo.height(x, z);
    }
    yaw = inward(b, x, z, Number.isFinite(yaw) ? yaw : 0);
    const guard = spawnGuard(this.ctx);
    const wet = (px: number, pz: number) => this.wet(px, pz, Math.max(near, geo.height(px, pz)));
    let ok = (px: number, pz: number, a: number) => inset(b, px, pz) >= m - 1 && !wet(px, pz) && !(stranded && (wet(px + hl, pz) || wet(px - hl, pz) || wet(px, pz + hl) || wet(px, pz - hl))) && this.free(px, pz, a, hw, hl, v) && !guard.inside(px, Math.max(near, geo.height(px, pz)), pz);

    if (v === this.current && !stranded) { const d = offDeck(this.ctx, v, x, near, z, yaw, m - 1, again, ok); if (d.stay) { this.teleport(v, d.stay.x, d.stay.y + 0.3, d.stay.z, yaw, 0); v.flipped = 0; return; } ok = d.ok; }
    if (again || stranded || !ok(x, z, yaw)) {
      const [sx, sz] = clampIn(b, x, z, NEAR_EDGE), safe = v.safe;
      let spot: { x: number; z: number; yaw: number } | null = null;
      const toRoad = (cx: number, cz: number, r: number) => {
        for (const h of geo.roadsNear(cx, cz, r, (q) => isDrivable(q) && !q.tunnel && !(q.bridge && lost)).slice(0, 6)) {
          const q = this.onRoad(h, yaw, (px, pz, a) => inset(b, px, pz) >= NEAR_EDGE / 2 && ok(px, pz, a));
          if (q) return q;
        }
        return null;
      };
      if ((stranded || freed) && !lost && (!again || freed) && v.spec.two) spot = ashore(this.life.ground, geo, x, z, yaw, near, { hw, hl }, ok);
      if (!spot && (again || stranded || geo.buildingAt(x, z)) || !clearOfRails(this.ctx.services.world?.railClearance, x, z, yaw, hw * 2, hl * 2)) spot = (v === this.current && !v.spec.two && !lost ? towSpot(geo, b, sx, sz, stranded ? 300 : 150, yaw, ok) : null) ?? toRoad(sx, sz, stranded ? 300 : 150);
      for (let r = 2; !spot && r < 30; r += 2) for (let i = 0; i < 12 && !spot; i++) {
        const px = x + Math.cos(i * 0.5236) * r, pz = z + Math.sin(i * 0.5236) * r;
        if (ok(px, pz, yaw)) spot = { x: px, z: pz, yaw };
      }
      if (!spot && safe && ok(safe.x, safe.z, safe.yaw)) { spot = safe; near = safe.y; }
      if (!spot && stranded) { const q = this.parking?.starter(v.kind, sx, sz, (cx, cz, a) => ok(cx, cz, a)); if (q) spot = { ...q, yaw: inward(b, q.x, q.z, q.yaw) }; }
      if (spot) ({ x, z, yaw } = spot);
      else [x, z] = clampIn(b, x, z, m);
    }
    if (v === this.current && !again && !stranded && !geo.buildingAt(v.position.x, v.position.z)) [x, z] = settle(this.ctx, v, x, z, yaw, near, ok);
    const g = this.groundY(x, z, near), y = Math.max(g, this.surface(x, z, g)), q = this.offTracks(v, x, y, z, yaw);
    if (q) this.put(v, q.x, q.y + 0.3, q.z, q.yaw, 0); else this.put(v, x, y + 0.3, z, yaw, 0);
    v.flipped = 0;
  }

  private onRoad(h: RoadHit, yaw: number, ok: (x: number, z: number, yaw: number) => boolean) {
    const b = this.ctx.data.manifest.bounds, ahead = yawFromDir(h.dx, h.dz);
    const want = inward(b, h.x, h.z, Math.abs(wrapAngle(ahead - yaw)) > Math.PI / 2 ? wrapAngle(ahead + Math.PI) : ahead);
    const edge = inset(b, h.x, h.z) < TURN_BACK;
    const f = (!h.road.oneway || edge) && Math.abs(wrapAngle(ahead - want)) > Math.PI / 2 ? -1 : 1;
    const a = yawFromDir(h.dx * f, h.dz * f), off = h.road.oneway ? 0 : h.road.width / 4;
    for (const t of [0, 8, -8, 16, -16, 24, -24]) {
      const px = h.x + h.dx * t - h.dz * off * f, pz = h.z + h.dz * t + h.dx * off * f;
      if (Math.abs(t) > 16 && !this.ctx.geo.nearestRoad(px, pz, Math.max(4, h.road.width / 2))) continue;
      if (ok(px, pz, a)) return { x: px, z: pz, yaw: a };
    }
    return null;
  }

  private contain(v: Car) {
    const b = v === this.current || v.driver === 'player' ? playBounds(this.ctx.data.manifest.bounds) : this.ctx.data.manifest.bounds, c = v.chassis!, body = v.body!, p = v.cur;
    tv.set(0, 0, -1).applyQuaternion(v.curQ);
    const ex = extentX(tv.x, tv.z, v.spec.w / 2, v.spec.l / 2), ez = extentZ(tv.x, tv.z, v.spec.w / 2, v.spec.l / 2);
    const x0 = b.minX + ex + EDGE, x1 = b.maxX - ex - EDGE, z0 = b.minZ + ez + EDGE, z1 = b.maxZ - ez - EDGE;
    const vel = c.preVel, vx = hold(p.x, vel.x, x0, x1), vz = hold(p.z, vel.z, z0, z1);
    if (vx !== vel.x || vz !== vel.z) {
      const out = Math.hypot(vx - vel.x, vz - vel.z);
      vel.x = vx; vel.z = vz;
      body.setLinvel(vel, false);
      if (v === this.current && out > 0.05 && this.ctx.services.player.mode === 'drive' && v.ctl.throttle) this.warn('Edge of the map. Turn back.');
    }
    const x = clamp(p.x, x0, x1), z = clamp(p.z, z0, z1);
    if (x === p.x && z === p.z) return;
    if (Math.hypot(x - p.x, z - p.z) > 5) { this.recover(v); return; }
    p.x = x; p.z = z;
    body.setTranslation(p, false);
  }

  private warn(text: string) {
    if (this.ctx.time - this.lastWarn < 6) return;
    this.lastWarn = this.ctx.time;
    this.ctx.services.hud?.toast(text, 5);
  }

  private tellDisabled(v: Car, now = false) {
    if (now) this.lastWarn = -9;
    if (schemed(this.ctx.input)) { this.warn(disabledText(v.health <= 0, !!v.spec.two)); return; }
    this.warn(v.health <= 0 ? 'Vehicle wrecked. Press F to get out.' : v.spec.two ? 'Too deep to ride. Press U to get back to shore.' : 'Engine flooded. Press U to tow it out, or press F to get out.');
  }

  private wet(x: number, z: number, y = this.ctx.geo.height(x, z)) { return this.ctx.services.world?.surfaceAt(x, z, y) === 'water'; }

  private wade(v: Car, c: Chassis, dt: number) {
    const S = this.ctx.services, s = v.spec;
    if ((v.surfT -= dt) <= 0) {
      const { x, y, z } = v.cur, k = underfoot(S, S.world?.surfaceAt(x, z, y) ?? '', x, y, z), was = v.depth;
      v.surf = SURFACE[k] ?? 1;
      const top = k === 'water' ? this.groundY(x, z, y) : y;
      const sp = Math.abs(c.speed);
      v.depth = k === 'water' && y - top < 1 ? waterDepth((px, pz) => this.wet(px, pz), x, z, this.ctx.data.areas) : 0;
      v.surfT = v.depth || sp > 8 ? 0.15 : 0.3;
      if (!was && v.depth && sp > 3 && this.focusDist(x, z) < 80) {
        const f = clamp(sp / 20, 0.2, 1);
        S.fx?.burst('splash', { x, y: top + 0.2, z }, { count: Math.round((s.two ? 8 : 16) + f * 30), scale: (s.two ? 1 : 2) + f * 2, radius: s.w / 2, velocity: c.preVel.clone().multiplyScalar(0.4) });
        S.audio?.play('splash_big', { at: { x, y: top, z }, volume: 0.4 + f * 0.8, pitch: s.two ? 1.2 : 0.85 });
        if (v === this.current) S.player.shake(0.1 + f * 0.4);
        if (!s.two && v.health > 0) v.health = Math.max(1, v.health - Math.max(0, sp - 12) * 1.2 * s.tough);
      }
    }
    c.water += (v.depth - c.water) * Math.min(1, dt * 5);
    if (!v.depth && c.water < 0.02) c.water = 0;
    if (v.depth >= 1) v.soaked += dt; else if (v.depth < 0.5) v.soaked = Math.max(0, v.soaked - dt);
    if (!v.flooded && v.soaked > 2) {
      v.flooded = true; v.siren = false;
      if (!s.two && v.health > 15) v.health = Math.max(15, v.health - 20);
      if (v === this.current && v.health > 0) this.tellDisabled(v, true);
    }
    const deep = Math.max(0, 1.3 * v.depth * v.depth + (v.flooded ? 0.3 : 0)) * (s.two ? 0.5 : 1);
    const above = v.depth ? Math.max(0, this.groundY(v.cur.x, v.cur.z, v.cur.y) - v.cur.y) : 0;
    const want = clamp(Math.min(deep, s.h * 0.6) - above, 0, 0.7);
    if (afloat(v, above)) return;
    v.sunk += (riding(v, want) - v.sunk) * Math.min(1, dt * 1.5);
    if (!want && v.sunk < 0.005) v.sunk = 0;
  }


  private groundY(x: number, z: number, near?: number) {
    const y = this.ctx.services.world?.groundY(x, z, near);
    return y !== undefined && Number.isFinite(y) ? y : this.ctx.geo.height(x, z);
  }
  private surface(x: number, z: number, y: number) {
    const hit = this.ctx.physics.raycast({ x, y: y + 1.5, z }, DOWN, 4, GROUP.ground | GROUP.static);
    return hit ? hit.point.y : y;
  }
  private focusDist(x: number, z: number) {
    const f = this.ctx.services.player?.position ?? this.ctx.chunks.focus;
    return Math.hypot(f.x - x, f.z - z);
  }
  private standable(x: number, z: number, yaw: number, hw: number, hl: number) { return this.free(x, z, yaw, hw, hl) && !sunk(this.ctx.physics, x, this.groundY(x, z), z, yaw); }
  private free(x: number, z: number, yaw: number, hw: number, hl: number, self?: Car) {
    if (this.ctx.geo.buildingAt(x, z)) return sheltered(this.ctx, self, x, this.groundY(x, z), z, yaw, hw, hl);
    const y = this.groundY(x, z);
    if (!clearOfRails(this.ctx.services.world?.railClearance, x, z, yaw, hw * 2, hl * 2, y)) return false;
    const hit = this.ctx.physics.world.intersectionWithShape({ x, y: y + 1.1, z }, { x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) }, new RAPIER.Cuboid(hw, 0.6, hl), RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, groups(GROUP.all, SOLID), undefined, self?.body ?? undefined);
    return !hit;
  }
  private local(v: Car, x: number, y: number, z: number) { return tv.set(x, y, z).applyQuaternion(v.object.quaternion).add(v.position); }

  private orient(v: Car, sample: boolean) {
    if (sample) {
      const [fx, fz] = yawForward(v.yaw), A = v.spec.axles, d = Math.max(0.6, (A[1] - A[0]) / 2), c = v.trailer ? -(A[0] + A[1]) / 2 : 0;
      const { y } = v.position, x = v.position.x + fx * c, z = v.position.z + fz * c;
      const dy = this.groundY(x + fx * d, z + fz * d, y) - this.groundY(x - fx * d, z - fz * d, y);
      v.tilt = Math.abs(dy) < d ? Math.atan2(dy, 2 * d) : 0;
    }
    v.object.quaternion.setFromEuler(eu.set(v.tilt, v.yaw, 0));
  }

  private addBody(v: Car, dynamic = false) {
    if (v.body) return v.body;
    level(v);
    v.body = createBody(this.ctx.physics, v.spec, v.position, v.object.quaternion, dynamic, { kind: 'vehicle', id: String(v.id), ref: v });
    if (v.sunk) v.body.setTranslation(tv.copy(v.position).setY(v.position.y + v.sunk), false);
    v.snap = true;
    if (v.trailer) { v.bent = NaN; this.drag(v, true); }
    if (v.sheltered) v.body.setEnabled(false);
    return v.body;
  }

  private drag(v: Car, collide: boolean) {
    const T = v.trailer!, p = v.chassis ? v.cur : v.position;
    let yaw = v.yaw;
    if (v.chassis) { tv.set(0, 0, -1).applyQuaternion(v.curQ); yaw = yawFromDir(tv.x, tv.z); }
    T.follow(p.x, p.z, yaw);
    if (!collide || !v.body || Math.abs(T.bend - v.bent) < 0.01) return;
    v.bent = T.bend;
    const col = v.body.collider(1), tilt = T.tilt;
    T.tilt = 0; T.matrix(tm); T.tilt = tilt;
    col.setTranslationWrtParent(tv.set(0, col.translationWrtParent()!.y, rearBox(v.spec).z).applyMatrix4(tm));
    col.setRotationWrtParent(tq.setFromRotationMatrix(tm));
  }
  private dropBody(v: Car) {
    v.chassis?.dispose(); v.chassis = null;
    this.awake.delete(v); this.impacts.delete(v);
    if (v.body) this.ctx.physics.removeBody(v.body);
    v.body = null;
  }

  wake(v: Car) {
    if (v.chassis || !v.alive) return;
    v.position.y += v.sunk; level(v);
    const y = Math.max(v.position.y, this.surface(v.position.x, v.position.z, v.position.y));
    v.position.y = y + 0.03;
    v.cur.copy(v.position); v.curQ.copy(v.object.quaternion);
    const b = this.addBody(v, true);
    b.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    b.setTranslation(v.position, true); b.setRotation(v.object.quaternion, true);
    b.recomputeMassPropertiesFromColliders();
    v.chassis = makeChassis(this.ctx.physics, v.spec, b);
    const [fx, fz] = yawForward(v.yaw);
    b.setLinvel({ x: fx * v.speed, y: 0, z: fz * v.speed }, true);
    v.chassis.preVel.set(fx * v.speed, 0, fz * v.speed);
    v.chassis.water = v.depth; v.surfT = 0;
    v.cur.copy(v.position); v.prev.copy(v.position); v.curQ.copy(v.object.quaternion); v.prevQ.copy(v.curQ);
    v.position.y -= v.sunk;
    v.idle = 0;
    this.awake.add(v);
  }

  rest(v: Car) {
    if (v.kinematic && v.body && !this.movers.includes(v)) this.movers.push(v);
    if (!v.chassis) return;
    v.chassis.dispose(); v.chassis = null; this.awake.delete(v);
    v.body!.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
    v.position.copy(v.cur); v.position.y -= v.sunk; v.object.quaternion.copy(v.curQ);
    v.slip = v.flame = 0; v.throttle = 0; v.rpm = 0; v.gear = 0; v.braking = false;
    if (!v.kinematic) v.speed = 0;
    v.snap = true; v.moved = false;
  }

  teleport(v: Car, x: number, y: number, z: number, yaw: number, speed: number) {
    const q = speed === 0 && Math.hypot(x - v.position.x, z - v.position.z) > 1 ? this.offTracks(v, x, y, z, yaw) : null;
    if (occupied(v, x, y, z, yaw) && Math.hypot(x - v.position.x, z - v.position.z) < 8 && !occupied(v, v.position.x, v.position.y, v.position.z, v.yaw)) return;
    if (q) this.put(v, q.x, q.y + 0.1, q.z, q.yaw, 0); else this.put(v, x, y, z, yaw, speed);
  }
  private put(v: Car, x: number, y: number, z: number, yaw: number, speed: number) {
    if (v.sunk) y = Math.max(y, Math.min(y + v.sunk, this.ctx.geo.height(x, z)));
    v.depth = v.soaked = v.sunk = v.surfT = 0; v.flooded = false;
    if (v.chassis) v.chassis.water = 0;
    v.position.set(x, y, z); v.yaw = v.lastYaw = wrapAngle(yaw); v.speed = v.lastSpeed = speed;
    this.orient(v, true);
    v.cur.copy(v.position); v.prev.copy(v.position); v.curQ.copy(v.object.quaternion); v.prevQ.copy(v.curQ);
    v.snap = true; v.trailer?.reset();
    if (v === this.current) this.under.length = 0;
    const b = v.body;
    if (!b) return;
    b.setTranslation(v.position, true); b.setRotation(v.object.quaternion, true);
    if (v.chassis) {
      v.chassis.stop();
      this.hits.placed(v);
      const [fx, fz] = yawForward(v.yaw);
      v.chassis.preVel.set(fx * speed, 0, fz * speed);
      b.setLinvel(v.chassis.preVel, true);
    } else { b.setNextKinematicTranslation(v.position); b.setNextKinematicRotation(v.object.quaternion); }
  }

  private grip(v: Car) {
    const env = this.ctx.services.env;
    const wet = clamp(env?.wetness ?? 0, 0, 1);
    return v.surf * (1 - 0.28 * wet) * (env?.weather === 'snow' ? 0.75 : 1);
  }

  private guard = new RiderGuard();
  private beforeStep(dt: number) {
    this.hits.rails.tick(dt);
    this.guard.begin(this.all);
    for (const v of this.awake) {
      const c = v.chassis!;
      v.prev.copy(v.cur); v.prevQ.copy(v.curQ);
      if (v.driver === 'player') prepare(this.ctx, v, c);
      if (v.driver === 'none') { v.ctl.throttle = 0; v.ctl.steer = 0; v.ctl.brake = this.life.parked(v); v.ctl.handbrake = v.ctl.boost = false; }
      const hp = clamp(v.health / 100, 0, 1);
      c.dead = v.disabled;
      this.hits.step(v, c, dt, v.ctl, this.grip(v), Math.min(1, hp * 2.5));
      if (v.driver !== 'ai') this.contain(v);
      this.guard.hold(v, dt);
      if (v.trailer) this.drag(v, true);
    }
    this.guard.end();
    (this.strays ??= new Strays(this.ctx)).step(this.awake, dt);
    for (const v of this.movers) {
      if (!v.body || v.chassis) continue;
      if (v.trailer) this.drag(v, true);
      this.hits.rails.move(v);
    }
  }

  private impact(a: RAPIER.Collider, b: RAPIER.Collider, force: number) {
    const tag = this.ctx.physics.tagOf(a);
    if (tag?.kind !== 'vehicle') return;
    const v = tag.ref as Car;
    if (!v?.chassis) return;
    const prev = this.impacts.get(v);
    if (!prev || force > prev.force) this.impacts.set(v, { other: b, force });
  }

  private score = (v: Car, other: RAPIER.Collider) => this.crash(v, other);

  private afterStep(dt: number) {
    this.hits.sense(this.current, dt);
    try { this.scoreImpacts(dt); } finally { this.impacts.clear(); }
  }

  private scoreImpacts(dt: number) {
    headFirst(this.ctx, this.impacts, this.score);
    for (const v of this.awake) {
      const b = v.body!;
      v.cur.copy(b.translation()); v.curQ.copy(b.rotation());
      const hit = this.impacts.get(v);
      if (hit) this.crash(v, hit.other);
      if (v.driver === 'none') {
        v.idle = b.isSleeping() || tv.copy(b.linvel()).lengthSq() < 0.05 ? v.idle + dt : 0;
      }
    }
  }

  private crash(v: Car, other: RAPIER.Collider) {
    const c = v.chassis!, b = v.body!, now = this.ctx.time;
    if (!other.isValid()) return;
    const tag = this.ctx.physics.tagOf(other);
    if (sparedKind(tag?.kind) && refuse('crash')) return;
    if (refuseRide(v, tag?.kind === 'vehicle' ? tag.ref as Car : undefined)) return;
    const o = tag?.kind === 'vehicle' ? (tag.ref as Car) : undefined;
    if (this.hits.spared(v, o)) return;
    if (this.current && (v === this.current || o === this.current) && inTransit(this.ctx)) return;
    const post = tw.copy(b.linvel());
    let dv = Math.hypot(post.x - c.preVel.x, post.z - c.preVel.z);
    if (tag?.kind === 'ground' && dv < 6) return;
    const was = !o ? 'empty' : o.driver === 'ai' ? 'driven' : !o.chassis && o.driver === 'none' ? 'parked' : 'empty';
    const pvx = post.x - c.preVel.x, pvz = post.z - c.preVel.z;
    const blow = o ? this.hits.meet(v, o, pvx, pvz, dv, now - v.lastCrash < 0.35) : null;
    if (blow && was === 'parked') dv = Math.max(dv, c.preVel.length() * (o!.spec.mass / (v.spec.mass + o!.spec.mass)));
    if (!blow && o && !o.chassis && !o.kinematic && dv > 1.2 && !this.hits.shields(v, o)) {
      const k = v.spec.mass / (v.spec.mass + o.spec.mass);
      this.wake(o);
      const share = c.preVel.clone().multiplyScalar(k * 0.9);
      o.body!.setLinvel(share, true); o.chassis!.preVel.copy(share); o.chassis!.crashed();
      b.setLinvel(c.preVel.clone().multiplyScalar(k * 0.8), true);
      if (o.spot) { this.taken.add(o.spot); this.parked.delete(o.spot); o.spot = null; o.used = true; o.leftAt = now; }
      dv = Math.max(dv, c.preVel.length() * (1 - k));
    }
    if (dv < 2.5 || (now - v.lastCrash < 0.35 && !blow?.late && (o || !this.durable.outweighs(v, dv, pvx, pvz, now)))) return;
    this.durable.note(v, o, dv, now);
    v.lastCrash = now; c.crashed();
    if (o) { o.lastCrash = now; o.chassis?.crashed(); }

    const dir = o ? new THREE.Vector3().subVectors(o.position, v.cur) : new THREE.Vector3().subVectors(c.preVel, post);
    dir.applyQuaternion(v.curQ.clone().invert());
    const s = Math.min((v.spec.w / 2) / (Math.abs(dir.x) || 1e-6), (v.spec.l / 2) / (Math.abs(dir.z) || 1e-6));
    const at = new THREE.Vector3(dir.x * s, 0.6, dir.z * s).applyQuaternion(v.curQ).add(v.cur);

    if (blow) at.set(blow.at.x, at.y, blow.at.z);
    const mine = blow ? blow.dva : dv, theirs = blow ? blow.dvb : dv;
    const hurt = (car: Car, jolt: number, by?: Car) => {
      const ratio = by ? clamp(Math.sqrt(by.spec.mass / car.spec.mass), 0.4, 2) : 1;
      if (this.durable.covers(car)) return this.durable.weigh(car, v, o, other, pvx, pvz, blow && jolt, blow, now);
      this.life.hurt(car, Math.max(0, jolt - 3) * 2.2 * car.spec.tough * ratio);
    };
    hurt(v, mine, o); if (o) hurt(o, theirs, v);
    this.life.crash(v, o, dv, pvx, pvz, was);
    const S = this.ctx.services;
    if (v === this.current || o === this.current) {
      const felt = v === this.current ? mine : theirs;
      S.player.shake(blow ? this.hits.shake(blow, this.current!, dv) : clamp(dv / 20, 0.1, 1));
      if (this.durable.covers(this.current!)) { if (this.durable.harm > 0) S.player.damage(this.durable.harm, 'crash'); }
      else if (felt > 14) S.player.damage((felt - 14) * 1.5, 'crash');
    }
    tellJolt(this.ctx, blow, v, o, other, pvx, pvz);
    const [first, second] = o && o === this.current ? [o, v] : [v, o];
    this.ctx.events.emit('vehicle:crash', { vehicle: first, other: second, force: clamp(dv, 1.5, 40), x: at.x, y: at.y, z: at.z });
    this.hits.done(blow, v, o, other, pvx, pvz);
  }


  update(dt: number) {
    const { ctx } = this, S = ctx.services, inp = ctx.input;
    this.hits.frame(dt);
    if (!this.populated) this.populate();
    if (this.current && S.player.vehicle !== this.current) this.exit();
    const v = this.current;
    if (v) {
      const live = S.player.mode === 'drive', k = v.ctl;
      if (live && v.disabled && v.ctl.throttle === 0 && inp.axis('back', 'forward')) this.tellDisabled(v);
      const away = inTransit(ctx), hands = live && !away;
      k.throttle = hands ? inp.axis('back', 'forward') : 0;
      k.steer = hands ? inp.axis('right', 'left') : 0;
      k.handbrake = live && inp.held('jump');
      k.boost = live && inp.held('sprint');
      k.brake = live ? 0 : 1;
      if (live) attend(v, k, inp.blocked || away, dt);
      if (live && away && v.spec.two) k.brake = 1;
      if (live) this.life.drive(v, k);
      if (live) {
        if (inp.pressed('lights')) { v.lights = !v.lights; v.lightsManual = true; }
        if (inp.pressed('unstick')) this.recover(v);
        if (inp.pressed('horn')) { if (v.spec.emergency) v.siren = !v.siren; else this.honk(v); }
      }
    }
    rideInput(this, ctx);
    if ((this.scanT -= dt) <= 0) { this.scanT = 0.25; this.scan(); }
    if ((this.parkT -= dt) <= 0) { this.parkT = 0.5; this.reserves.tick(); this.stream(false); }
    else this.parking.prepare(dt);
    if (this.garageT - dt <= 0) this.garage.walkShare?.follow(!!(this.current ?? S.player.vehicle) || S.player.mode === 'drive' || S.player.mode === 'ride', this.all, ctx.time);
    tendGarages(this, dt);
    if ((this.garageT -= dt) <= 0) {
      this.garageT = 0.25;
      this.garage.moveTo(S.player.position.x, S.player.position.z);
      this.garage.gate?.follow(this.current ?? (S.player.vehicle as Car | null), this.all, ctx.camera, ctx.time);
      this.garage.update(ctx.time, (m) => !!this.view.displays?.holds(m) || this.all.some((q) => q.model === m));
    }
    if (this.timers.length && this.timers[0].at <= ctx.time) this.timers.shift()!.fn();
    this.life.update(dt);
    this.customers?.update(dt);
    this.pick();
  }

  private pick() {
    const p = this.ctx.services.player;
    this.target = null;
    if (this.current || p.mode !== 'foot' || this.ctx.services.interiors?.inside) return;
    this.target = this.life.pick(this.life.target);
    if (this.target) this.promptAt.copy(p.position).lerp(this.target.position, 0.5);
  }

  private scan() {
    clearLodged(this.ctx, this.parked, this.taken, (v) => this.remove(v), (v) => this.life.kept(v));
    this.movers.length = 0;
    const now = this.ctx.time;
    for (const v of [...this.all]) {
      let d = this.focusDist(v.position.x, v.position.z);
      if (d > 70) for (const a of this.awake) if (a !== v && a.driver !== 'none') d = Math.min(d, Math.hypot(a.position.x - v.position.x, a.position.z - v.position.z) + 30);
      if (v.chassis) {
        if (v.driver === 'none' && (v.idle > 1.5 || d > 200)) this.rest(v);
        else if (v.cur.y < this.ctx.geo.height(v.cur.x, v.cur.z) - 15) this.recover(v);
        else if (v === this.current && v.chassis.grounded >= 3 && !v.depth && !v.flipped && inset(playBounds(this.ctx.data.manifest.bounds), v.cur.x, v.cur.z) > NEAR_EDGE) {
          const q = (v.safe ??= { x: 0, y: 0, z: 0, yaw: 0 });
          q.x = v.cur.x; q.y = v.cur.y; q.z = v.cur.z; q.yaw = v.yaw;
        }
      } else if (!v.kinematic && v.driver === 'ai') this.wake(v);
      if (!v.chassis) {
        if (v.spec.two && !this.ctx.services.interiors?.inside && foundBuried(this.ctx.physics, v, d, now) && !this.life.kept(v) && !rehomeBike(this.ctx, this.all, v)) { this.taken.add(v.spot!); this.remove(v); continue; }
        if (d < 70) this.addBody(v); else if (d > 100) this.dropBody(v);
        if (v.body && v.kinematic) this.movers.push(v);
      }
      if (v.spot && d > 60 && v.model.key === v.kind && this.garage.outgrown(v.kind, v.model) && !this.life.kept(v)) { this.remove(v); this.parkX = 1e9; continue; }
      if (v.used && v !== this.current && v.driver === 'none' && d > 350 && now - v.leftAt > 30 && !this.life.kept(v)) this.remove(v);
    }
  }

  private stream(force: boolean) {
    const p = this.ctx.services.player.position, R = this.q.radius;
    if (!force && Math.hypot(p.x - this.parkX, p.z - this.parkZ) < 15) return;
    const fromX = this.parkX, fromZ = this.parkZ;
    this.parkX = p.x; this.parkZ = p.z; this.reserves.begin();
    const bikes: { v: Car; d: number }[] = [], spots = this.parking.near(p.x, p.z, R), offered = new Set<string>();
    this.parking.expect(p.x, p.z, fromX, fromZ, R);
    for (const s of spots) if (twoWheeled(s.kind)) offered.add(s.id);
    for (const v of [...this.parked.values()]) {
      const small = twoWheeled(v.kind), d = Math.hypot(v.position.x - p.x, v.position.z - p.z);
      if (d > (small ? Math.min(R, 90) + 10 : R + 30) && !inGarage(v) && !this.life.kept(v)) this.remove(v);
      else if (small) bikes.push({ v, d });
    }
    bikes.sort((a, b) => b.d - a.d);
    const most = this.q.parked + garageCars(this);
    for (let s of spots) {
      if (this.parked.has(s.id) || this.taken.has(s.id) || held(this, s)) continue;
      const d = Math.hypot(s.x - p.x, s.z - p.z), small = twoWheeled(s.kind);
      if (this.parked.size >= most && !(small && bikes.length >= this.q.bikes)) continue;
      const long = s.kind === 'bus' || s.kind === 'truck';
      if (s.minor && early(s.minor) && !this.garage.sets.has(s.minor)) { this.garage.pump(s.minor); continue; }
      if (long && this.blocked(s)) continue;
      const room = small ? 0.6 : 2.6;
      if (d >= 6 && this.garage.pending(s.kind)) { this.reserves.owe(s); continue; }
      if (d < 6 || !this.parking.usable(s) || (!long && this.near(s.x, s.z, room).length)) continue;
      if (small && (this.inProp(s) || buried(this.ctx.physics, s.x, this.groundY(s.x, s.z), s.z, s.yaw))) { const q = rehomeSpot(this.ctx, this.all, s); if (!q) { this.taken.add(s.id); continue; } if (held(this, q)) continue; s = q; }
      if (small && bikes.length >= this.q.bikes) {
        const i = bikes.findIndex((q) => q.d > d + 10 && !offered.has(q.v.spot!));
        if (i < 0) continue;
        this.remove(bikes.splice(i, 1)[0].v);
      }
      const v = this.make(s.minor ? KIND_OF[s.minor] : s.kind, s.x, s.z, s.yaw, {}, this.ctx.rng(`car:${s.id}`), s.minor, s.pool);
      if (!small && !long && crowds(v, this.near(s.x, s.z, 8))) { this.remove(v); continue; }
      if (!small && this.ctx.services.transit?.blocks?.(v)) { this.taken.add(s.id); this.remove(v); continue; }
      if (small) bikes.push({ v, d });
      this.dressSign(v, s.sign);
      v.spot = s.id; this.parked.set(s.id, v);
    }
    this.reserves.done(p.x, p.z);
    this.scanT = 0;
  }

  private inProp(s: Spot) {
    const g = this.groundY(s.x, s.z), y = g + 0.75;
    if (sunk(this.ctx.physics, s.x, g, s.z, s.yaw)) return true;
    return !!this.ctx.physics.world.intersectionWithShape({ x: s.x, y, z: s.z }, { x: 0, y: Math.sin(s.yaw / 2), z: 0, w: Math.cos(s.yaw / 2) }, new RAPIER.Cuboid(0.2, 0.3, 0.7), RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, groups(GROUP.all, GROUP.prop));
  }

  private blocked(s: Spot) {
    const [fx, fz] = yawForward(s.yaw);
    const site = s.id.slice(0, s.id.lastIndexOf(':') + 1), half = s.kind === 'bus' ? 7 : 4;
    return this.near(s.x, s.z, 16).some((v) => {
      if ((v as Car).spot?.startsWith(site)) return false;
      const dx = v.position.x - s.x, dz = v.position.z - s.z, m = v.size.z / 2;
      return Math.abs(dx * fx + dz * fz) < half + m && Math.abs(dz * fx - dx * fz) < 1.3 + m;
    });
  }

  lateUpdate(dt: number) {
    const { ctx } = this, S = ctx.services, alpha = ctx.physics.alpha, night = S.env?.night ?? 0;
    const dark = night > 0.35 || S.env?.weather === 'storm' || S.env?.weather === 'fog';
    this.rainLights.update(S.env?.weather, dt);
    for (const v of this.all) {
      const c = v.chassis;
      if (c) {
        if (dt > 0) this.wade(v, c, dt);
        v.position.lerpVectors(v.prev, v.cur, alpha);
        v.position.y -= v.sunk;
        v.object.quaternion.slerpQuaternions(v.prevQ, v.curQ, alpha);
        tv.set(0, 0, -1).applyQuaternion(v.object.quaternion);
        if (Math.abs(tv.y) < 0.95) v.yaw = yawFromDir(tv.x, tv.z);
        v.speed = c.speed; v.steer = c.steer; v.throttle = c.power; v.braking = c.braking; v.reversing = c.reversing;
        const sp = Math.abs(c.speed), hard = v.ctl.brake + Math.abs(v.ctl.throttle) > 0.9 || v.ctl.handbrake;
        const full = c.braking && hard && sp > 5 ? (v.ctl.handbrake ? 0.6 : clamp((sp - 6) / 25, 0.15, 0.7)) : 0;
        const lock = v === this.current && !v.spec.two ? brakeLock(c.state, v.ctl.handbrake, dt, sp, c.braking, hard, full) : full;
        const strain = v === this.current && !v.spec.two ? clamp((c.strain - 0.85) * 0.8, 0, 0.22) : 0;
        v.slip = c.grounded ? Math.max(clamp((c.slip - 2.5) / 5, 0, 1), lock, strain, c.launch * 0.6) : 0;
        if (dt > 0) this.feedback(v, c, dt);
        feel(ctx, v, c, v === this.current, dt, this.hurtByFall);
        if (dt > 0) {
          tv.copy(UP).applyQuaternion(v.curQ);
          v.flipped = tv.y < 0.5 && Math.abs(v.speed) < 4 ? v.flipped + dt : 0;
          if (v.flipped > 1.5 && v.flipped - dt <= 1.5 && v === this.current && !(schemed(this.ctx.input) && !rescueOffered(this.ctx))) S.hud?.toast(schemed(this.ctx.input) ? flippedText(!!v.chassis?.arcade?.active) : v.chassis?.arcade?.active ? 'Press U to flip the vehicle, or steer left and right to rock it over' : 'Press U to flip the vehicle', 3);
          if (v.flipped > 4 && v.driver === 'ai') this.recover(v);
        }
      } else if (v.moved) {
        const d = this.focusDist(v.position.x, v.position.z);
        const sample = d < 150 && (v.snap || ctx.time - v.tiltAt > 0.1);
        if (sample) v.tiltAt = ctx.time;
        this.orient(v, sample);
        v.moved = false;
      }
      if (v.trailer) this.trail(v, dt);
      if (dt > 0 && (c || v.driver !== 'none' || v.speed !== 0 || v.roll !== 0 || v.pitch !== 0 || v.heave !== 0)) this.animate(v, dt, dark);
      if (v.siren) tendSiren(ctx, v);
      if (v.siren !== v.sirenOn) {
        v.sirenOn = v.siren;
        ctx.events.emit('vehicle:siren', { vehicle: v, on: v.siren });
      }
      if (v.health <= 0 && !v.wrecked) {
        v.wrecked = true; v.siren = false; ctx.events.emit('vehicle:wrecked', { vehicle: v });
        if (v === this.current) this.tellDisabled(v, true);
      }
      else if (v.health > 0) v.wrecked = false;
    }
    this.life.late(); stepPulled(this.ctx, dt); this.hits.pose(); settleAll(dt);
    tickRiders(ctx, this.all, dt);
    rideBefore(this, dt); this.view.draw(this.all, this.current, dt); rideAfter(this);
  }

  private trail(v: Car, dt: number) {
    const T = v.trailer!;
    if (!v.chassis) this.drag(v, false);
    if ((v.gradeT -= dt) <= 0 && this.focusDist(v.position.x, v.position.z) < 250) {
      v.gradeT = 0.2;
      const [ax, az] = T.axle, hy = this.local(v, 0, 0, T.joint.z).y, base = this.groundY(tv.x, tv.z, hy);
      const want = this.groundY(ax, az, hy) - base;
      tv.set(0, 0, 1).applyAxisAngle(UP, T.bend).applyQuaternion(v.object.quaternion);
      const have = Math.asin(clamp(tv.y, -1, 1)), need = Math.asin(clamp(want / T.reach, -1, 1));
      v.grade = Math.abs(need - have) < 0.3 ? clamp(have - need, -0.15, 0.15) : 0;
    }
    T.tilt += (v.grade - T.tilt) * (1 - Math.exp(-dt * 5));
    v.poseRear();
  }

  private readonly hurtByFall = (v: Car, loss: number) => this.durable.fell(v, loss, this.ctx.time);

  private senseCurbs(v: Car, c: Chassis) {
    const s = v.spec, W = this.ctx.services.world, sp = Math.abs(c.speed);
    if (!W || sp < 2 || !c.grounded) { this.under.length = 0; return; }
    const x = s.two ? 0 : halfTrack(s), n = s.two ? 2 : 4;
    for (let i = 0; i < n; i++) {
      const side = s.two ? 0 : i % 2 ? 1 : -1, front = i < n / 2;
      const q = this.local(v, side * x, 0, front ? s.axles[0] : s.axles[s.axles.length - 1]);
      const lift = W.groundY(q.x, q.z, v.position.y) - this.ctx.geo.height(q.x, q.z), step = lift - (this.under[i] ?? lift);
      this.under[i] = lift;
      if (Math.abs(step) > 0.07 && Math.abs(step) < 0.4 && c.bump === 0) c.knock((step > 0 ? 0.6 : 0.4) * Math.min(1, 0.35 + sp / 14), (front ? 0.1 : -0.1) * Math.sign(step), side * 0.1 * Math.sign(step));
    }
  }

  private feedback(v: Car, c: Chassis, dt: number) {
    const s = v.spec, now = this.ctx.time, S = this.ctx.services, mine = v === this.current;
    if (mine) { this.senseCurbs(v, c); crossing(c, dt, v); }
    const bump = c.bump;
    c.bump = 0;
    if (bump > 0.08 && v.heaveV > -0.15) {
      if (!s.two) {
        const reach = 2.8 / Math.max(2.8, s.axles[s.axles.length - 1] - s.axles[0]);
        v.heaveV -= bump * 0.55; v.pitchV += c.bumpFront * bump * 0.3 * reach; v.rollV += c.bumpSide * bump * 0.35;
      }
      if (mine && bump > 0.12 && now - this.lastBump > 0.12) {
        this.lastBump = now;
        S.audio?.play('impact_soft', { volume: 0.5 + bump * 1.5, pitch: (s.two ? 1.3 : s.mass > 4000 ? 0.6 : 0.8) + this.rng() * 0.1 });
        S.player.shake(0.08 + bump * 0.22);
        if (bump > 0.6) S.fx?.burst('dust', { x: v.position.x, y: v.position.y + 0.1, z: v.position.z }, { count: 4, scale: 0.7, radius: s.w / 2 });
      }
    }
    const boosting = mine && !s.two && !c.dead && v.ctl.boost && v.ctl.throttle > 0.5 && !v.ctl.handbrake;
    const lit = boosting && !v.object.userData.electric;
    if (lit && v.flame < 0.05 && now - this.lastBoost > 1.5) {
      this.lastBoost = now;
      v.pitchV += 0.12;
      S.audio?.play('backfire', { volume: 0.8, pitch: s.mass > 4000 ? 0.7 : 1 });
      S.player.shake(0.12);
      for (const [, q] of v.model.exhaust) {
        const [fx, fz] = yawForward(v.yaw);
        S.fx?.burst('smoke', this.local(v, q[0], q[1], q[2] + 0.2).clone(), { count: 4, scale: 0.45, dir: { x: -fx, y: 0.3, z: -fz }, velocity: c.preVel.clone().multiplyScalar(0.5) });
      }
    }
    v.flame = lit ? (now - this.lastBoost < 0.5 ? Math.min(1, v.flame + dt * 8) : Math.max(0.5, v.flame - dt * 2)) : Math.max(0, v.flame - dt * 5);
    if (!mine) return;
    const squeal = c.launch > 0.8 || (c.drift > 0 && c.drift < 1 && v.ctl.handbrake && Math.abs(v.ctl.steer) > 0.2);
    if (squeal && !s.two && v.surf === 1 && now - this.lastChirp > 1.2) { this.lastChirp = now; S.audio?.play('tire_chirp', { volume: 0.6 }); }
  }

  private rainLights = new RainLights();
  private animate(v: Car, dt: number, dark: boolean) {
    const s = v.spec, k = 1 - Math.exp(-dt * 8);
    const yr = clamp(wrapAngle(v.yaw - v.lastYaw) / dt, -3, 3), acc = clamp((v.speed - v.lastSpeed) / dt, -20, 20);
    v.lastYaw = v.yaw; v.lastSpeed = v.speed;
    v.yawRate += (yr - v.yawRate) * k; v.accel += (acc - v.accel) * k;
    v.spin = (v.spin + ((v.speed + (v.chassis?.launch ?? 0) * 8) * dt) / v.model.wheelR) % (Math.PI * 2);
    if (!s.two) turnAxles(v, dt);
    const on = v.driver !== 'none';
    if (!v.lightsManual) v.lights = on && (dark || this.rainLights.on(v));
    keepDark(this.ctx, v);
    if (!v.chassis) {
      const wb = s.axles[1] - s.axles[0];
      const st = Math.abs(v.speed) > 0.5 ? clamp(Math.atan((v.yawRate * wb) / v.speed), -0.6, 0.6) : v.steer;
      v.steer += (st - v.steer) * k;
      const ai = on ? this.ctx.services.traffic?.info?.(v) : null;
      v.braking = on && (ai ? ai.braking : Math.abs(v.speed) < 0.3 || v.accel * Math.sign(v.speed) < -1);
      if (ai) { v.indicator = ai.indicator; v.signalled = true; }
      v.reversing = v.speed < -0.5;
      v.throttle = on ? clamp(v.accel / s.accel + (Math.abs(v.speed) > 1 ? 0.3 : 0), 0, 1) : 0;
    }
    const lat = v.yawRate * v.speed;
    if (s.two) v.roll += ((on ? clamp(Math.atan(lat / 9.81), -0.5, 0.5) + waitLean(v, dt) : 0) - v.roll) * k;
    else if (v === this.current && v.chassis) sway(v, v.chassis, dt);
    else {
      const sporty = s.top > 55, soft = (sporty ? 0.0024 : 0.0036) * clamp(s.h / 1.5, 0.9, 1.35), reach = 2.8 / Math.max(2.8, s.axles[s.axles.length - 1] - s.axles[0]);
      const w = sporty ? 15 : 11, roll = clamp(-lat * soft, -0.055, 0.055);
      const pitch = clamp((v.chassis ? v.chassis.load * 0.6 + v.accel * 0.4 : v.accel) * soft * 0.75 * reach, -0.03 * reach, 0.03 * reach);
      for (let left = Math.min(dt, 0.1); left > 1e-6; left -= 1 / 60) {
        const h = Math.min(left, 1 / 60);
        v.roll += (v.rollV = spring(v.roll, v.rollV, roll, w, h)) * h;
        v.pitch += (v.pitchV = spring(v.pitch, v.pitchV, pitch, w, h)) * h;
        v.heave += (v.heaveV = spring(v.heave, v.heaveV, 0, w, h)) * h;
      }
      v.heave = clamp(v.heave, -0.08, 0.05);
    }
    if (!on && Math.abs(v.roll) + Math.abs(v.pitch) + Math.abs(v.heave) < 1e-3) { v.roll = v.pitch = v.heave = v.rollV = v.pitchV = v.heaveV = 0; }
    if (!on || v.flooded) { v.rpm = 0; v.gear = 0; return; }
    let target = 0.15 + Math.abs(v.throttle) * 0.15;
    if (v.reversing && v.speed < 0.5) { v.gear = -1; target = 0.2 + 0.6 * clamp(-v.speed / 11, 0, 1); }
    else {
      const n = s.two ? 1 : 6, x = clamp(Math.pow(Math.max(0, v.speed) / s.top, 0.8) * n * 1.05, 0, n - 0.001), g = Math.floor(x);
      v.gear = Math.abs(v.speed) < 0.3 && !v.throttle ? 0 : g + 1;
      if (v.gear) target = clamp((g ? 0.4 : 0.18) + (x - g) * (g ? 0.45 : 0.65) + Math.abs(v.throttle) * 0.12, 0, 1);
      if (v.gear && v === this.current && !s.two && v.object.userData.electric) target = singleSpeed(v, s.top);
    }
    if (v.chassis?.arcade?.burnout.on) target = 0.6 + 0.25 * v.chassis.launch;
    v.rpm += (target - v.rpm) * k;
  }
}
