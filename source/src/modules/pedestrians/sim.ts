import { peacefulSpares, peacefulStarts } from '../player/peaceful-start/start.ts';
import { isActorHeld, keptLook, newcomer, noteDrawn, onlyDrawn, redress, settledNpc, spokenBy } from './people-pdata9/persona.ts';
import { fitsSpot, houseRole, join } from './people-pdata9/members.ts';
import { street as walkedStreet } from '../../core/hillclimb/walkin-street.ts';
import { hornAnswer, hornRush } from './ncross/horn.ts';
import { isSeatActivity } from '../characters/climb/indoor/names.ts';
import { rise, seating, seatingOn } from '../characters/climb/sit/bystander.ts';
import { Hulls } from './hulls/hulls.ts';
import { escape, joined } from './nreact/escape.ts';
import { cornered } from './people-search/cornered.ts';
import { guardCrowd } from './peaceful-push/guard.ts';
import { beside } from './people-search/onlookers.ts';
import type { Building, Entrance, Road, TransitStop, WorldData } from '../../core/data.ts';
import { curbFace, faceStep, staysBy, toPlace } from './curbwait/curbwait.ts';
import { inPolygon, yawFromDir } from '../../core/geo.ts';
import { berth } from './bugactors/skater.ts';
import { outlook } from '../../core/outlook.ts';
import { FarCrowd } from './hillclimb/walkA.ts';
import type { V3 } from '../../core/physics.ts';
import { crossingPace, setsOff } from './ncross/setoff.ts';
import type { Anim, Appearance } from '../characters/api.ts';
import { layered } from './giveway/layers.ts';
import type { Weather } from '../render/api.ts';
import { carryOn as carryPast } from './bugpeds/caught.ts';
import { takeTurn } from './turns/turns.ts';
import { brush, regain, regained, threading } from './people-street/snags.ts';
import { inFile, slip } from './people-street/squeeze.ts';
import { heedStanding, pastStanding, strolls } from './people-street/standing.ts';
import type { Vehicle } from '../vehicles/api.ts';
import { refuse, refuseBy } from '../../core/peaceful-vehicles.ts';
import { lying, rising } from './nreact/rise.ts';
import { tooNear } from './ncross/courtesy.ts';
import { Agent, type Group, type State } from './agent.ts';
import { roundBends } from './bugpeds/bends.ts';
import { lastStep } from './arrival/arrival.ts';
import type { HitCause, NpcOptions, SayKind } from './api.ts';
import { comingThrough } from './ncross/gap.ts';
import { calmly, calmHorn, calmNpc, calmSense } from './peaceful-pdata/calm.ts';
import { Zones } from './quest/zones.ts';
import { mayScramble, runScrambles, scrambleWeight, straightOn } from './ngarage/scramble.ts';
import { ClassChange } from './classchange/index.ts';
import { evade } from './ncross/evade.ts';
import type { CameraRoom } from './popin/crowdcam.ts';
import { makeRoomForRider } from './ncross/rider.ts';
import { cornerWeight } from './people-search/corners.ts';
import { line, type Topic } from './chatter.ts';
import { Overhearing } from './nfollow/overheard.ts';
import type { Courts } from './courts.ts';
import { streamCost, streamHome, streamPull } from './bugpeds/streams.ts';
import { CH, Demand, businessChannel, type Channel } from './density.ts';
import { trailWeight } from './bugpeds/nooses.ts';
import { dropBack, heedRider, tuckIn } from './ndoor1/leeway.ts';
import type { Quip } from './flavor.ts';
import { TIGHT, edgePast, gapBetween, passAt } from './bugpeds/narrows.ts';
import { Footing } from './footing/footing.ts';
import type { CurbSource } from './footing/lanes.ts';
import { every as turns } from './footing/pace.ts';
import { WalkNet, walkEdge, type Crossing, type WEdge, type WNode } from './network.ts';
import { playerHolds, stepsIn } from './ncross/curbroom.ts';
import type { Fill, FillHost } from './popin/fill.ts';
import { bandAt, measure, type Band } from './corridor.ts';
import { Levels, LOWEST } from './levels.ts';
import { freeSlot, kept, yieldSeat, type SeatHost } from './ntrap/keptseat.ts';
import { Bypass } from './ncross/bypass.ts';
import { Recovery, followOut, trail, trails } from './people-street/recover.ts';
import { carryOn, honked } from './ncross/onward.ts';
import { makeRoom, regroup } from './ncross/siren.ts';
import { keepSeated, lounge } from './nreact/seated.ts';
import { Obstacles } from './obstacles.ts';
import { spurWeight, wayOut } from './bugpeds/spurs.ts';
import { turnFall, outdoors } from './nreact/room.ts';
import { Crowd } from './reactions/crowd.ts';
import { onwardWeight, skipPassed } from './bugpeds/onward.ts';
import { beginRise, holdRise, startTumble, stepFallen, tumbleAnim } from './tumble.ts';
import { Spots, customAnim, type Door, type Spot, type Surroundings } from './spots.ts';
import { angleDiff, cellKey, clamp, dist as len2, pick, range, segT, type Rng, type Sample } from './util.ts';

export interface World {
  groundY(x: number, z: number, nearY: number): number;
  surfaceAt?(x: number, z: number): string;
  courts?: Courts;
  walkSignal(node: string, road: Road): 'walk' | 'stop' | 'none';
  around?: Surroundings;
  harvest?(obs: Obstacles, x: number, y: number, z: number): Generator<void> | void;
  solids?(): number;
  entrances(b: Building): Entrance[];
  yielding?(v: Vehicle): boolean;
  scramble?(node: string, road: Road): number | null;
  shareMiddle?(x: number, z: number, hold: boolean): boolean;
  walled?(a: V3, b: V3): boolean;
  blocked?(x: number, y: number, z: number, ignore?: string): boolean;
  curb?: CurbSource;
  onHit(a: Agent, byPlayer: boolean, cause: HitCause, speed: number, v?: Vehicle): void;
  onSay(a: Agent, text: string, kind: SayKind): void;
  onRemove?(a: Agent): void;
  onLand?(a: Agent, speed: number): void;
}

export interface Focus {
  x: number; y: number; z: number; vx: number; vz: number;
  onFoot: boolean;
  fx: number; fz: number;
  inside: string | null;
  building?: Building | null;
  others?: readonly { position: V3 }[];
  courteous?: boolean;
  seat?: V3 | null;
}

export interface Budget { max: number; radius: number;   slice?: number }

interface Car { v: Vehicle; x: number; y: number; z: number; fx: number; fz: number; mx: number; mz: number; hw: number; hl: number; speed: number; player: boolean; small: boolean }

const NO_CARS: Car[] = [];
const FRONT = [0, 0.9, -0.9, 1.6, -1.6, Math.PI];
const R = 0.3;
const HASH = 4;
const tmp: Sample = { x: 0, z: 0, dx: 0, dz: 0 };
const band: Band = { lo: 0, hi: 0, min: 0, max: 0 };
const tmp3: Sample = { x: 0, z: 0, dx: 0, dz: 0 };
const tmp2: Sample = { x: 0, z: 0, dx: 0, dz: 0 };

const stationary = (s: State) => s === 'idle' || s === 'sit' || s === 'chat' || s === 'phone';
const panicked = (s: State) => s === 'flee' || s === 'cower' || s === 'hit' || s === 'down' || s === 'dodge';

export class Sim {
  readonly obs: Obstacles;
  readonly net: WalkNet;
  readonly demand: Demand;
  readonly spots: Spots;
  readonly agents: Agent[] = [];
  readonly npcs: Agent[] = [];
  density = 1;
  time = 0;
  target = 0;
  private levels: Levels;
  private reach = 100;
  focus: Focus = { x: 0, y: 0, z: 0, vx: 0, vz: 0, onFoot: true, fx: 0, fz: -1, inside: null };

  private world: World;
  private rng: Rng;
  private budget: Budget;
  private nextId = 1;
  private hash = new Map<number, Agent[]>();
  private pool: Agent[][] = [];
  private cars: Car[] = [];
  private parked: Car[] = [];
  private edges: WEdge[] = [];
  private weights: number[] = [];
  private weightSum = 0;
  private localSpots: Spot[] = [];
  private doors: Door[] = [];
  private scanT = 0;
  private harvested = 0; private solids = 0; private hx = 1e9; private hz = 1e9;
  private scanX = 1e9; private scanZ = 1e9;
  private filling: Generator<void> | null = this.populateAll();
  fill: Fill | null = null;
  private reaping: Generator<void> | null = null;
  private building: Generator<void> | null = null;
  private fillX = 0; private fillZ = 0;
  private began = 0;
  private spawnCredit = 0;
  private chatT = 3;
  private overhearing = new Overhearing();
  private alarmSayT = 0;
  private replies: { a: Agent; t: number; text: string; cheer?: boolean; laugh?: boolean; with?: Agent }[] = [];
  private frame = 0;
  private weather: Weather = 'clear';
  private lastHour = -100;
  private data: WorldData;
  private danger: { x: number; z: number; r: number; until: number }[] = [];
  wanted = 0;
  readonly crowd: Crowd;
  readonly classChange: ClassChange;
  readonly footing: Footing;
  cameraRoom: CameraRoom | null = null;

  constructor(data: WorldData, world: World, rng: Rng, budget: Budget) {
    this.data = data; this.world = world; this.rng = rng; this.budget = budget;
    this.obs = new Obstacles(data, !!world.around?.props, !!world.around?.trees);
    if (world.courts) (this.obs.courts = world.courts).ground = (x, z) => world.groundY(x, z, LOWEST);
    this.net = new WalkNet(data, this.obs);
    this.levels = new Levels(data.roads, this.net, (x, z, y) => world.groundY(x, z, y));
    this.demand = new Demand(data);
    this.demand.survey(this.net.edges);
    this.spots = new Spots(data, this.net, this.obs, this.demand, (b) => world.entrances(b) ?? b.entrances ?? []);
    this.spots.around = { ...world.around, surfaceAt: world.surfaceAt, floorY: (x, z) => this.floorY(x, z) };
    const sim = this;
    this.footing = new Footing(this, {
      curb: world.curb, built: !!world.harvest,
      rejoin: (a) => this.rejoin(a), setEdge: (a, e, dir, s) => this.setEdge(a, e, dir, s), ensure: (e) => this.ensure(e), slice: budget.slice, place: (a) => this.placeOnLane(a),
      leaveSpot: (a) => this.leaveSpot(a), release: (a) => this.interrupt(a),
      aloft: (a) => { const p = a.position; return (this.levels.near(p.x, p.z) && p.y - world.groundY(p.x, p.z, LOWEST) > 1.4) || (!!a.edge?.deck && !a.goal); },
      taken: (x, z, y, r) => { for (const c of this.parkedNear(x, z)) { const ox = x - c.x, oz = z - c.z; if (Math.abs(y - c.y) < 2.5 && Math.abs(ox * c.fx + oz * c.fz) < c.hl + r && Math.abs(oz * c.fx - ox * c.fz) < c.hw + r) return true; } return false; },
    });
    this.crowd = new Crowd(this, {
      data, max: budget.max, cars: this.cars,
      get weather() { return sim.weather; }, get doors() { return sim.doors; }, get spots() { return sim.localSpots; },
      steer: (a, x, z, v, dt) => this.steer(a, x, z, v, dt), move: (a, dt) => this.move(a, dt), halt: (a, dt) => this.halt(a, dt),
      rejoin: (a) => { if (a.far >= 0) this.far.promote(a, 4); this.rejoin(a); }, setEdge: (a, e, dir, s) => { if (a.far >= 0) this.far.promote(a, 4); a.goal = null; a.avoid = a.veer = 0; this.setEdge(a, e, dir, s); }, flee: (a, x, z, t) => this.startFlee(a, x, z, t), release: (a) => this.interrupt(a),
      make: (x, z, ch, m, role) => this.make(x, z, ch, m, false, role), threshold: (d) => this.threshold(d),
      quip: (a, t, k) => this.quip(a, t, k, false), topic: (a) => this.topic(a), inDanger: (x, z) => this.inDanger(x, z), visible: (x, z) => this.visible(x, z),
      stacked: layered(this.levels, this.net, (x, z, y) => world.groundY(x, z, y)), trees: (x, z, r) => world.around?.trees?.(x, z, r) ?? [],
      quiet: (t) => { this.chatT = Math.max(this.chatT, t); },
    });
    this.classChange = new ClassChange(this, (x, z) => this.floorY(x, z));
    this.far = new FarCrowd(this, {
      cars: this.cars, parked: this.parked, stale: this.stale, radius: budget.radius, reach: () => this.reach, visible: (x, z) => this.visible(x, z), rng: () => this.rng(),
      choose: (a) => this.choose(a), ensure: (e) => this.ensure(e), mayCross: (c, t) => this.mayCross(c, t), queue: (a, c, n) => this.queue(a, c, n), ground: (x, z, y) => world.groundY(x, z, y),
      detour: (a) => this.detour(a), danger: () => this.danger, doors: () => this.doors, spots: () => this.localSpots,
    }, Math.max(256, budget.max * 2));
  }

  readonly far: FarCrowd;
  get count() { return this.agents.length + this.far.n; }
  everyone(): readonly Agent[] { return this.far.everyone(); }
  get populating() { return !!this.filling; }
  hurried = 0;

  reset() {
    this.far.wakeAll();
    for (const a of this.agents.slice()) this.remove(a);
    this.fillX = this.focus.x; this.fillZ = this.focus.z;
    this.filling = this.populateAll(); this.reaping = this.building = null;
    this.hx = 1e9; this.scanT = 0; this.scanX = 1e9; this.replies = []; this.danger = []; this.waiting = [];
    this.crowd.reset(); this.footing.reset(); this.fill?.reset();
    this.classChange.reset();
  }

  near(x: number, z: number, r: number): Agent[] {
    if (this.far.n) this.far.wake(x, z, r);
    const out: Agent[] = [];
    for (const a of this.agents) if ((a.position.x - x) ** 2 + (a.position.z - z) ** 2 <= r * r && !a.sheltered) out.push(a);
    for (const a of this.npcs) if ((a.position.x - x) ** 2 + (a.position.z - z) ** 2 <= r * r && !a.sheltered) out.push(a);
    return out;
  }

  update(dt: number, hour: number, weather: Weather, vehicles: readonly Vehicle[]) {
    this.time += dt; this.frame++;
    this.weather = weather;
    const f = this.focus;
    const jump = Math.abs(hour - this.lastHour);
    if (this.lastHour > -100 && Math.min(jump, 24 - jump) > 1.5) this.reset();
    this.lastHour = hour;
    if (this.frame === 1) { this.fillX = f.x; this.fillZ = f.z; }
    let seen = this.filling ? Math.hypot(f.x - this.fillX, f.z - this.fillZ) : Math.hypot(f.x - this.scanX, f.z - this.scanZ);
    if (seen > this.budget.radius * 1.2) { this.reset(); seen = 0; }

    this.began = this.budget.slice ? performance.now() : 0; this.slices = this.refreshed = 0; this.dt = dt; this.hour = hour;
    this.harvested -= dt;
    this.fill?.frame();
    if (this.filling) {
      this.gatherCars(vehicles);
      if (this.fill?.open(this.filling) ?? this.spend(this.filling)) this.filling = null;
    } else {
      if (this.world.harvest && !this.reaping) {
        const stale = this.harvested <= 0 && (this.world.solids?.() ?? 0) !== this.solids;
        if (stale || this.harvested < -8 || Math.hypot(f.x - this.hx, f.z - this.hz) > 15) this.reaping = this.reap();
      }
      if (this.reaping && this.spend(this.reaping)) this.reaping = null;
      this.scanT -= dt;
      if (seen > 20 && (seen < 80 || this.budget.slice)) {
        this.building ??= this.widen(f.x, f.z);
        if (this.spend(this.building)) { this.building = null; this.rescan(hour, weather); }
      } else if (this.scanT <= 0 || seen > 20) { this.building = null; this.rescan(hour, weather); }
      this.gatherCars(vehicles);
      if (this.frame % 6 === 0) this.trackHeld();
      this.populate(dt);
    }
    this.rehash();
    this.recovery.update(dt);
    this.crowd.update(dt, vehicles);
    this.classChange.doors.through.update(dt);
    this.footing.update(dt);
    runScrambles(this);

    const life = outlook.thin && !this.wanted ? outlook.life : null;
    life?.watch(this.agents);
    for (let i = outlook.thin && !this.wanted && !life ? -1 : this.agents.length - 1; i >= 0; i--) {
      const a = this.agents[i];
      if (!a || !a.alive) continue;
      const slow = life ? life.walks(a) : 0;
      if (life && !slow) continue;
      a.dist = len2(a.position.x - f.x, a.position.z - f.z);
      a.acc += dt;
      const every = Math.max(slow, turns(a, panicked(a.state), f.onFoot));
      if (every > 1 && (this.frame + a.id) % every !== 0 && a.acc < (every > 7 && a.dist >= 75 ? 0.4 : 0.25)) {
        if (a.coast && a.dist < 100) { a.position.x += a.coastX * dt; a.position.z += a.coastZ * dt; a.coasted += dt; a.position.y += (a.ground - a.position.y) * Math.min(1, dt * 10); }
        continue;
      }
      const step = a.acc; a.acc = 0;
      if (a.coasted > 0) { a.position.x -= a.coastX * a.coasted; a.position.z -= a.coastZ * a.coasted; a.coasted = 0; }
      a.coast = false;
      this.tick(a, step);
      if (a.alive && every > 1 && a.dist < 100 && (a.state === 'walk' || a.state === 'cross') && a.speed > 0.05) {
        const l = len2(a.velocity.x, a.velocity.z) || 1;
        a.coast = true; a.coastX = (a.velocity.x / l) * a.speed; a.coastZ = (a.velocity.z / l) * a.speed;
      }
    }
    if (!(outlook.thin && !this.wanted)) this.far.update(dt);
    this.hulls.keep(this.agents, this.cars, this.parked, f);
    for (const a of this.npcs) if (!a.npc!.actor) this.tickNpc(a, dt);
    if (this.zones.any) this.zones.update(dt);
    this.chatter(dt);
    this.began = 0;
  }

  private floorY(x: number, z: number) { return this.obs.lift(x, z, this.world.groundY(x, z, LOWEST)); }

  private spend(job: Generator<void>) {
    const ms = this.budget.slice;
    if (!ms) { while (!job.next().done); return true; }
    const end = this.began + Math.max(this.hurried, ms * clamp(this.dt * 60, 1, 3));
    if (this.slices++ && performance.now() > end) return false;
    while (!job.next().done) if (performance.now() > end) return false;
    return true;
  }
  private slices = 0; private refreshed = 0; private dt = 1 / 60; private hour = 12;

  private *reap(): Generator<void> {
    if (!this.world.harvest) return;
    const f = this.focus;
    this.solids = this.world.solids?.() ?? 0; this.hx = f.x; this.hz = f.z;
    const job = this.world.harvest(this.obs, f.x, f.y, f.z);
    if (job) yield* job;
    yield* this.obs.rails.settle(this.net, this.levels, this.obs, (x, z, y) => this.world.groundY(x, z, y));
    yield;
    if (this.net.pending.length && this.net.openPassages()) { this.grown = true; this.scanT = 0; }
    this.restock();
    this.harvested = 1.5;
  }
  private *widen(x: number, z: number): Generator<void> {
    if (this.budget.slice) yield* this.levels.surveying(x, z, this.budget.radius + 60);
    yield* this.spots.prepare(x, z, this.budget.radius + 10);
  }
  private rescan(hour: number, weather: Weather) {
    this.demand.setTime(hour, weather);
    if (this.demand.customs.any) this.followCustoms();
    if (this.agents.length && this.demand.lawn() < 0.05) for (const a of this.agents) if (a.spot?.kind === 'lawn' && !a.goal && a.timer > 8) a.timer = range(this.rng, 0.3, 8);
    if (this.far.n && this.demand.lawn() < 0.05) this.far.lingering((a) => { if (a.spot?.kind === 'lawn' && a.timer > 8) a.timer = range(this.rng, 0.3, 8); });
    this.scan();
    this.scanT = 1;
  }



  private scan(partial = false) {
    const f = this.focus, r = this.budget.radius;
    if (this.grown || Math.hypot(f.x - this.scanX, f.z - this.scanZ) > 20) {
      this.grown = false;
      this.scanX = f.x; this.scanZ = f.z;
      if (!this.budget.slice) this.levels.survey(f.x, f.z, r + 40);
      this.edges = this.net.edgesNear(f.x, f.z, r).filter((e) => e.kind !== 'crossing' && e.kind !== 'link' && e.len > 2);
      const s = this.spots.near(f.x, f.z, r, partial);
      this.localSpots = s.spots; this.doors = s.doors;
    }
    this.danger = this.danger.filter((d) => d.until > this.time);
    let people = 0;
    const raw: number[] = [], dist: number[] = [];
    for (const e of this.edges) {
      const q = e.line.sample(e.len / 2, tmp), d = len2(q.x - f.x, q.z - f.z);
      let w = d > r + e.len / 2 ? 0 : (this.demand.edge(e) * e.len) / 100;
      if (w > 0 && this.zones.any) w *= this.zones.along(e);
      raw.push(w); dist.push(d); people += w;
    }
    for (const s of this.localSpots) people += this.spots.appeal(s) * s.slots.length * 0.4 * (this.zones.any ? this.zones.share(s.x, s.z) : 1);
    const scale = Math.max(0, this.density) * (f.inside && !walkedStreet.kept ? 0.35 : 1), want = people * scale;
    this.target = Math.min(this.budget.max, Math.round(want));
    const scaleIn = want > this.budget.max ? clamp(Math.sqrt(this.budget.max / want), 0.6, 1) : 1;
    this.reach = r * scaleIn;
    let sum = 0;
    this.weights.length = 0;
    for (let i = 0; i < raw.length; i++) {
      const d = dist[i] / this.reach;
      sum += d > 1.15 ? 0 : raw[i] * (scaleIn < 1 ? 1.6 - d : 1) * (raw[i] > 0 && this.zones.any ? this.zones.boost(this.edges[i]) : 1);
      this.weights.push(sum);
    }
    this.weightSum = sum;
  }

  private visible(x: number, z: number) {
    const f = this.focus, dx = x - f.x, dz = z - f.z, d = len2(dx, dz) || 1;
    return d < 30 || (d < this.reach * 0.85 && (dx * f.fx + dz * f.fz) / d > 0.5);
  }

  private populate(dt: number) {
    const f = this.focus, r = this.budget.radius;
    for (let i = this.agents.length - 1; i >= 0; i--) {
      const a = this.agents[i], d = len2(a.position.x - f.x, a.position.z - f.z);
      if (d > r + 20 || (d > this.reach + 25 && !panicked(a.state) && !this.visible(a.position.x, a.position.z))) this.remove(a);
      else if (this.count > this.target * 1.15 + 3 && !panicked(a.state) && (this.density <= 0 || (d > 40 && !this.visible(a.position.x, a.position.z) && this.rng() < dt * 0.5))) this.remove(a);
    }
    this.spawnCredit = Math.min(this.spawnCredit + dt * (this.count < this.target * 0.7 ? 40 : 12), 6);
    while (this.spawnCredit >= 1 && this.count < this.target) {
      this.spawnCredit--;
      const roll = this.rng();
      if (roll < 0.15 && this.doors.length) this.spawnFromDoor(pick(this.rng, this.doors));
      else if (roll < 0.3 && this.localSpots.length) {
        const s = pick(this.rng, this.localSpots);
        if (!this.visible(s.x, s.z) && this.rng() < this.spots.appeal(s)) this.occupy(s);
      } else this.spawnWalker(false);
    }
  }

  private *populateAll(): Generator<void> {
    if (this.fill) { yield* this.fill.run(); return; }
    const f = this.focus;
    yield* this.reap();
    yield;
    yield* this.levels.surveying(f.x, f.z, this.budget.radius + 40);
    yield;
    yield* this.spots.prepare(f.x, f.z, this.budget.radius);
    this.rescan(this.hour, this.weather);
    this.rehash();
    const spots = this.localSpots.slice();
    const rank = new Map(spots.map((s) => [s, Math.hypot(s.x - f.x, s.z - f.z) * range(this.rng, 0.5, 1.5) * (s.custom ? -1 : s.kind === 'lawn' || (s.anchor && s.anchor !== 'seat') ? 0.25 : s.kind === 'seat' ? 0.5 : s.ch === 'night' ? 0.3 : 1)]));
    spots.sort((a, b) => rank.get(a)! - rank.get(b)!);
    const cap = this.target * (this.demand.now[CH.night] > 0.6 && this.demand.now[CH.campus] < 0.2 ? 0.4 : 0.27);
    let seated = 0;
    for (const s of spots) {
      if (this.agents.length > cap) break;
      if (s.kind === 'lawn' && seated > this.target * 0.14) continue;
      if (this.rng() < this.spots.appeal(s) * Math.min(1.5, this.density) && Math.hypot(s.x - f.x, s.z - f.z) > 2.5) {
        const n = this.agents.length;
        this.occupy(s);
        if (s.kind === 'lawn') seated += this.agents.length - n;
        yield;
      }
    }
    for (let i = 0; i < this.target * 3 && this.agents.length < this.target; i++) { this.spawnWalker(true); if (i % 8 === 0) this.rehash(); yield; }
  }

  fillHost(): FillHost {
    return {
      rng: () => this.rng, radius: this.budget.radius, levels: this.levels, reap: () => this.reap(),
      restock: () => { if (this.net.pending.length && this.net.openPassages()) this.grown = true; this.restock(); },
      scan: (partial) => { this.grown = true; if (partial) { this.demand.setTime(this.hour, this.weather); this.scan(true); } else this.rescan(this.hour, this.weather); },
      rehash: () => this.rehash(), spots: () => this.localSpots, reach: () => this.reach,
      draw: () => {
        if (this.weightSum <= 0) return null;
        const w = this.rng() * this.weightSum;
        let lo = 0, hi = this.weights.length - 1;
        while (lo < hi) { const m = (lo + hi) >> 1; if (this.weights[m] < w) lo = m + 1; else hi = m; }
        const e = this.edges[lo];
        return [e, range(this.rng, 1, e.len - 1)];
      },
      walk: (e, s) => this.spawnWalker(true, e, s), occupy: (s) => this.occupy(s), ensure: (e) => this.ensure(e),
    };
  }


  private followCustoms() {
    const c = this.demand.customs, closing = c.closing;
    for (const a of this.far.n ? this.agents.concat(this.far.all()) : this.agents) {
      const s = a.spot;
      if (!s || a.goal || a.timer <= 6) continue;
      if ((s.custom && !this.spots.appeal(s)) || (closing && s.ch === 'night')) a.timer = range(this.rng, 0.5, 6);
    }
    for (const s of this.localSpots) {
      if (s.custom?.on && this.rng() < 0.25 * this.spots.appeal(s) && !this.visible(s.x, s.z) && Math.hypot(s.x - this.focus.x, s.z - this.focus.z) < this.reach) this.occupy(s);
    }
    if (closing && this.count < this.budget.max) for (let i = 0; i < 3 && this.doors.length; i++) {
      const d = pick(this.rng, this.doors);
      if (this.demand.mix(d.x, d.z)[CH.night] > 0.5) for (let k = 0; k < 3; k++) this.spawnFromDoor(d, k);
    }
  }

  private cheer(a: Agent) {
    if ((stationary(a.state) && a.state !== 'sit') || a.state === 'greet') { a.anim = 'cheer'; a.fidget = 2; a.cheer = this.time + 2; }
  }

  private quip(a: Agent, topic: Topic, chance: number, social: boolean, heard?: (t: string) => boolean): Quip | undefined {
    const c = this.demand.customs;
    if (!c.any || a.npc || topic === 'police') return undefined;
    const p = a.position, student = a.look.outfit === 'student' || a.ch === 'campus' || a.ch === 'night' || (a.ch !== 'work' && this.demand.mix(p.x, p.z)[CH.campus] > 0.3);
    return c.quip(this.rng, p.x, p.z, topic, student, chance, social, a.spot?.custom, heard);
  }

  readonly zones = new Zones(this, {
    turn: (a) => { if (a.far >= 0) this.far.promote(a, 3); if (a.edge && !a.goal) { a.dir = -a.dir; a.s = a.edge.len - a.s; a.next = null; a.veer = a.avoid = 0; } },
    visible: (x, z) => this.visible(x, z), changed: () => { this.scanT = 0; },
  });
  private inDanger(x: number, z: number) { return this.crowd.keepOut.has(x, z, 1) || (this.zones.any && this.zones.shut(x, z)) || this.danger.some((d) => Math.hypot(d.x - x, d.z - z) < d.r); }

  private appearance(ch: Channel, m: Float32Array, jog = false): Appearance {
    const r = this.rng, campus = clamp((m[CH.campus] + m[CH.home] * 0.6 + m[CH.leisure] * 0.6 + m[CH.night]) / 1.5, 0.15, 0.9);
    const seed = Math.floor(r() * 1e9);
    if (jog || (ch === 'sport' && r() < 0.7)) return { seed, outfit: 'athlete', backpack: false };
    if (ch === 'night') return { seed, outfit: 'student', backpack: false };
    if (r() < 0.03) return { seed, outfit: 'staff', backpack: false };
    if (ch !== 'work' && r() < campus) {
      const day = this.demand.hour > 7 && this.demand.hour < 20;
      return { seed, outfit: day || r() < 0.3 ? 'student' : 'casual', backpack: r() < (day ? (ch === 'campus' ? 0.85 : 0.55) : 0.1) };
    }
    return { seed, outfit: r() < 0.06 ? 'athlete' : 'casual', backpack: r() < 0.1 };
  }

  private make(x: number, z: number, ch: Channel, m: Float32Array, jog = false, role?: string | null) {
    const a = new Agent(this.nextId++, newcomer(this.appearance(ch, m, jog), role, jog));
    a.ch = ch;
    a.position.x = x; a.position.z = z; a.position.y = a.ground = this.floorY(x, z);
    a.jogger = jog;
    const wet = this.weather === 'rain' || this.weather === 'storm';
    a.pace = jog ? range(this.rng, 2.7, 3.6) : range(this.rng, 1.15, 1.6) * (1 + this.demand.rush * 0.2) * (wet ? 1.25 : 1);
    if (wet && !jog && this.rng() < 0.2) a.pace = range(this.rng, 2.6, 3.2);
    a.nerve = range(this.rng, 0.25, 0.75);
    a.timid = this.rng() < 0.2;
    a.timer = range(this.rng, 10, 60);
    a.checkX = x; a.checkZ = z;
    a.dist = Math.hypot(x - this.focus.x, z - this.focus.z);
    this.agents.push(a);
    return a;
  }

  remove(a: Agent) {
    if (!a.alive) return;
    if (a.far >= 0) this.far.promote(a);
    a.alive = false;
    this.leaveGroup(a); this.leaveSpot(a);
    const list = a.npc ? this.npcs : this.agents, i = list.indexOf(a);
    if (i >= 0) list.splice(i, 1);
    this.world.onRemove?.(a);
  }

  private spawnWalker(initial: boolean, at?: WEdge, along = 0) {
    if (this.weightSum <= 0) return;
    let e = at!, s = along;
    if (!at) {
      const w = this.rng() * this.weightSum;
      let lo = 0, hi = this.weights.length - 1;
      while (lo < hi) { const m = (lo + hi) >> 1; if (this.weights[m] < w) lo = m + 1; else hi = m; }
      e = this.edges[lo]; s = range(this.rng, 1, e.len - 1);
    }
    const q = e.line.sample(s);
    const f = this.focus, d = Math.hypot(q.x - f.x, q.z - f.z);
    if (d > this.reach + 5 || d < 4 || (!initial && this.visible(q.x, q.z)) || this.inDanger(q.x, q.z)) return;
    if (!e.through && this.obs.hits(q.x, q.z, 0.4)) return;
    this.ensure(e);
    if (s < e.corridor!.from + 0.5 || s > e.corridor!.to - 0.5 || this.footing.closed(e)) return;
    if ((d < 80 || initial) && this.crowded(q.x, q.z, 2)) return;
    let dir = this.rng() < 0.5 ? 1 : -1;
    if (!initial && this.rng() < 0.75) dir = (f.x - q.x) * q.dx + (f.z - q.z) * q.dz > 0 ? 1 : -1;
    dir = wayOut(this.net, e, dir);
    const m = e.demand!;
    let ch = this.demand.dominant(m);
    const { customs } = this.demand;
    if (customs.any && customs.draw(q.x, q.z) > this.demand.level(m)) ch = customs.drawnChannel(q.x, q.z) ?? ch;
    const hour = this.demand.hour;
    const jog = e.kind !== 'steps' && this.rng() < (ch === 'sport' ? 0.3 : hour > 5.5 && hour < 9 ? 0.12 : 0.04);
    const social = ch === 'night' ? 0.65 : ch === 'leisure' || ch === 'food' ? 0.45 : ch === 'work' ? 0.15 : 0.32;
    let size = !jog && this.rng() < social ? (this.rng() < 0.7 ? 2 : this.rng() < 0.75 ? 3 : 4) : 1;
    if (size > 2 && ch !== 'night') { const w = bandAt(e, dir > 0 ? s : e.len - s, dir, band); if (w.max - w.min < (size === 3 ? 2.4 : 3.4) || w.hi - w.lo < 1.4) size = 2; }
    const role = e.through ? this.spots.houses.at(q.x, q.z) : null;
    const lead = this.make(q.x, q.z, ch, m, jog, role);
    lead.lane = size > 1 ? range(this.rng, 0.7, 1) : this.rng() < 0.2 ? range(this.rng, 0, 0.4) : range(this.rng, 0.35, 1);
    this.setEdge(lead, e, dir, dir > 0 ? s : e.len - s);
    this.placeOnLane(lead);
    if (size > 1) {
      lead.pace *= 0.9;
      const g: Group = { members: [lead], leader: lead };
      lead.group = g;
      for (let k = 1; k < size; k++) {
        const b = this.make(lead.position.x, lead.position.z, ch, m, false, role);
        b.group = g; g.members.push(b); b.pace = lead.pace;
        if (k === 1) { b.slotX = -0.8; b.slotZ = range(this.rng, -0.25, 0.1); }
        else if (k === 2) { b.slotX = -1.55; b.slotZ = -0.15; }
        else { b.slotX = 0; b.slotZ = -1.1; }
        this.setEdge(b, e, dir, lead.s);
        const [tx, tz] = this.slotTarget(b);
        if (!e.through && !e.clipped && (this.obs.hits(tx, tz, 0.2) || this.obs.crossesWall(lead.position.x, lead.position.z, tx, tz))) { this.remove(b); break; }
        b.position.x = tx; b.position.z = tz; b.position.y = this.obs.lift(tx, tz, this.levels.follow(e, s, tx, tz)); b.yaw = b.face = lead.yaw;
      }
    }
    if (!initial) this.far.take(lead);
  }

  private spawnFromDoor(d: Door, wave = -1) {
    const dist = Math.hypot(d.x - this.focus.x, d.z - this.focus.z);
    if (dist > this.reach) return;
    if (this.zones.any && !this.zones.admits(d.x, d.z, this.rng())) return;
    if (dist < 12 || this.inDanger(d.x, d.z) || (wave < 0 && this.crowded(d.x, d.z, 1.5))) return;
    const m = this.demand.mix(d.x, d.z);
    if (wave < 0 && this.rng() > this.demand.level(m) / 8) return;
    if (!this.threshold(d) || !this.classChange.doors.opens(d)) return;
    const role = houseRole(d.building), a = wave < 0 ? this.make(d.x, d.z, this.demand.dominant(m), m, false, role) : this.make(d.x + Math.cos(wave * 2) * 0.4, d.z + Math.sin(wave * 2) * 0.4, 'night', m, false, role);
    a.yaw = a.face = yawFromDir(d.ax - d.x, d.az - d.z);
    a.goal = { x: d.ax, z: d.az, then: 'route' };
    this.classChange.doors.through.comeOut(a, d, Math.max(0, wave) * 0.7);
  }

  private threshold(d: Door) {
    const dx = d.x - d.ax, dz = d.z - d.az, l = Math.hypot(dx, dz);
    if (this.obs.hits(d.ax, d.az, 0.3)) return false;
    let t = 0;
    for (let u = 0.25; u <= l + 0.01; u += 0.25) {
      if (this.obs.hits(d.ax + (dx * u) / l, d.az + (dz * u) / l, 0.35, undefined, true)) break;
      t = u;
    }
    if (l > 0.5 && t < l - 0.3) { if (t < 1) return false; d.x = d.ax + (dx * (t - 0.2)) / l; d.z = d.az + (dz * (t - 0.2)) / l; }
    return !this.obs.hits(d.x, d.z, 0.3) && !this.world.blocked?.(d.x, this.floorY(d.x, d.z), d.z);
  }

  private occupy(s: Spot) {
    if (this.focus.seat && s.slots.some((q) => kept(this.focus.seat, q))) return;
    if (s.slots.some((q) => q.taken) || this.inDanger(s.x, s.z) || (!s.custom && this.crowded(s.x, s.z, 1.2))) return;
    const visit = !!s.anchor && s.anchor !== 'seat', m = this.demand.mix(s.x, s.z);
    if (this.zones.any && !this.zones.admits(s.x, s.z, this.rng())) return;
    let n = s.slots.length;
    if (s.kind === 'seat') n = this.rng() < 0.6 ? 1 : n;
    else if (s.custom) n = s.kind === 'queue' ? Math.ceil(n * range(this.rng, 0.6, 1)) : n;
    else if (s.kind === 'bus' || s.kind === 'queue') n = 1 + Math.floor(this.rng() * n);
    const life = s.kind === 'lawn' ? range(this.rng, 90, 300) : visit ? range(this.rng, 20, 60) : range(this.rng, 40, 150);
    let slots = s.kind === 'seat' && !s.anchor ? s.slots : s.slots.filter((q) => (s.kind === 'seat' ? s.anchor !== 'seat' || !!this.front(s, q, s.ax, s.az) || this.footing.seats.usable(s, q) : this.open(s, q)) && (!s.anchor || this.vacant(q)));
    if (s.custom && s.kind !== 'play' && s.kind !== 'lawn' && slots.length < Math.min(2, s.slots.length)) {
      const dx = s.ax - s.x, dz = s.az - s.z;
      if (Math.hypot(dx, dz) < 8) {
        for (const q of s.slots) { q.x += dx; q.z += dz; }
        s.x = s.ax; s.z = s.az; slots = s.slots.filter((q) => this.open(s, q));
      }
    }
    if (slots.length < Math.min(2, s.slots.length) && s.kind !== 'bus' && s.kind !== 'queue' && !s.anchor) return;
    for (let i = 0; i < Math.min(n, slots.length) && this.count < this.budget.max; i++) {
      const slot = slots[i], a = this.make(slot.x, slot.z, s.ch, m, false, s.role);
      if (s.kind === 'play' && !s.custom) redress(a, { outfit: 'athlete', backpack: false });
      if (s.kind === 'lawn') redress(a, { outfit: 'student', backpack: false });
      this.settle(a, s, slot, life + range(this.rng, 0, 6), i === 0);
      a.yaw = a.face = slot.yaw;
    }
  }

  private vacant(q: Spot['slots'][number]) {
    for (const list of [this.agents, this.npcs]) for (const b of list) {
      const p = b.slot ?? b.position;
      if (Math.abs(p.x - q.x) < 0.45 && Math.hypot(p.x - q.x, p.z - q.z) < 0.45 && (q.y === undefined || Math.abs(b.position.y - q.y) < 1.5)) return false;
    }
    return !(this.far.n && this.far.stands(q.x, q.z, 0.45, q.y));
  }

  private open(s: Spot, q: { x: number; z: number }) {
    if (!this.world.blocked) return true;
    const own = s.anchor && s.prop;
    return this.footing.fits(s, q.x, q.z) && !this.obs.hits(q.x, q.z, 0.3, own) && !this.obs.crossesWall(s.ax, s.az, q.x, q.z) && !this.world.blocked(q.x, this.floorY(q.x, q.z), q.z, own);
  }

  private settle(a: Agent, s: Spot, slot: Spot['slots'][number], life: number, speaker: boolean) {
    keptLook(a); join(a, s);
    a.spot = s; a.slot = slot; slot.taken = true;
    a.goal = null; a.edge = null; a.next = null;
    a.position.x = slot.x; a.position.z = slot.z; a.position.y = a.ground = slot.y ?? this.floorY(slot.x, slot.z); a.gx = 1e9;
    a.velocity.x = a.velocity.z = 0; a.speed = 0;
    a.face = slot.yaw; a.timer = life; a.fidget = range(this.rng, 2, 7);
    a.anim = customAnim(s, slot, this.rng(), speaker);
    a.state = a.anim === 'sit' || a.anim === 'sit_ground' ? 'sit' : s.anchor ? (s.slots.length > 1 ? 'chat' : 'idle') : a.anim === 'phone' && s.mode !== 'photo' ? 'phone' : s.slots.length > 1 && s.kind !== 'bus' ? 'chat' : 'idle';
  }

  private leaveSpot(a: Agent) { if (a.slot) a.slot.taken = false; a.slot = null; a.spot = null; }

  private leaveGroup(a: Agent) {
    const g = a.group;
    if (!g) return;
    if (a.far >= 0) this.far.promote(a, 4);
    if (g.leader !== a && a.state === 'wait') a.state = 'walk';
    a.group = null;
    g.members.splice(g.members.indexOf(a), 1);
    if (g.leader === a) {
      const n = g.members[0];
      if (n) {
        g.leader = n;
        if (n.state === 'wait') n.state = 'walk';
        if (a.edge) { n.edge = a.edge; n.dir = a.dir; n.s = a.s; n.next = a.next; n.goal = null; } else if (!n.edge) n.goal = null;
        const shift = n.slotX;
        for (const m of g.members) if (m !== n) m.slotX = m.slotX - shift > -0.45 ? -0.8 : m.slotX - shift;
      }
    }
    if (g.members.length === 1) g.members[0].group = null;
  }


  private setEdge(a: Agent, e: WEdge, dir: number, s: number) {
    a.edge = e; a.dir = dir; a.s = clamp(s, 0, e.len); a.next = null; a.think = 0;
    this.ensure(e);
  }
  private loose(a: Agent) { return this.footing.loose(a); }

  private stale = new Set<WEdge>();
  private grown = false;
  private restock() {
    const fresh = this.obs.changes();
    if (!fresh.length) return;
    const cells = new Set<number>();
    for (const b of fresh) {
      const n = Math.ceil(Math.hypot(b.bx - b.ax, b.bz - b.az) / 6) || 1;
      for (let k = 0; k <= n; k++) {
        const x = b.ax + ((b.bx - b.ax) * k) / n, z = b.az + ((b.bz - b.az) * k) / n, key = cellKey(Math.floor(x / 8), Math.floor(z / 8));
        if (cells.has(key)) continue;
        cells.add(key);
        for (const e of this.net.edgesNear(x, z, 14)) if (e.corridor) this.stale.add(e);
      }
    }
    if (this.far.n) this.far.restock();
    for (const a of this.agents.slice()) {
      const { x, z } = a.position;
      if (a.spot && (a.state !== 'sit' || a.spot.kind === 'lawn') && stationary(a.state) && this.obs.hits(x, z, 0.2, a.spot.prop)) a.timer = 0;
      else if (a.dist > 30 && a.state === 'walk' && !a.goal && !this.loose(a) && this.obs.hits(x, z, 0.15, undefined, true) && !this.classChange.doors.watched(x, a.position.y, z)) this.remove(a);
    }
  }

  private calibrate(e: WEdge) {
    if (e.shift === undefined) {
      e.shift = 0;
      const at = this.world.surfaceAt;
      if (at && !e.deck && e.len >= 8 && e.kind === 'sidewalk') {
        const q = e.line.sample(e.len / 2), paved = (o: number) => /sidewalk|concrete|paver|brick|paving/.test(at(q.x - q.dz * o, q.z + q.dx * o) ?? '');
        if (!paved(0)) for (const o of [0.6, -0.6, 1.2, -1.2, 1.8, -1.8, 2.5, -2.5, 3.2, -3.2]) {
          if (paved(o) && paved(o + Math.sign(o) * 0.6) && this.obs.free(q.x - q.dz * o, q.z + q.dx * o)) { e.shift = o + Math.sign(o) * 0.4; break; }
        }
      }
    }
    this.stale.delete(e);
    e.clipped = false;
    const around = { net: this.net, obs: this.obs, surfaceAt: this.world.surfaceAt };
    e.corridor = this.footing.mend(e, measure(e, around, e.shift));
  }

  private ensure(e: WEdge) {
    if (!e.corridor) this.calibrate(e);
    else if (this.stale.size && this.stale.has(e) && !(this.budget.slice && this.began && this.refreshed && !this.fill?.opening && performance.now() > this.began + this.budget.slice * 2)) { this.refreshed++; this.calibrate(e); }
  }

  private along(a: Agent, s: number, o: Sample) {
    const e = a.edge!;
    e.line.sample(a.dir > 0 ? s : e.len - s, o);
    if (a.dir < 0) { o.dx = -o.dx; o.dz = -o.dz; }
    return o;
  }
  private home(a: Agent, b: Band) { return streamHome(a, b, streamPull(this.demand.rush)); }
  private lateral(a: Agent, e: WEdge, dir: number, s: number) {
    this.ensure(e);
    const b = bandAt(e, s, dir, band);
    const m = a.berthT > 0 ? 1 : 0;
    return passAt(this, a, e, clamp(this.home(a, b) + a.avoid, b.min - m, b.max + m));
  }
  private placeOnLane(a: Agent) {
    const e = a.edge!, o = this.lateral(a, e, a.dir, a.s), q = this.along(a, a.s, tmp);
    a.position.x = q.x - q.dz * o; a.position.z = q.z + q.dx * o;
    a.position.y = this.obs.lift(a.position.x, a.position.z, this.levels.follow(e, a.dir > 0 ? a.s : e.len - a.s, a.position.x, a.position.z));
    a.gx = 1e9;
    a.yaw = a.face = yawFromDir(q.dx, q.dz);
  }
  private endNode(a: Agent): WNode { return a.dir > 0 ? a.edge!.b : a.edge!.a; }

  private choose(a: Agent): WEdge {
    const on = straightOn(this, a);
    if (on) return on;
    const e = a.edge!, n = this.endNode(a), q = this.along(a, e.len - 0.5, tmp2), hx = q.dx, hz = q.dz;
    let best = e, total = 0;
    for (const c of n.edges) {
      if (c === e) continue;
      const fwd = c.a === n, p = c.line.sample(fwd ? Math.min(4, c.len) : Math.max(0, c.len - 4), tmp);
      let dx = p.x - n.x, dz = p.z - n.z;
      const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      let w: number;
      if (a.state === 'flee') {
        const tx = n.x - a.threatX, tz = n.z - a.threatZ, tl = Math.hypot(tx, tz) || 1;
        w = Math.pow(1.05 + (dx * tx + dz * tz) / tl, 4);
      } else {
        w = 0.25 + Math.max(0, 1 + dx * hx + dz * hz) * 1.2;
        w *= 0.5 + Math.min(this.demand.edge(c), 12) / 6;
        w *= trailWeight(a, c, n);
        w *= scrambleWeight(this, c, n, c.kind === 'crossing' ? (c.cross?.diagonal && this.signalOf(c.cross) !== 'none' ? 0.001 : 1.1) : 1);
        const f = this.focus, fx = f.x - n.x, fz = f.z - n.z, fd = Math.hypot(fx, fz) || 1;
        if (fd > this.reach * 0.5) w *= 1 + 0.6 * ((dx * fx + dz * fz) / fd);
        if (c.kind === 'cycle') w *= 0.3;
        w *= onwardWeight(a, c, n);
        if (a.mind?.errand) w *= this.crowd.living.pull(a, n, c);
        const far = fwd ? c.b : c.a;
        w *= spurWeight(this.net, a, c, n);
        w *= cornerWeight(this, a, c, n);
        if (this.zones.any) w *= this.zones.pull(c, n, a);
        if (a.mind?.errand && far.edges.length === 1 && c.len < 30) w *= 0.05;
        if (a.dist < 80) { this.ensure(c); if (c.corridor!.shut) w *= 0.01; }
      }
      if ((w = this.footing.weigh(a, c, n, w)) <= 0) continue;
      total += w;
      if (this.rng() * total < w) best = c;
    }
    return best;
  }

  private rejoin(a: Agent) {
    const p = a.position;
    const same = this.levels.near(p.x, p.z) ? (e: WEdge) => walkEdge(e) && Math.abs(this.levels.on(e, e.line.project(p.x, p.z)) - p.y) < 0.9 : walkEdge;
    const reach = (e: WEdge) => {
      if (!same(e) || this.obs.rails.crosses(p.x, p.z, e.line.sample(e.line.project(p.x, p.z), tmp2).x, tmp2.z, p.y)) return false;
      const q = e.line.sample(e.line.project(p.x, p.z), tmp2);
      return !this.obs.crossesWall(p.x, p.z, q.x, q.z);
    };
    if (this.footing.stranded(a)) return;
    let h = this.net.nearest(p.x, p.z, 30, reach) ?? (same === walkEdge ? null : this.net.nearest(p.x, p.z, 30, same)) ?? this.net.nearest(p.x, p.z, 30, walkEdge) ?? this.net.nearest(p.x, p.z, 100, walkEdge) ?? this.net.nearest(p.x, p.z, 100);
    if (!h) { this.remove(a); return; }
    if (a.state !== 'flee') h = this.footing.better(p.x, p.z, h, same) ?? h;
    const q = h.edge.line.sample(h.s, tmp);
    let dir = wayOut(this.net, h.edge, this.rng() < 0.5 ? 1 : -1);
    if (a.state === 'flee') dir = (p.x - a.threatX) * q.dx + (p.z - a.threatZ) * q.dz >= 0 ? 1 : -1;
    else if (a.mind?.errand) dir = this.crowd.living.way(a.mind.errand.field, h.edge, h.s);
    if (this.crowd.keepOut.any && a.state !== 'flee') dir = this.crowd.keepOut.way(h.edge, h.s, dir);
    this.ensure(h.edge);
    if (h.s < h.edge.corridor!.from) dir = 1; else if (h.s > h.edge.corridor!.to) dir = -1;
    this.setEdge(a, h.edge, dir, dir > 0 ? h.s : h.edge.len - h.s);
    a.goal = h.dist > 1.5 ? { x: h.x, z: h.z, then: 'route' } : null;
    if (a.state !== 'flee') a.state = h.edge.kind === 'crossing' ? 'cross' : 'walk';
  }


  private tick(a: Agent, dt: number) {
    if (a.state !== 'down' && a.state !== 'hit') this.senseCars(a, dt);
    if (a.alive && a.mind?.rider && this.crowd.riders.doors.tick(a, dt)) return;
    if (!a.alive) return;
    const seat = seatingOn(a) && !a.mind?.act ? seating(a, dt, this.obs) : null;
    if (seat === 'sit') this.settle(a, a.spot!, a.slot!, a.spot!.kind === 'lawn' ? range(this.rng, 90, 200) : range(this.rng, 20, 70), true);
    else if (!seat && a.goal && lastStep(a, dt, this.time)) {   }
    else if (!seat && !(a.mind?.act && this.crowd.tick(a, dt))) switch (a.state) {
      case 'walk': case 'cross': this.walk(a, dt, a.state === 'cross' ? Math.max(this.crowd.pace(a) * 1.2, 1.6) : this.crowd.pace(a)); break;
      case 'wait': this.wait(a, dt); break;
      case 'idle': case 'sit': case 'chat': case 'phone': this.linger(a, dt); break;
      case 'greet': this.greet(a, dt); break;
      case 'dodge': this.dodge(a, dt); break;
      case 'flee': this.flee(a, dt); break;
      case 'cower':
        this.halt(a, dt); a.anim = 'cower';
        if ((a.timer -= dt) <= 0) this.startFlee(a, a.threatX, a.threatZ, 6);
        break;
      case 'hit': case 'down': this.fallen(a, dt); break;
      case 'npc': break;
      default: { const never: never = a.state; void never; }
    }
    if (!a.alive) return;
    if (a.state !== 'down') {
      const turn = a.state === 'dodge' || a.state === 'flee' ? 12 : 7;
      const da = angleDiff(a.yaw, a.face);
      a.yaw += clamp(a.mind?.act ? Math.sign(da) * Math.min(Math.abs(da), Math.abs(da) * dt * 8 + 0.6 * dt) : da, -turn * dt, turn * dt);
    }
  }

  private halt(a: Agent, dt: number) {
    const k = Math.max(0, 1 - dt * 10);
    a.velocity.x *= k; a.velocity.z *= k;
    this.move(a, dt);
  }

  private walk(a: Agent, dt: number, pace: number) {
    const p = a.position;
    let tx: number, tz: number, speed = a.state === 'cross' ? Math.max(pace, hornRush(this, a) * 1.2) : pace;

    if (a.group && a.group.leader !== a) {
      const L = a.group.leader;
      [tx, tz] = this.slotTarget(a, dt);
      a.edge = L.edge; a.dir = L.dir; a.s = L.s;
      const d = len2(tx - p.x, tz - p.z);
      if (d > 15) { this.leaveGroup(a); this.rejoin(a); return; }
      a.state = L.state === 'cross' ? 'cross' : L.state === 'wait' && d < 0.6 ? 'wait' : 'walk';
      a.state = this.footing.trailing(a, L.edge, a.state);
      if (L.state === 'wait' || stationary(L.state) || L.state === 'greet') {
        if (d < 0.5) { this.halt(a, dt); a.face = L.state === 'wait' ? L.face : yawFromDir(L.position.x - p.x, L.position.z - p.z); a.anim = L.state === 'chat' ? 'talk' : 'idle'; if (L.mind?.act) beside(this.crowd, a, L); return; }
        speed = Math.min(pace, d * 2);
      } else {
        let fx = -Math.sin(L.yaw), fz = -Math.cos(L.yaw);
        if (L.edge && !L.goal) { const q = this.along(L, L.s + 1, tmp2); fx = q.dx; fz = q.dz; }
        tx += fx * 1.2; tz += fz * 1.2;
        const ahead = (tx - p.x) * fx + (tz - p.z) * fz;
        speed = clamp(L.speed + (ahead - 1.2) * 1.5, L.speed > 0.8 && ahead > 0 ? L.speed * 0.65 : 0, pace * 1.8 + 0.5);
      }
      if (trails(a, L, dt)) { tx = trail.x; tz = trail.z; speed = Math.max(speed, L.speed); }
      this.steer(a, tx, tz, speed, dt);
      if (L.speed > 0.8 && d > 3 && this.isStuck(a, dt) && a.stuck > 1) { this.leaveGroup(a); this.rejoin(a); }
      return;
    }

    if (a.passage) return;
    if (a.goal) {
      if (this.focus.seat && a.slot && yieldSeat(this.focus.seat, a, this.seats)) return;
      const g = a.goal, d = Math.hypot(g.x - p.x, g.z - p.z);
      if (d < (g.then === 'spot' ? 0.35 : g.then === 'via' ? 0.3 : 0.9)) {
        a.goal = null; this.footing.arrived(a);
        if (g.then === 'via') {
          const to = g.next!;
          a.goal = a.spot ? { x: to.x, z: to.z, then: 'spot', free: a.spot.prop } : { ...to, then: 'route' };
          return;
        }
        if (g.then === 'door') { this.classChange.doors.goIn(a, g); return; }
        if (g.then === 'spot' && a.spot && a.slot) { this.settle(a, a.spot, a.slot, a.spot.kind === 'lawn' ? range(this.rng, 90, 200) : a.spot.anchor && a.spot.kind !== 'seat' ? range(this.rng, 8, 30) : range(this.rng, 20, 70), true); return; }
        if (!a.edge) this.rejoin(a);
        return;
      }
      if (g.way?.out && (followOut(this, a, g.way, dt) || this.bypass.follow(a, g.way, dt))) return;
      if (!g.way && a.state !== 'flee' && !this.footing.plan(a, g)) { if (a.alive && a.goal === g) this.halt(a, dt); return; }
      if ((g.then === 'spot' || g.then === 'via') && d < 1.5) speed = Math.min(speed, 0.6 + d);
      const to = g.way ? this.footing.aim(a, g) : g;
      this.steer(a, to.x, to.z, speed, dt);
      if (this.isStuck(a, dt)) {
        if (a.state !== 'flee' && this.footing.retry(a, g)) return;
        if (g.then === 'spot' && g.free && a.spot && d < 0.8 && a.spot.kind === 'seat') { this.settle(a, a.spot, a.slot!, range(this.rng, 20, 70), true); return; }
        if (g.then === 'route' || (g.then === 'via' && !a.spot)) { if (a.stuck > 2) this.giveUp(a); return; }
        if (g.free && a.spot && this.obs.hits(p.x, p.z, R)) { a.goal = { x: a.spot.ax, z: a.spot.az, then: 'route', free: g.free }; this.leaveSpot(a); return; }
        this.leaveSpot(a); a.goal = null; this.rejoin(a);
      }
      return;
    }

    if (!a.edge) { this.rejoin(a); return; }
    const e = a.edge;
    const raw = a.dir > 0 ? a.s : e.len - a.s;
    const proj = e.line.project(p.x, p.z, Math.max(0, raw - 4), Math.min(e.len, raw + 6));
    a.s = roundBends(a, e, Math.max(a.s - 0.5, a.dir > 0 ? proj : e.len - proj), this.obs, this.net, this.loose(a));

    if (e.corridor!.approach && a.dist < 90) this.footing.approach(a, e);
    if (a.state === 'cross' && this.bypass.check(a)) return;
    if (a.state === 'walk') {
      a.timer -= dt;
      if (a.timer <= 0 || (a.timer > 3 && this.weather === 'storm' && this.rng() < dt / 1.5 && this.demand.customs.shelter)) { a.timer = range(this.rng, 15, 50); if (this.detour(a)) return; }
      if (e.kind === 'steps') speed *= 0.75;
    }

    const cor = e.corridor!, end = a.dir > 0 ? e.len - cor.to : cor.from;
    if (end > 0 && (!e.clipped || cor.barred) && e.len - a.s < end + 0.5) {
      a.dir = -a.dir; a.s = e.len - a.s; a.next = null; a.veer = a.avoid = 0;
    }
    const left = e.len - a.s;
    if (left < 6 && !a.next) a.next = this.choose(a);
    if (a.next && left < 1.2) {
      const n = this.endNode(a), c = a.next;
      if (c.kind === 'crossing' && e.kind !== 'crossing' && a.state !== 'flee' && !this.mayCross(c, 0)) {
        this.queue(a, c, n);
        return;
      }
      this.enter(a, c, n);
    } else if (a.next && left < 3.2 && a.next.kind === 'crossing' && e.kind !== 'crossing' && a.state === 'walk' && this.waitingNear(this.endNode(a)) && !this.mayCross(a.next, 0)) {
      this.queue(a, a.next, this.endNode(a));
      return;
    }
    const cur = a.edge!;
    this.ensure(cur);
    if (a.state === 'cross') speed = crossingPace(a, speed);
    if (a.dist < 60) this.plan(a, speed, dt);
    else { a.avoid = a.veer = 0; a.yield = 1; }
    if (a.berthT <= 0 || a.dist >= 60) { const rate = dt * 2.2; a.avoid += clamp(a.veer - a.avoid, -rate, rate); }
    speed *= a.state === 'flee' ? 1 : a.yield;
    const look = this.footing.look(a, cur, a.s + 1.2 + speed * 0.5, speed);
    if (look > cur.len && a.next && a.next !== cur && !(a.next.kind === 'crossing' && cur.kind !== 'crossing')) {
      const n = this.endNode(a), c = a.next, dir = c.a === n ? 1 : -1, over = Math.min(look - cur.len, c.len);
      const o = this.lateral(a, c, dir, over) * dir, q = c.line.sample(dir > 0 ? over : c.len - over, tmp);
      tx = q.x - q.dz * o; tz = q.z + q.dx * o;
      const turn = takeTurn(a, c, n, tx, tz, this.obs, this.net, this.loose(a));
      if (turn) {
        if (turn > 0) this.enter(a, c, n);
        const on = turn > 0 ? over + look - a.s : look, k = this.lateral(a, a.edge!, a.dir, on), r = this.along(a, on, tmp);
        tx = r.x - r.dz * k; tz = r.z + r.dx * k;
      }
    } else {
      const o = this.lateral(a, cur, a.dir, look), q = this.along(a, look, tmp), ext = Math.max(0, look - cur.len) * 0.3;
      tx = q.x + q.dx * ext - q.dz * o; tz = q.z + q.dz * ext + q.dx * o;
      a.s = carryPast(this, a, cur, look, tx, tz);
    }
    const back = regain(this, a, tx, tz);
    if (back === 2) return;
    if (back) { tx = regained.x; tz = regained.z; }
    this.steer(a, tx, tz, speed, dt);
    if (this.isStuck(a, dt)) {
      a.veer = range(this.rng, -1.2, 1.2); a.hold = 2; a.yield = 1;
      if (a.stuck === 2 && a.state !== 'flee' && this.footing.unstick(a)) { a.stuck = 1; return; }
      if (a.stuck === 3) { a.dir = -a.dir; a.veer = a.avoid = 0; a.s = cur.len - a.s; a.next = null; }
      if (a.stuck > 4) this.giveUp(a);
    }
  }

  private plan(a: Agent, speed: number, dt: number) {
    a.hold -= dt; a.think -= dt;
    const e = a.edge!, p = a.position, f = this.focus;
    if (a.think > 0) return;
    a.think = a.dist < 30 ? 0.15 : 0.3;
    const c = this.along(a, a.s, tmp3), dx = c.dx, dz = c.dz, rx = -dz, rz = dx;
    const here = (p.x - c.x) * rx + (p.z - c.z) * rz;
    const b = bandAt(e, a.s + 1.5, a.dir, band), home = this.home(a, b);
    const left = a.group ? Math.min(a.group.members.length > 2 && b.max - b.min >= 1.9 ? 1.5 : 0.8, (b.max - b.min) * 0.7) : 0, lo = Math.min(b.max, b.min + left), hi = b.max;
    const base = clamp(home, lo, hi);
    const obs = this.blockers;
    obs.length = 0;
    let urgent = 99;
    const look = Math.min(6, 3.5 + speed * 1.5);
    const see = (ox: number, oz: number, vx: number, vz: number, rad: number, far: number, bias: number) => {
      const ahead = ox * dx + oz * dz;
      if (ahead < -0.3 || ahead > far) return;
      const vf = vx * dx + vz * dz, closing = speed - vf;
      if (closing < 0.12 && ahead > 0.9) return;
      const t = clamp(ahead / Math.max(closing, 0.4), 0, 2);
      if (closing < 0.6 ? ahead > 3.2 : ahead > Math.max(2.5, closing * 2.2)) return;
      obs.push(here + ox * rx + oz * rz + (vx * rx + vz * rz) * t * (vf < -0.4 ? 0.2 : 0.5), rad + R + bias, ahead, vf, closing);
    };
    const ci = Math.floor((p.x + dx * 2) / HASH), cj = Math.floor((p.z + dz * 2) / HASH);
    for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) {
      const list = this.hash.get(cellKey(ci + u, cj + v));
      if (!list) continue;
      for (const o of list) {
        if (o === a || !o.alive || (a.group && o.group === a.group) || Math.abs(o.position.y - p.y) > 2) continue;
        const facing = o.velocity.x * dx + o.velocity.z * dz < -0.5;
        see(o.position.x - p.x, o.position.z - p.z, o.velocity.x, o.velocity.z, o.state === 'down' ? 0.7 : R, look, facing ? 0.12 : 0.2);
      }
    }
    if (a.state === 'walk') { const standing = this.parkedNear(p.x, p.z); if (standing.length) heedStanding(a, standing, obs, here, dx, dz, b.min, b.max); }
    const nPeople = obs.length;
    heedRider(a, obs, here, dx, dz);
    if (f.others && a.dist < 25) for (const o of f.others) see(o.position.x - p.x, o.position.z - p.z, 0, 0, 0.4, look, 0.25);

    const want = a.hold > 0 ? clamp(home + a.veer, lo, hi) : base;
    const penalty = (o: number) => {
      let sum = 0;
      for (let i = 0; i < obs.length; i += 5) {
        const gap = obs[i + 1], d = Math.max(0, obs[i] - o, o - left - obs[i]);
        if (d < gap) sum += (1 - d / gap) * (i >= nPeople ? 12 : 4) * (1.3 - Math.min(obs[i + 2], 6) / 8);
        if (obs[i + 3] < -0.4 && (here - obs[i]) * (o - obs[i]) < 0 && Math.abs(here - obs[i]) > 0.15) sum += Math.max(0, 3 - obs[i + 2] * 0.7);
      }
      return sum;
    };
    let pickO = want;
    if (obs.length && penalty(want) > 0.05) {
      let best = Infinity, lead = nPeople;
      if (nPeople === obs.length) { lead = 0; for (let i = 5; i < nPeople; i += 5) if (obs[i + 2] < obs[lead + 2]) lead = i; }
      const first = obs[lead];
      for (let o = lo; o <= hi + 0.01; o += Math.max(0.15, (hi - lo) / 16)) {
        const sd = o < first ? -1 : 1;
        const cost = penalty(o) + Math.abs(o - here) * (0.8 + Math.max(0, 3 - obs[lead + 2]) * 0.4) + Math.abs(o - base) * 0.25 + (o < b.lo || o > b.hi ? 0.2 : 0) + (a.passSide && sd !== a.passSide ? 1.2 : 0) + (sd < 0 && !a.passSide ? 0.2 : 0) + streamCost(obs, nPeople, o, here, streamPull(this.demand.rush));
        if (cost < best) { best = cost; pickO = o; }
      }
      a.passSide = pickO < first ? -1 : 1;
      a.hold = 1;
    } else if (obs.length && a.hold > 0) a.hold = Math.max(a.hold, 0.6);
    else if (a.hold <= 0) a.passSide = 0;
    a.veer = pickO - home;

    a.yield = 1;
    for (let i = 0; i < obs.length; i += 5) {
      const ahead = obs[i + 2], d = Math.abs(here - obs[i]);
      if (ahead > urgent || ahead < 0) continue;
      const blockedHere = d < 0.55 && ahead < 1.3, blockedThere = Math.abs(pickO - obs[i]) < 0.5 && ahead < 2.5;
      if (i >= nPeople && d < 0.8 && ahead < 1.6) { a.yield = Math.min(a.yield, blockedThere || Math.abs(pickO - obs[i]) < 0.7 ? 0.15 : 0.6); continue; }
      if (blockedThere && ahead < 1.8) { urgent = ahead; a.yield = clamp(Math.max(obs[i + 3], 0) / speed + (ahead > 1.1 ? 0.1 : -0.1), obs[i + 3] > 0.3 ? 0.5 : 0.6, 1); }
      else if (blockedHere && ahead < 1 && obs[i + 3] > 0.3) a.yield = Math.min(a.yield, 0.85);
    }
    if (b.max - b.min < TIGHT) edgePast(this, a, b, c, this.hash, HASH);
  }
  private blockers: number[] = [];

  private signalOf(x: Crossing) {
    const ask = this.world.walkSignal;
    if (x.ctl === undefined) {
      x.ctl = x.node && ask(x.node, x.road) !== 'none' ? { node: x.node, road: x.road } : null;
      if (!x.ctl) find: for (const j of this.net.junctionsNear(x.x, x.z, 32)) for (const a of j.arms) {
        if (Math.abs(a.dx * x.dx + a.dz * x.dz) > 0.8 && ask(a.node, a.road) !== 'none') { x.ctl = a; break find; }
      }
    }
    return x.ctl ? ask(x.ctl.node, x.ctl.road) : 'none';
  }

  private held = new Map<number, { car: Vehicle; since: number; seen: number; until: number }>();
  private trackHeld() {
    for (const c of this.parked) {
      if (c.v.driver === 'none' || c.small || !(this.world.yielding?.(c.v) || ((c.player || c.v.kind === 'bus' || this.held.has(c.v.id)) && this.someoneBefore(c)))) continue;
      const h = this.held.get(c.v.id);
      if (h) { h.car = c.v; h.seen = this.time; } else this.held.set(c.v.id, { car: c.v, since: this.time, seen: this.time, until: 0 });
    }
    for (const [id, h] of this.held) {
      if (!h.until && this.time - h.since > 8) h.until = this.time + 18;
      const v = h.car, p = v.position;
      const gone = Math.abs(v.speed || 0) > 4 && this.time - h.seen > 1.5;
      if (gone || this.time - h.seen > (h.until ? 4 : 1.5) || (h.until && this.time > h.until + 6) || Math.abs(p.x - this.focus.x) > 200) this.held.delete(id);
    }
  }
  private someoneBefore(c: Car) {
    if (c.v.driver === 'ai' && Math.abs(c.x - this.focus.x) + Math.abs(c.z - this.focus.z) > 80) return false;
    for (const a of this.far.ask(c.x + c.fx * (c.hl + 5), c.z + c.fz * (c.hl + 5), 6)) if (a.state === 'cross') return true;
    return false;
  }
  private owesGap(x: Crossing, grace: number) {
    for (const h of this.held.values()) {
      if (!h.until || this.time > h.until || this.time - h.since < 8 + grace) continue;
      const p = h.car.position, dx = x.x - p.x, dz = x.z - p.z;
      if (Math.abs(dx) > 30 || Math.abs(dz) > 30) continue;
      const fx = -Math.sin(h.car.yaw), fz = -Math.cos(h.car.yaw), ahead = dx * fx + dz * fz;
      if (ahead > -2 && Math.abs(dz * fx - dx * fz) < Math.max(10, (x.road.width || 8) * 0.8)) return true;
    }
    return false;
  }

  private enter(a: Agent, c: WEdge, n: WNode) {
    if (a.state === 'cross' && a.edge && regroup(this, a, a.edge, n, (b, x, m) => this.queue(b, x, m))) return;
    const dir = c === a.edge ? -a.dir : c.a === n ? 1 : -1;
    if (dir !== a.dir && c === a.edge) a.veer = a.avoid = 0;
    this.setEdge(a, c, dir, 0);
    if (a.state !== 'flee') a.state = c.kind === 'crossing' ? 'cross' : 'walk';
  }

  private isStuck(a: Agent, dt: number) {
    a.checkT += dt;
    if (a.checkT < 2.5) return false;
    const moved = Math.hypot(a.position.x - a.checkX, a.position.z - a.checkZ);
    a.checkT = 0; a.checkX = a.position.x; a.checkZ = a.position.z;
    if (moved > 0.8) { a.stuck = 0; return false; }
    a.stuck++;
    return true;
  }
  private giveUp(a: Agent) {
    if (a.stuck > 12 || ((!this.visible(a.position.x, a.position.z) || a.stuck > 8) && !this.classChange.doors.watched(a.position.x, a.position.y, a.position.z))) this.remove(a);
  }

  private slotTarget(a: Agent, dt = 0): [number, number] {
    const L = a.group!.leader;
    let fx = -Math.sin(L.yaw), fz = -Math.cos(L.yaw);
    if (L.edge && !L.goal) { const q = this.along(L, L.s + 1, tmp2); fx = q.dx; fz = q.dz; }
    let sx = a.slotX, sz = a.slotZ;
    if (L.state === 'wait') { sx = a.slotX < -1.2 || a.slotZ < -0.8 ? -1.5 : -0.8; sz = 0; if (this.obs.hits(L.position.x - fz * sx, L.position.z + fx * sx, R) || this.net.roadAt(L.position.x - fz * sx, L.position.z + fx * sx)) { sx = -0.6; sz = -1; } }
    else if (L.edge && L.edge.corridor) {
      const b = bandAt(L.edge, L.s + 1.5, L.dir, band), width = b.max - b.min, c = this.along(L, L.s, tmp3);
      const here = (L.position.z - c.z) * c.dx - (L.position.x - c.x) * c.dz;
      const k = a.group!.members.indexOf(a);
      if (width < 0.6) { sx = k % 2 ? -0.45 : 0; sz = -1.1 * k; }
      else if ((a.slotX < -1.2 && width < 1.9) || a.slotZ < -0.8) {
        sx = clamp(k === 3 ? here - 1.35 : b.max - here > 0.55 ? here + 0.6 : here - 0.5, b.min, b.max) - here; sz = -1.1;
      }
      else {
        if (here + sx < b.min) sx = Math.min(b.min - here, 0);
        if (-sx < 0.6 && sz > -0.8) { sx = -0.5; sz = -0.75 - 0.4 * (k - 1); }
      }
    }
    if (L.state === 'walk') { sx = tuckIn(a, sx); sz = dropBack(a, sz); }
    if (dt > 0) {
      const ease = L.state === 'wait' ? 3 : 1;
      a.formX += clamp(sx - a.formX, -dt * 1.2 * ease, dt * 1.2 * ease);
      a.formZ += clamp(sz - a.formZ, -dt * 0.4 * ease, dt * 0.8 * ease);
      sx = a.formX; sz = a.formZ;
    } else { a.formX = sx; a.formZ = sz; }
    let x = L.position.x - fz * sx + fx * sz, z = L.position.z + fx * sx + fz * sz;
    if (!L.edge?.through && (this.obs.hits(x, z, R) || (L.edge?.kind !== 'crossing' && this.net.roadAt(x, z)))) {
      const k = a.group!.members.indexOf(a);
      let hx = L.position.x - fz * sx * 0.5 + fx * sz, hz = L.position.z + fx * sx * 0.5 + fz * sz;
      if (sz > -0.8 || this.obs.hits(hx, hz, R) || this.net.roadAt(hx, hz)) {
        const back = dt > 0 ? (a.formZ = Math.min(a.formZ, Math.max(-0.4 - 0.7 * k, a.formZ - dt * 2))) : -0.4 - 0.7 * k;
        if (dt > 0) a.formX *= 0.9;
        hx = L.position.x + fx * back + fz * 0.45; hz = L.position.z + fz * back - fx * 0.45;
      }
      x = hx; z = hz;
      if (this.obs.hits(x, z, R)) { x = L.position.x - fx * 1.1; z = L.position.z - fz * 1.1; }
      if (this.obs.hits(x, z, R)) { x = L.position.x - fx * 0.6; z = L.position.z - fz * 0.6; if (this.obs.crossesWall(L.position.x, L.position.z, x, z)) { x = L.position.x; z = L.position.z; } }
    }
    if (this.obs.rails.bars(L.position, x, z)) { x = L.position.x - fx; z = L.position.z - fz; }
    if (L.edge?.deck) {
      const lv = L.position.y;
      if (this.world.groundY(x, z, lv) < lv - 1) { x = L.position.x - fx; z = L.position.z - fz; }
    }
    return [x, z];
  }

  private front(s: Spot, q: Spot['slots'][number], x: number, z: number) {
    for (const turn of FRONT) {
      const yaw = q.yaw + turn, fx = -Math.sin(yaw), fz = -Math.cos(yaw);
      for (let d = 0.6; d <= 1.3; d += 0.35) {
        const px = q.x + fx * d, pz = q.z + fz * d;
        if (!this.obs.free(px, pz, 0.32)) continue;
        if (this.obs.clearLine(q.x, q.z, px, pz, 0.25, s.prop) && this.obs.clearLine(x, z, px, pz, 0.25)) return { x: px, z: pz };
        break;
      }
    }
    return null;
  }

  private seats: SeatHost = {
    vacant: (s, q) => (s.anchor ? this.vacant(q) : s.kind === 'seat' || this.open(s, q)),
    way: (a, s, q) => {
      if (!fitsSpot(a, s)) return null;
      const p = a.position, goal: Agent['goal'] = { x: q.x, z: q.z, then: 'spot', free: s.anchor && s.prop };
      if (s.anchor !== 'seat') return this.obs.clearLine(p.x, p.z, q.x, q.z, 0.25, s.prop) ? goal : null;
      const f = this.front(s, q, p.x, p.z);
      return f && { x: f.x, z: f.z, then: 'via', next: goal, free: a.goal?.free };
    },
    leave: (a) => this.leaveSpot(a), rejoin: (a) => this.rejoin(a),
  };

  private detour(a: Agent): boolean {
    if (a.jogger || !a.edge || a.edge.through || a.edge.deck || a.dist > 90) return false;
    const p = a.position, roll = this.rng(), shelter = this.demand.customs.shelter;
    if (shelter) a.timer = 3;
    if (roll < 0.3 || shelter) {
      for (const d of this.doors) {
        if (Math.hypot(d.ax - p.x, d.az - p.z) < (shelter ? 15 : 6) && this.footing.sameSide(a, d.x, d.z) && this.threshold(d) && this.obs.clearLine(p.x, p.z, d.x, d.z, 0.25) && this.classChange.doors.takes(a, d)) {
          if (a.group) for (const m of a.group.members.slice()) { m.group = null; m.goal = { x: d.x, z: d.z, then: 'door' }; }
          a.goal = { x: d.x, z: d.z, then: 'door' };
          return true;
        }
      }
    }
    if (shelter) return false;
    if (roll < 0.65 && !a.group) {
      let tries = 0;
      for (const s of this.localSpots) {
        if (Math.abs(s.x - p.x) > 14 || Math.abs(s.z - p.z) > 14 || s.kind === 'play' || !fitsSpot(a, s) || skipPassed(a, s.x, s.z)) continue;
        const slot = freeSlot(this.focus.seat, s);
        if (!slot || this.rng() > this.spots.appeal(s) + 0.1) continue;
        if (a.spot?.mode === 'photo' || s.mode === 'pair') continue;
        if (this.zones.any && this.zones.avoids(a, slot.x, slot.z)) continue;
        if (!s.anchor && (s.kind === 'chat' || s.kind === 'party' || s.kind === 'queue' || (s.kind === 'lawn' && s.slots.length > 1)) && !s.slots.some((q) => q.taken)) continue;
        if (s.kind === 'lawn' && !this.spots.appeal(s)) continue;
        if (++tries > 6) break;
        if ((s.anchor && !this.vacant(slot)) || !this.footing.sameSide(a, slot.x, slot.z)) continue;
        let goal: Agent['goal'] = { x: slot.x, z: slot.z, then: 'spot', free: s.anchor && s.prop };
        if (s.anchor === 'seat') {
          const f = this.front(s, slot, p.x, p.z);
          if (!f) continue;
          goal = { x: f.x, z: f.z, then: 'via', next: goal };
        } else if (!this.obs.clearLine(p.x, p.z, slot.x, slot.z, 0.25, s.prop)) continue;
        if (s.kind !== 'seat' && !this.open(s, slot)) continue;
        a.spot = s; a.slot = slot; slot.taken = true;
        a.goal = goal;
        return true;
      }
    }
    if (roll > 0.93 && this.demand.weather > 0.7) {
      a.state = a.group ? 'chat' : 'phone';
      a.anim = a.group ? 'talk' : 'phone';
      a.timer = range(this.rng, 5, 14);
      return true;
    }
    return false;
  }

  private linger(a: Agent, dt: number) {
    a.timer -= dt;
    if (a.state !== 'sit') this.halt(a, dt);
    if (a.group && !a.spot) { const o = a.group.members[1].position; a.face = yawFromDir(o.x - a.position.x, o.z - a.position.z); }
    if (a.spot && (a.fidget -= dt) <= 0) {
      a.fidget = range(this.rng, 3, 8);
      if (a.state !== 'sit' && (a.spot.kind !== 'phone' || a.spot.anchor)) {
        a.anim = customAnim(a.spot, a.slot!, this.rng(), this.rng() < 0.4);
        a.face = a.slot!.yaw + (a.spot.mode === 'photo' || a.spot.anchor ? 0 : range(this.rng, -0.35, 0.35));
      }
    }
    if (a.timer > 0 || rise(a, this.obs)) return;
    a.timer = range(this.rng, 20, 60);
    a.avoid = a.veer = 0;
    if (a.spot) this.crowd.living.parting(a, a.spot);
    if (a.spot) {
      const s = a.spot, q = a.slot!;
      this.leaveSpot(a);
      a.visited = !!s.anchor && s.anchor !== 'seat';
      a.state = 'walk';
      a.goal = { x: s.ax, z: s.az, then: 'route' };
      if (s.anchor) {
        const f = s.anchor === 'seat' ? this.front(s, q, s.ax, s.az) : null;
        a.goal = f ? { x: f.x, z: f.z, then: 'via', next: a.goal, free: s.prop } : this.footing.seats.leave(s, q) ?? { ...a.goal, free: s.prop };
        return;
      }
      if (s.kind !== 'seat' && this.obs.crossesWall(a.position.x, a.position.z, s.ax, s.az)) this.rejoin(a);
    } else a.state = 'walk';
  }


  private mayCross(c: WEdge, waited: number) {
    const x = c.cross;
    if (!x) return true;
    const turn = mayScramble(this, c, waited);
    if (turn !== null) return turn;
    const sig = this.signalOf(x);
    const need = Math.max(c.len, x.road.width || 8) / 1.7;
    if (sig === 'stop' && waited < 50) return false;
    if (waited < 12 && this.crowd.street.sirenNear(x.x, x.z)) return false;
    if (tooNear(c, this.cars, waited, sig === 'walk')) return false;
    if (waited < 30 && this.held.size && this.owesGap(x, sig === 'walk' ? 4 : 0)) return false;
    if (comingThrough(c, this.cars, waited, sig === 'walk')) return false;
    for (const car of this.cars) {
      const sp = Math.abs(car.speed);
      if (sp < 0.8) continue;
      const { mx, mz } = car;
      const rx = x.x - car.x, rz = x.z - car.z, ahead = rx * mx + rz * mz, side = Math.abs(rx * -mz + rz * mx);
      if (ahead < -car.hl - 1 || side > c.len / 2 + 2) continue;
      if (Math.abs(mx * x.dx + mz * x.dz) < 0.5 && ahead > 15) continue;
      const horizon = sig === 'walk' ? 2.5 : waited > 12 ? Math.min(need, 4) : Math.min(need + 1, 8);
      if ((ahead - car.hl) / sp < horizon) return false;
    }
    return true;
  }

  private waiting: Agent[] = [];
  private waitingNear(n: WNode) { return this.waiting.length > 0 && this.waiting.some((b) => Math.abs(b.waitX - n.x) < 5 && Math.abs(b.waitZ - n.z) < 5 && b.alive && b.state === 'wait'); }

  private queue(a: Agent, c: WEdge, n: WNode) {
    a.state = 'wait'; a.timer = 0; a.yield = 1;
    const q = c.line.sample(c.a === n ? Math.min(1.5, c.len) : Math.max(0, c.len - 1.5), tmp), l = Math.hypot(q.x - n.x, q.z - n.z) || 1;
    const fx = (q.x - n.x) / l, fz = (q.z - n.z) / l, rx = -fz, rz = fx;
    if (this.waiting.length > 40) this.waiting = this.waiting.filter((b) => b.alive && b.state === 'wait');
    const line = this.waiting.filter((b) => b !== a && b.alive && b.state === 'wait' && Math.abs(b.waitX - n.x) < 8 && Math.abs(b.waitZ - n.z) < 8);
    const here = (a.position.x - n.x) * rx + (a.position.z - n.z) * rz, pal = a.group ? 0.8 : 0;
    const taken = (x: number, z: number) => line.some((b) => {
      const ox = x - b.waitX, oz = z - b.waitZ, side = ox * rx + oz * rz, along = Math.abs(ox * fx + oz * fz);
      return (along < 1.2 || Math.abs(side) < 0.45 && along < 2.4) && side > -(b.group ? 1.5 : 0.7) && side < 0.7 + pal;
    });
    const ok = (x: number, z: number) => this.obs.free(x, z, 0.35) && !this.net.roadAt(x, z, -0.2) && !this.footing.barred(x, z);
    a.waitX = a.position.x; a.waitZ = a.position.z;
    let best = Infinity;
    const phase = (a.id % 3) * 0.2;
    for (let row = 0, rows = this.footing.rows(n.x, n.z); row < rows && best === Infinity; row++) for (let k = -7; k <= 7; k++) {
      const o = k * 0.45 + (row % 2) * 0.4, back = 0.3 + row * 1.3 + phase, x = n.x + rx * o - fx * back, z = n.z + rz * o - fz * back;
      const cost = Math.abs(o - here) + Math.abs(o) * 0.3;
      if (cost >= best || taken(x, z) || playerHolds(a, this.focus, x, z) || !ok(x, z) || (pal && !ok(x - rx * pal, z - rz * pal)) || this.obs.crossesWall(a.position.x, a.position.z, x, z)) continue;
      best = cost; a.waitX = x; a.waitZ = z;
    }
    this.waiting.push(a);
    a.face = yawFromDir(fx, fz) + range(this.rng, -0.25, 0.25);
  }

  private wait(a: Agent, dt: number) {
    if (a.group && a.group.leader !== a) {
      const [x, z] = this.slotTarget(a, dt);
      if (staysBy(a, Math.hypot(x - a.position.x, z - a.position.z))) { this.halt(a, dt); a.face = curbFace(a.group.leader); a.anim = 'idle'; return; }
      this.walk(a, dt, a.pace);
      if (a.state === 'wait' && a.anim === 'idle' && a.group) a.face = curbFace(a.group.leader);
      return;
    }
    const d = Math.hypot(a.waitX - a.position.x, a.waitZ - a.position.z);
    if (toPlace(a, d)) {
      this.steer(a, a.waitX, a.waitZ, Math.min(1.2, 0.4 + d), dt);
      faceStep(a, d);
    } else { this.halt(a, dt); a.anim = a.id % 6 === 0 ? 'phone' : 'idle'; }
    a.timer += dt;
    if (!a.edge || !a.next) { a.state = 'walk'; return; }
    if ((this.frame + a.id) % 6 === 0 || dt >= 0.05) {
      if (this.mayCross(a.next, a.timer)) { if (!setsOff(a, this.time)) return; this.enter(a, a.next, this.endNode(a)); a.timer = range(this.rng, 15, 50); }
      else if (a.timer > 60) { a.dir = -a.dir; a.s = a.edge.len - a.s; a.next = null; a.state = 'walk'; a.timer = 20; }
    }
  }


  private rehash() {
    for (const c of this.hash.values()) { c.length = 0; this.pool.push(c); }
    this.hash.clear();
    const put = (a: Agent) => {
      const k = cellKey(Math.floor(a.position.x / HASH), Math.floor(a.position.z / HASH));
      let c = this.hash.get(k);
      if (!c) this.hash.set(k, (c = this.pool.pop() ?? []));
      c.push(a);
    };
    const f = this.focus, lim = this.filling ? 1e9 : 82;
    for (const a of this.agents) if (Math.abs(a.position.x - f.x) < lim && Math.abs(a.position.z - f.z) < lim) put(a);
    for (const a of this.npcs) if (a.dist < 60) put(a);
    if (this.far.n) this.far.share(put);
  }

  private crowded(x: number, z: number, r: number) {
    const i = Math.floor(x / HASH), j = Math.floor(z / HASH);
    for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) {
      const c = this.hash.get(cellKey(i + u, j + v));
      if (c) for (const b of c) if (b.alive && Math.abs(b.position.x - x) < r && Math.abs(b.position.z - z) < r) return true;
    }
    return this.far.n > 0 && this.far.crowded(x, z, r);
  }

  private steer(a: Agent, tx: number, tz: number, speed: number, dt: number) {
    const p = a.position;
    let dx = tx - p.x, dz = tz - p.z;
    const l = len2(dx, dz);
    if (l < 1e-4 || speed <= 0.01) { this.halt(a, dt); a.anim = 'idle'; return; }
    dx /= l; dz /= l;
    const rx = -dz, rz = dx;
    let side = 0, slow = 1;
    const look = 2.2 + speed * 1.2;

    const avoidOne = (ox: number, oz: number, ovx: number, ovz: number, rad: number) => {
      const ahead = ox * dx + oz * dz;
      if (ahead < -0.2 || ahead > look) return;
      const lat = ox * rx + oz * rz, closing = speed - (ovx * dx + ovz * dz);
      if (closing < 0.15 && ahead > 1) return;
      const t = clamp(ahead / Math.max(closing, 0.5), 0, 1.5), plat = lat + (ovx * rx + ovz * rz) * t * 0.6;
      const gap = rad + R + 0.15;
      if (Math.abs(plat) > gap) return;
      const dirn = Math.abs(plat) < 0.12 ? 1 : plat > 0 ? -1 : 1;
      const w = 1 - Math.max(ahead, 0) / look;
      side += dirn * w * 1.6;
      if (ahead < 1.3) slow = Math.min(slow, fol ? clamp(0.6 + ahead / 3, 0.6, 1) : clamp(0.35 + ahead / 2, 0.35, 1));
    };

    const fol = !!a.group && a.group.leader !== a;
    const lead = !!a.edge && !a.goal && (a.state === 'walk' || a.state === 'cross' || a.state === 'flee') && (!a.group || a.group.leader === a);
    if (a.dist < 60) {
      const ci = Math.floor(p.x / HASH), cj = Math.floor(p.z / HASH);
      if (!lead && a.state !== 'wait' && !threading(a) && !inFile(a)) for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) {
        const c = this.hash.get(cellKey(ci + u, cj + v));
        if (!c) continue;
        for (const b of c) {
          if (b === a || !b.alive || (a.group && b.group === a.group) || Math.abs(b.position.y - p.y) > 2) continue;
          avoidOne(b.position.x - p.x, b.position.z - p.z, b.velocity.x, b.velocity.z, b.state === 'down' ? 0.6 : R);
        }
      }
      const f = this.focus;
      if (f.others && !lead) for (const o of f.others) if (Math.abs(o.position.x - p.x) < 5 && Math.abs(o.position.z - p.z) < 5) avoidOne(o.position.x - p.x, o.position.z - p.z, 0, 0, 0.4);
      if (!a.edge?.through && (!lead || a.stuck > 0 || (a.dist < 50 && this.obs.hits(p.x + dx, p.z + dz, R))) && !this.footing.threaded(a)) {
        const blocks = this.obs.near(p.x + dx, p.z + dz), own = blocks && this.ownProp(a);
        if (blocks && a.stuck < 3) for (const b of blocks) {
          if (b.wall || (b.owner !== undefined && b.owner === own)) continue;
          const t = segT(p.x + dx, p.z + dz, b.ax, b.az, b.bx, b.bz);
          avoidOne(b.ax + (b.bx - b.ax) * t - p.x, b.az + (b.bz - b.az) * t - p.z, 0, 0, b.r);
        }
      }
      for (const c of this.cars) if (c.small && Math.abs(c.x - p.x) < 12 && Math.abs(c.z - p.z) < 12) {
        const ox = c.x + c.mx * 3 - p.x, oz = c.z + c.mz * 3 - p.z;
        avoidOne(ox, oz, 0, 0, 0.6);
      }
      const standing = this.parkedNear(p.x, p.z);
      if (!standing.length || !strolls(a)) for (const c of standing) {
        const ox = c.x - p.x, oz = c.z - p.z;
        if (Math.abs(ox) > 10 || Math.abs(oz) > 10) continue;
        const lf = clamp(-(ox * c.fx + oz * c.fz), -c.hl, c.hl), lr = clamp(-(oz * c.fx - ox * c.fz), -c.hw, c.hw);
        const qx = ox + c.fx * lf - c.fz * lr, qz = oz + c.fz * lf + c.fx * lr;
        if (qx * dx + qz * dz > 0 && Math.hypot(qx, qz) < 2.5) {
          const lat = ox * rx + oz * rz;
          side += (lat > 0 ? -1 : 1) * 2.5; slow = Math.min(slow, 0.7);
        }
      }
    }

    side = clamp(side, -2, 2);
    if (a.dist < 60 && strolls(a)) {
      const standing = this.parkedNear(p.x, p.z);
      if (standing.length) { const w = pastStanding(this, a, standing, dx, dz, l); if (w.side) { side = w.side; slow = Math.min(slow, w.slow); } }
    }
    let mx = dx + rx * side * 0.7, mz = dz + rz * side * 0.7;
    const ml = len2(mx, mz) || 1;
    mx /= ml; mz /= ml;
    let bx = 0, bz = 0, bk = 6;
    if (a.dist < 14 && this.focus.onFoot && !stepsIn(a, this.focus)) {
      const usual = this.makeWay(a, mx * speed, mz * speed, lead), round = this.cameraRoom?.make(a, mx * speed, mz * speed, lead, dt, usual);
      const { x, z, v } = round ?? usual;
      if (round) {
        bx = x * v; bz = z * v; if (v > 0) bk = 12;
        slow = Math.min(slow, round.slow);
      } else if (v > 0) {
        bx = x * v; bz = z * v; bk = 12;
        slow = Math.min(slow, v > 2 ? 0.6 : 0.85);
        if (a.dist < 1.5 && (this.focus.x - p.x) * mx + (this.focus.z - p.z) * mz > 0.6) slow = 0.2;
      } else if (v < 0) slow = Math.min(slow, 0.2);
    } else if (a.dist < 32 && !this.focus.onFoot) {
      const w = makeRoomForRider(this, a, mx * speed, mz * speed, lead);
      bx = w.x * w.v; bz = w.z * w.v; if (w.v > 0) bk = 12;
      slow = Math.min(slow, w.slow);
    }
    if (a.berthT > 0 && (a.berthT -= dt) <= 0) a.berth = 0;
    const sp = speed * slow, k = Math.min(1, dt * bk);
    a.velocity.x += (mx * sp + bx - a.velocity.x) * k;
    a.velocity.z += (mz * sp + bz - a.velocity.z) * k;
    this.move(a, dt);
    if (a.speed > 0.2) a.face = yawFromDir(a.velocity.x, a.velocity.z);
    a.anim = a.speed < 0.25 ? 'idle' : a.speed < 2.3 ? 'walk' : a.speed < 5 ? 'run' : 'sprint';
  }

  private way = { x: 0, z: 0, v: 0 };
  private makeWay(a: Agent, vx: number, vz: number, lead: boolean) {
    const w = this.way, p = a.position, f = this.focus;
    w.v = 0;
    if (Math.abs(f.y - p.y) > 2 || a.mind?.act?.go) return w;
    const ox = p.x - f.x, oz = p.z - f.z;
    let rx = f.vx - vx, rz = f.vz - vz;
    const sp = Math.hypot(rx, rz);
    if (sp < 0.4) return w;
    rx /= sp; rz /= sp;
    const ahead = ox * rx + oz * rz, lat = oz * rx - ox * rz, room = berth(this, a, sp > 3 ? 1.3 : 1.15, rx, rz, lat, ahead), t = ahead / sp;
    if (ahead < -0.2 || t > 2.2 || ahead > 13 || Math.abs(lat) >= room) return w;
    const nx = -rz, nz = rx;
    const clear = (k: number) => {
      const need = room - lat * k, x = p.x + nx * k * need, z = p.z + nz * k * need;
      if (this.obs.rails.bars(p, x, z, 0.2)) return false;
      if (this.loose(a)) return !a.edge!.deck || need < 0.6;
      if (!this.obs.free(x, z, R) || this.obs.crossesWall(p.x, p.z, x, z)) return false;
      if (a.edge?.deck && this.world.groundY(x, z, p.y) < p.y - 1) return false;
      return a.state === 'cross' || !this.net.roadAt(x, z, 0.2) || !!this.net.roadAt(p.x, p.z, 0.2);
    };
    let k = a.berth || (Math.abs(lat) < 0.12 ? -1 : lat > 0 ? 1 : -1);
    if (!clear(k)) { if (clear(-k)) k = -k; else { w.v = ahead < 2.5 ? -1 : 0; return w; } }
    a.berth = k;
    const need = room - lat * k;
    w.x = nx * k; w.z = nz * k; w.v = clamp(need / Math.max(t - 0.15, 0.25) * 1.3, 0, sp > 3 ? 3 : 1.6);
    if (a.berthT < 0.5) a.berthT = 0.8;
    if (lead && a.edge!.corridor) {
      const c = this.along(a, a.s, tmp3);
      a.veer = a.avoid = clamp((p.z - c.z) * c.dx - (p.x - c.x) * c.dz - this.home(a, bandAt(a.edge!, a.s + 1.5, a.dir, band)), -2.5, 2.5);
      a.hold = 1.5; a.passSide = 0;
    }
    return w;
  }

  private move(a: Agent, dt: number) {
    const p = a.position, ox = p.x, oz = p.z;
    p.x += a.velocity.x * dt; p.z += a.velocity.z * dt;
    if (a.dist < 60) this.separate(a);
    this.collide(a, ox, oz);
    this.obs.rails.hold(p, ox, oz);
    if (p.x !== ox || p.z !== oz) {
      const e = !a.goal && a.state !== 'dodge' ? a.edge : null;
      if (e?.deck) { a.ground = this.levels.on(e, e.line.project(p.x, p.z)); a.gx = 1e9; }
      else {
        const gap = a.dist < 20 ? 0.3 : a.dist < 60 ? 0.75 : 1.6, floors = this.obs.floors;
        const stacked = !e && this.levels.near(p.x, p.z);
        const raised = floors.any ? floors.at(p.x, p.z) : -Infinity;
        if (stacked || Math.abs(p.x - a.gx) + Math.abs(p.z - a.gz) > gap || (raised > -Infinity) !== a.raised) {
          let g = this.world.groundY(p.x, p.z, e && this.levels.near(p.x, p.z) ? LOWEST : p.y - (a.raised ? 2 : 0));
          a.raised = raised > -Infinity;
          if (raised > g) g = raised;
          if (stacked && g < p.y - 1.4) { p.x = ox; p.z = oz; g = p.y; a.velocity.x = a.velocity.z = 0; }
          a.ground = g; a.gx = p.x; a.gz = p.z;
        } else if (a.raised && Math.abs(raised - a.ground) < 0.6) a.ground = raised;
      }
      const dy = a.ground - p.y;
      if (Math.abs(dy) > 1 || a.dist > 50) p.y = a.ground; else p.y += dy * Math.min(1, dt * 14);
    }
    a.speed = dt > 0 ? len2(p.x - ox, p.z - oz) / dt : 0;
  }

  private ownProp(a: Agent) { return a.goal?.way?.by ? this.footing.spare(a) : a.goal?.free ?? (a.spot?.anchor ? undefined : a.spot?.prop); }

  private collide(a: Agent, ox: number, oz: number) {
    const p = a.position;
    for (const c of this.parkedNear(p.x, p.z)) this.pushOut(a, c);
    if (this.loose(a) || !this.obs.busy(p.x, p.z) || (a.dist > 110 && !a.goal && !this.focus.onFoot)) return;
    const onWay = !!a.edge && !a.goal;
    if (onWay && a.edge!.through) { this.footing.hold(a, ox, oz); return; }
    if (onWay && (this.obs.buildingAt(ox, oz) || this.obs.inWater(ox, oz))) return;
    this.footing.push(a, ox, oz, R, this.ownProp(a));
    if ((this.obs.buildingAt(p.x, p.z) && (onWay || !this.obs.buildingAt(ox, oz))) || (this.obs.inWater(p.x, p.z) && (onWay || !this.obs.inWater(ox, oz))) || (a.dist < this.footing.wallRange && this.obs.crossesWall(ox, oz, p.x, p.z))) { p.x = ox; p.z = oz; }
  }

  private separate(a: Agent) {
    const p = a.position, i0 = Math.floor((p.x - 1) / HASH), i1 = Math.floor((p.x + 1) / HASH), j1 = Math.floor((p.z + 1) / HASH);
    for (let u = i0; u <= i1; u++) for (let v = Math.floor((p.z - 1) / HASH); v <= j1; v++) {
      const c = this.hash.get(cellKey(u, v));
      if (!c) continue;
      for (const b of c) {
        if (b === a || !b.alive) continue;
        let dx = p.x - b.position.x, dz = p.z - b.position.z;
        const d2 = dx * dx + dz * dz;
        if (d2 >= 4 * R * R || Math.abs(b.position.y - p.y) > 1.5) continue;
        const m = slip(a, b, brush(a, b, gapBetween(this, a, b, R * 2)));
        if (d2 >= m * m) continue;
        const d = Math.sqrt(d2);
        if (d < 1e-4) { dx = Math.cos(a.id); dz = Math.sin(a.id); } else { dx /= d; dz /= d; }
        const fixed = b.npc || b.state === 'sit' || b.state === 'down';
        const k = (m - d) * (fixed ? 1 : 0.5);
        p.x += dx * k; p.z += dz * k;
      }
    }
    const f = this.focus;
    if (f.onFoot && Math.abs(f.y - p.y) < 1.5) {
      const dx = p.x - f.x, dz = p.z - f.z, d = Math.hypot(dx, dz), m = 0.7;
      if (d < m && d > 1e-4) {
        p.x += (dx / d) * (m - d); p.z += (dz / d) * (m - d);
      }
    }
  }


  private gatherCars(vs: readonly Vehicle[]) {
    this.cars.length = 0; this.parked.length = 0; this.still.clear();
    const f = this.focus, lim = this.budget.radius + 80;
    for (const v of vs) {
      const pos = v.position;
      if (!pos || Math.abs(pos.x - f.x) > lim || Math.abs(pos.z - f.z) > lim) continue;
      if (Math.abs(v.speed || 0) <= 0.8 && (Math.abs(pos.x - f.x) > 90 || Math.abs(pos.z - f.z) > 90)) continue;
      const size = v.size, fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw);
      let speed = v.speed || 0, mx = speed < 0 ? -fx : fx, mz = speed < 0 ? -fz : fz;
      const lv = v.body?.isValid?.() && v.body.isDynamic() ? v.body.linvel() : null;
      if (lv) { const l = Math.hypot(lv.x, lv.z); if (l > 1) { speed = l; mx = lv.x / l; mz = lv.z / l; } }
      const c: Car = {
        v, x: pos.x, y: pos.y, z: pos.z, fx, fz, mx, mz,
        hw: (size?.x || 1.9) / 2, hl: (size?.z || 4.5) / 2, speed,
        player: v.driver === 'player', small: v.kind === 'bike' || v.kind === 'scooter',
      };
      if (Math.abs(speed) > 0.8) {
        this.cars.push(c);
        if (v.siren && Math.abs(speed) > 8 && (this.frame + v.id) % 20 === 0) this.scatter(c);
      } else {
        this.parked.push(c);
        const m = c.hl + 4;
        for (let i = Math.floor((c.x - m) / 16); i <= Math.floor((c.x + m) / 16); i++)
          for (let j = Math.floor((c.z - m) / 16); j <= Math.floor((c.z + m) / 16); j++) {
            const k = cellKey(i, j), l = this.still.get(k);
            if (l) l.push(c); else this.still.set(k, [c]);
          }
      }
    }
  }

  private still = new Map<number, Car[]>();
  private parkedNear(x: number, z: number): Car[] { return this.still.get(cellKey(Math.floor(x / 16), Math.floor(z / 16))) ?? NO_CARS; }

  private scatter(c: Car) {
    if (this.far.n) this.far.wake(c.x + c.mx * 18, c.z + c.mz * 18, 20, 4);
    for (const a of this.agents) {
      if (a.state !== 'cross') continue;
      const ox = a.position.x - c.x, oz = a.position.z - c.z, ahead = ox * c.mx + oz * c.mz, lat = oz * c.mx - ox * c.mz;
      if (ahead > 0 && ahead < 35 && Math.abs(lat) < 5 && !calmly() && !makeRoom(this, a, c.x, c.z, c.mx, c.mz)) this.startFlee(a, c.x, c.z, 3);
    }
  }

  private hulls = new Hulls();
  private bypass = new Bypass(this, (x, z) => this.parkedNear(x, z));
  private recovery = new Recovery(this, (x, z) => this.parkedNear(x, z), (a) => this.leaveGroup(a), (a) => this.leaveSpot(a));
  private pushOut(a: Agent, c: Car) {
    if (Hulls.bent(c.v)) { this.hulls.out(c.v, a.position); return; }
    const p = a.position, ox = p.x - c.x, oz = p.z - c.z;
    if (Math.abs(ox) > c.hl + 2 || Math.abs(oz) > c.hl + 2 || Math.abs(p.y - c.y) > 2.5) return;
    const lf = ox * c.fx + oz * c.fz, lr = oz * c.fx - ox * c.fz;
    const pf = c.hl + R - Math.abs(lf), pr = c.hw + R - Math.abs(lr);
    if (pf <= 0 || pr <= 0) return;
    if (pr < pf) { const s = Math.sign(lr) || 1; p.x -= c.fz * pr * s; p.z += c.fx * pr * s; }
    else { const s = Math.sign(lf) || 1; p.x += c.fx * pf * s; p.z += c.fz * pf * s; }
  }

  private senseCars(a: Agent, dt: number) {
    const p = a.position, calm = calmly();
    let threat = false;
    if (calm) calmSense(this, a);
    for (const c of this.cars) {
      const ox = p.x - c.x, oz = p.z - c.z, sp = Math.abs(c.speed), reach = c.hl + sp * 2 + 2;
      if (Math.abs(ox) > reach || Math.abs(oz) > reach || Math.abs(p.y - c.y) > 2.5) continue;
      const { mx, mz } = c;
      const lf = ox * mx + oz * mz, lr = oz * mx - ox * mz;
      const back = clamp(-lf, 0, sp * dt), bx = ox + mx * back, bz = oz + mz * back;
      if (Math.abs(bz * c.fx - bx * c.fz) < c.hw + R * 0.8 && Math.abs(bx * c.fx + bz * c.fz) < c.hl + R * 0.8) {
        if (c.v.driver === 'ai' || refuse('pedestrian')) {
          this.pushOut(a, c);
          continue;
        }
        if (sp > (c.small ? 3.5 : 2.2)) {
          const s = Math.sign(lr) || 1, fw = sp * range(this.rng, 0.6, 0.9), sd = sp * (0.15 + 0.35 * Math.min(1, Math.abs(lr) / c.hw)) * range(this.rng, 0.7, 1.3);
          this.knock(a, mx * fw - mz * s * sd, mz * fw + mx * s * sd, c.player, 'vehicle', sp, c.v);
          return;
        }
        this.pushOut(a, c);
        continue;
      }
      if (calm || a.state === 'dodge' || lf < 0 || sp < 3) continue;
      const leap = c.player ? evade(this, a, c, lf, lr, dt) : 0;
      if (c.player && !leap) continue;
      const margin = c.hw + (c.player ? 1.1 : 0.6);
      if (!leap && Math.abs(lr) > margin) continue;
      const ttc = (lf - c.hl) / sp;
      if (ttc > (c.player ? 1.7 : 0.9) || (c.small && !c.player)) continue;
      if (!c.player && a.state !== 'cross' && !this.net.roadAt(p.x, p.z, 0, false) && this.net.roadAt(c.x, c.z, 0, false)) continue;
      threat = true;
      if (!leap && a.react < 0) a.react = a.nerve * (a.state === 'phone' ? 1.6 : 1);
      if (!leap) a.react -= dt;
      if (leap !== 2 && a.react <= 0) {
        a.react = -1;
        let s = leap || Math.sign(lr) || (this.rng() < 0.5 ? 1 : -1);
        if (!leap && this.obs.hits(p.x - mz * s * 1.5, p.z + mx * s * 1.5, R, undefined, true)) s = -s;
        this.interrupt(a);
        s = this.obs.rails.dodgeSide(p, mx, mz, lr, s, c.hw + 0.5);
        a.state = 'dodge'; a.timer = 0.75; a.dodgeX = -mz * s; a.dodgeZ = mx * s;
        a.threatX = c.x; a.threatZ = c.z;
        this.complain(a, 'dodge', 'panic', true);
        return;
      }
      break;
    }
    if (!threat && a.react >= 0) { a.react += dt * 0.5; if (a.react > 1.5) a.react = -1; }
  }

  private interrupt(a: Agent) {
    if (a.far >= 0) this.far.promote(a, 4);
    if (!panicked(a.state) && a.state !== 'greet') a.resume = a.state;
    this.leaveGroup(a); this.leaveSpot(a);
    a.goal = null; a.next = null;
    a.gx = 1e9;
  }

  private dodge(a: Agent, dt: number) {
    a.timer -= dt;
    const sp = a.timer > 0.25 ? 5.5 : 1.5;
    a.velocity.x = a.dodgeX * sp; a.velocity.z = a.dodgeZ * sp;
    this.move(a, dt);
    a.face = yawFromDir(a.dodgeX, a.dodgeZ);
    a.anim = 'sprint';
    if (a.timer <= 0) {
      if (this.crowd.street.dodged(a)) return;
      if (a.resume === 'flee' || !this.net.roadAt(a.threatX, a.threatZ, 1, false) && this.rng() < 0.5) this.startFlee(a, a.threatX, a.threatZ, 5);
      else if (!carryOn(this, a)) { a.state = 'walk'; a.timer = 20; this.rejoin(a); }
    }
  }


  knock(a: Agent, vx: number, vz: number, byPlayer: boolean, cause: HitCause, speed: number, v?: Vehicle) {
    if (refuseBy(cause, v, 'pedestrian')) return;
    if (a.far >= 0) this.far.promote(a, 4);
    if (this.time - a.lastHit < 0.4 || peacefulSpares(cause)) return;
    a.lastHit = this.time; a.hits++;
    const p = a.position;
    if (a.npc) {
      if (a.npc.opts.invulnerable) return;
      if (a.npc.actor) { a.npc.actor.hit(vx, vz, byPlayer, cause, speed, v); return; }
      a.npc.react = 0.6; a.npc.reactAnim = 'hit';
      this.world.onHit(a, byPlayer, cause, speed, v);
      this.say(a, line(this.rng, 'hit'), 'pain');
      return;
    }
    this.crowd.trouble.striking(a, byPlayer, cause);
    this.interrupt(a);
    a.resume = 'flee';
    a.react = -1;
    a.state = 'hit'; a.timer = cause === 'punch' ? 0.18 : 0.05;
    const sp = Math.hypot(vx, vz), cap = Math.min(sp, 16) / (sp || 1);
    a.velocity.x = vx * cap; a.velocity.z = vz * cap;
    a.velocity.y = cause === 'vehicle' ? clamp(speed * 0.28, 1, 5) * range(this.rng, 0.8, 1.2) : 0.8;
    a.airborne = true; a.floorY = p.y;
    a.threatX = p.x - vx; a.threatZ = p.z - vz;
    a.anim = 'hit';
    if (!startTumble(a, a.yaw, vx, vz, cause, speed, v)) { a.face = a.yaw = yawFromDir(-vx, -vz); turnFall(a, outdoors(this, p.x, p.y, p.z)); }
    this.world.onHit(a, byPlayer, cause, speed, v);
    if (a.dist < 40) this.say(a, line(this.rng, 'hit'), 'pain');
    const mild = this.crowd.trouble.nudges.struck(a, cause, speed, v, (k) => this.crowd.trouble.struck(a, cause, 0, () => this.alarm(p.x, p.z, k, 'witness')));
    const r = mild >= 0 ? mild : cause === 'vehicle' ? 28 : 16;
    if (mild < 0) this.crowd.trouble.struck(a, cause, speed, () => this.alarm(p.x, p.z, r, 'witness'));
    for (const b of this.near(p.x, p.z, r * 1.8)) {
      if (b.npc || b.group || b.spot || b.goal || b.state !== 'walk' || this.rng() < 0.5) continue;
      b.state = this.rng() < 0.4 ? 'phone' : 'idle'; b.anim = b.state === 'phone' ? 'phone' : 'idle';
      b.face = yawFromDir(p.x - b.position.x, p.z - b.position.z); b.timer = range(this.rng, 4, 9);
    }
  }

  private fallen(a: Agent, dt: number) {
    const p = a.position, v = a.velocity;
    a.timer -= dt;
    stepFallen(a, dt);
    if (a.state === 'hit' && a.timer <= 0) {
      a.state = 'down';
      a.timer = range(this.rng, 3.5, 7) + Math.max(0, Math.min(a.hits - 1, 3)) * 3;
    }
    if (a.airborne || Math.abs(v.x) + Math.abs(v.z) > 0.05) {
      const ox = p.x, oz = p.z;
      p.x += v.x * dt; p.z += v.z * dt;
      if (this.obs.push(p, R) || this.obs.crossesWall(ox, oz, p.x, p.z)) { v.x *= -0.2; v.z *= -0.2; }
      if (this.obs.rails.hold(p, ox, oz, a.floorY)) { v.x *= 0.5; v.z *= 0.5; }
      if (this.obs.buildingAt(p.x, p.z)) { p.x = ox; p.z = oz; v.x = v.z = 0; }
      let g = this.obs.lift(p.x, p.z, this.world.groundY(p.x, p.z, a.floorY));
      if (g < a.floorY - 1.4 && this.levels.near(p.x, p.z)) { p.x = ox; p.z = oz; v.x = v.z = 0; g = a.floorY; }
      a.floorY = g;
      if (a.airborne) {
        v.y -= 9.81 * dt; p.y += v.y * dt;
        if (p.y <= g) {
          p.y = g;
          this.world.onLand?.(a, -v.y);
          if (v.y < -4) { v.y *= -0.25; v.x *= 0.6; v.z *= 0.6; } else { v.y = 0; a.airborne = false; }
        }
      } else {
        p.y = g;
        const k = Math.max(0, 1 - dt * 6); v.x *= k; v.z *= k;
      }
    }
    a.speed = 0;
    a.anim = tumbleAnim(a, a.state === 'hit' ? 'hit' : lying(a));
    if (a.state === 'down' && a.timer <= 0 && !a.airborne) {
      for (const c of this.parked) this.pushOut(a, c);
      v.x = v.z = 0;
      if (this.crowd.trouble.nudges.risen(a) || this.crowd.trouble.risen(a) || rising(a)) return;
      if (a.dist < 25) this.say(a, line(this.rng, 'recover'), 'pain');
      const lay = a.anim === 'down';
      this.startFlee(a, a.threatX, a.threatZ, 8);
      if (lay) beginRise(a);
    }
  }

  attack(x: number, y: number, z: number, yaw: number): Agent | null {
    if (!peacefulStarts()) return null;
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    let best: Agent | null = null, score = Infinity;
    for (const a of this.near(x, z, 2.1)) {
      if (Math.abs(a.position.y - y) > 1.5 || a.state === 'down' || a.state === 'hit') continue;
      const dx = a.position.x - x, dz = a.position.z - z, d = Math.hypot(dx, dz) || 1e-3, cos = (dx * fx + dz * fz) / d;
      if (cos < 0.45 && d > 0.5) continue;
      const s = d - cos;
      if (s < score) { score = s; best = a; }
    }
    if (best) {
      const dx = best.position.x - x, dz = best.position.z - z, d = Math.hypot(dx, dz) || 1;
      if (this.crowd.trouble.tough(best, dx / d, dz / d)) this.world.onHit(best, true, 'punch', 3.2);
      else this.knock(best, (dx / d) * 3.2, (dz / d) * 3.2, true, 'punch', 3.2);
    } else {
      for (const a of this.near(x, z, 3.5)) if (!a.npc && !panicked(a.state) && Math.abs(a.position.y - y) < 1.5) {
        if (this.crowd.trouble.flinch(a)) continue;
        this.complain(a, 'bump', 'annoyed', true);
        if (this.rng() < 0.3) this.startFlee(a, x, z, 4);
      }
    }
    return best;
  }

  alarm(x: number, z: number, r: number, topic: Topic = 'flee') {
    if (r <= 0) return;
    this.danger.push({ x, z, r: Math.min(r, 60), until: this.time + 25 });
    if (this.danger.length > 8) this.danger.shift();
    let spoke = false;
    for (const a of this.near(x, z, r)) {
      if (a.npc) {
        if (!a.npc.opts.invulnerable && Math.abs(a.position.y - this.focus.y) < 3 && a.npc.react <= 0 && a.npc.indoor === !!this.focus.inside) { a.npc.react = 4; a.npc.reactAnim = 'cower'; }
        continue;
      }
      if (a.state === 'down' || a.state === 'hit' || this.focus.inside) continue;
      const d = Math.hypot(a.position.x - x, a.position.z - z);
      if (!spoke && a.dist < 18 && this.time > this.alarmSayT && a.reaction !== 'fight') { spoke = true; this.alarmSayT = this.time + 1.5; this.say(a, line(this.rng, topic), 'panic'); }
      if (a.state === 'flee') { a.threatX = x; a.threatZ = z; a.timer = Math.max(a.timer, 6); continue; }
      if (this.crowd.trouble.witness(a, x, z, d, r)) continue;
      if (a.timid && d < r * 0.5) { this.interrupt(a); a.state = 'cower'; a.timer = range(this.rng, 1.5, 3.5); a.threatX = x; a.threatZ = z; a.anim = 'cower'; }
      else this.startFlee(a, x, z, range(this.rng, 7, 13));
    }
  }

  private startFlee(a: Agent, x: number, z: number, t: number) {
    this.interrupt(a);
    a.state = 'flee'; a.timer = t; a.threatX = x; a.threatZ = z; a.stuck = 0; a.checkT = 0;
    const raised = a.edge?.deck && !a.goal;
    a.edge = null;
    if (raised) { this.rejoin(a); return; }
    if (escape(this, a)) return;
    let dx = a.position.x - x, dz = a.position.z - z;
    const d = Math.hypot(dx, dz);
    if (d < 0.1) { dx = Math.cos(a.id); dz = Math.sin(a.id); } else { dx /= d; dz /= d; }
    const j = range(this.rng, -0.6, 0.6), c = Math.cos(j), s = Math.sin(j);
    const ex = dx * c - dz * s, ez = dx * s + dz * c;
    for (const len of [8, 5, 3]) {
      const gx = a.position.x + ex * len, gz = a.position.z + ez * len;
      if (this.obs.clearLine(a.position.x, a.position.z, gx, gz, 0.25) && !this.obs.rails.crosses(a.position.x, a.position.z, gx, gz, a.position.y)) { a.goal = { x: gx, z: gz, then: 'route' }; return; }
    }
    this.rejoin(a);
  }

  private flee(a: Agent, dt: number) {
    if (holdRise(a, dt)) return;
    a.timer -= dt;
    const sp = 4.4 + (a.id % 7) * 0.22;
    if (cornered(this, a, dt, sp)) return;
    if (a.goal) {
      const g = a.goal;
      if (Math.hypot(g.x - a.position.x, g.z - a.position.z) < 1 || this.isStuck(a, dt)) { if (joined(a)) return; a.goal = null; a.edge = null; a.stuck = 0; this.rejoin(a); const r = a.goal as Agent['goal']; if (r && this.obs.crossesWall(a.position.x, a.position.z, r.x, r.z)) a.timer = Math.min(a.timer, 2); }
      else this.steer(a, g.x, g.z, sp, dt);
    } else this.walk(a, dt, sp);
    if (a.alive && a.timer <= 0 && a.edge?.kind !== 'crossing') {
      a.state = 'walk'; a.timer = range(this.rng, 20, 40); a.next = null; a.stuck = 0;
    }
  }

  horn(v: Vehicle) {
    if (this.crowd.street.bell(v)) return;
    const fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw);
    let spoke = false;
    for (const a of this.near(v.position.x, v.position.z, 25)) {
      if (a.npc || panicked(a.state)) continue;
      const dx = a.position.x - v.position.x, dz = a.position.z - v.position.z, ahead = dx * fx + dz * fz, lat = dz * fx - dx * fz;
      if (ahead < 0 || Math.abs(lat) > 3) continue;
      if ((a.state === 'cross' || this.net.roadAt(a.position.x, a.position.z, 0, false)) && hornAnswer(this, a, v, ahead)) {
        if (!spoke) { spoke = true; this.complain(a, 'horn', 'annoyed', true); }
        continue;
      }
      if (!spoke) { spoke = true; this.complain(a, 'horn', 'annoyed', true); }
      if (honked(this, a, v.speed || 0)) continue;
      if (calmly()) { calmHorn(this, a, v); continue; }
      if (a.state === 'cross' || this.net.roadAt(a.position.x, a.position.z, 0, false)) {
        const s = Math.sign(lat) || 1;
        this.interrupt(a); a.state = 'dodge'; a.timer = 0.7; a.dodgeX = -fz * s; a.dodgeZ = fx * s; a.threatX = v.position.x; a.threatZ = v.position.z;
      }
    }
    this.crowd.street.horn(v);
  }

  crash(x: number, z: number, force = 10, y = this.focus.y) {
    this.crowd.trouble.crash(x, z, y, force);
  }

  busArrived(stop: TransitStop, bus?: Vehicle) {
    const s = this.localSpots.find((q) => q.stop?.id === stop.id);
    if (!s) return;
    let dx = s.x, dz = s.z;
    if (bus) {
      const fx = -Math.sin(bus.yaw), fz = -Math.cos(bus.yaw), f = (bus.size?.z ?? 12) / 2 - 1.5, r = (bus.size?.x ?? 2.6) / 2 + 0.8;
      const x = bus.position.x + fx * f - fz * r, z = bus.position.z + fz * f + fx * r;
      if (Math.hypot(x - s.x, z - s.z) < 25) { dx = x; dz = z; }
    }
    this.far.wakeWhere((a) => a.spot === s);
    this.crowd.riders.doors.arrive(bus, s, dx, dz);
    for (const a of this.agents) {
      if (a.spot !== s || a.goal || !stationary(a.state)) continue;
      this.complain(a, 'busArrive', 'chatter');
      if (this.rng() < 0.75) this.crowd.riders.board(a, bus, dx, dz);
    }
    const m = this.demand.mix(dx, dz), n = Math.floor(this.rng() * 4 * clamp(this.demand.level(m) / 5, 0.3, 1) + this.crowd.riders.extra(dx, dz, this.demand.level(m)));
    for (let i = this.crowd.riders.doors.keep(n); i < n && this.crowd.riders.space(dx, dz); i++) {
      const a = this.make(dx + range(this.rng, -0.6, 0.6), dz + range(this.rng, -0.6, 0.6), this.demand.dominant(m), m);
      a.yaw = a.face = yawFromDir(s.ax - dx, s.az - dz);
      a.goal = { x: s.ax, z: s.az, then: 'route' };
      this.crowd.riders.alighted(a);
    }
  }


  say(a: Agent, text: string, kind: SayKind) { text = spokenBy(a, text); if (a.far >= 0) this.far.sync(a); a.lastSaid = this.time; this.overhearing.note(text, this.time); this.crowd.heard(a, kind); this.world.onSay(a, text, kind); }

  private complain(a: Agent, t: Topic, kind: SayKind, urgent = false) {
    if (a.dist > 18 || this.time - a.lastSaid < (urgent ? 3 : 8)) return;
    if (urgent) { if (this.time < this.alarmSayT) return; this.alarmSayT = this.time + 1.2; }
    else if (this.time - this.lastBump < 4) return;
    this.lastBump = this.time;
    this.say(a, (t === 'busArrive' ? this.quip(a, t, 0.4, false)?.text : undefined) ?? line(this.rng, t), kind);
  }
  private lastBump = -10;

  talkTo(a: Agent) {
    if (a.far >= 0) this.far.promote(a, 6);
    if (a.npc) { this.say(a, this.npcLine(a), 'greet'); return; }
    if (panicked(a.state)) return;
    this.crowd.talk.talk(a);
  }

  private greet(a: Agent, dt: number) {
    this.halt(a, dt);
    a.face = yawFromDir(this.focus.x - a.position.x, this.focus.z - a.position.z);
    a.timer -= dt;
    a.anim = a.cheer > this.time ? 'cheer' : a.timer > 1.5 ? 'wave' : 'talk';
    if (a.timer <= 0) { a.state = a.resume; a.timer = a.saved; if (a.state === 'phone') a.anim = 'phone'; else if (stationary(a.state)) a.anim = 'idle'; }
  }

  private topic(a: Agent): Topic {
    const r = this.rng(), h = this.demand.hour;
    if (a.jogger) return r < 0.5 ? 'jog' : 'sport';
    if (a.spot?.custom) return a.ch;
    if (a.state === 'phone') return 'phone';
    if (a.grounded && this.weather !== 'rain' && this.weather !== 'storm') return 'lawn';
    if (a.state === 'wait' && r < 0.5) return 'wait';
    if (a.spot?.kind === 'bus' && r < 0.7) return 'bus';
    if (this.wanted > 0 && r < 0.4) return 'police';
    if (r < 0.25) {
      if (this.weather === 'rain' || this.weather === 'storm' || this.weather === 'snow') return this.weather;
      if (this.demand.rush > 0.3 && a.ch === 'campus') return 'rush';
      if (h > 5 && h < 9) return 'morning';
      if (h < 5 && a.ch !== 'night') return 'late';
      if (this.weather === 'clear' && h > 9 && h < 18) return 'sunny';
    }
    return a.ch === 'leisure' && r > 0.6 ? 'campus' : a.ch;
  }

  private chatter(dt: number) {
    for (let i = this.replies.length - 1; i >= 0; i--) {
      const q = this.replies[i];
      if ((q.t -= dt) > 0) continue;
      if (this.crowd.speaking) { this.replies.splice(i, 1); continue; }
      this.replies.splice(i, 1);
      if (q.a.alive && !panicked(q.a.state) && q.a.dist < 12) { if (q.with?.alive) this.crowd.living.turn([q.a, q.with], q.a, !!q.laugh); this.say(q.a, q.text, 'chatter'); if (stationary(q.a.state) && q.a.state !== 'sit') q.a.anim = 'talk'; if (q.cheer) this.cheer(q.a); }
    }
    if ((this.chatT -= dt) > 0) return;
    this.chatT = 1;
    const f = this.focus;
    if (!f.onFoot) return;
    const cands = this.near(f.x, f.z, 8.5).filter((a) => !panicked(a.state) && this.time - a.lastSaid > 25 && Math.abs(a.position.y - f.y) < 2.5
      && (a.npc ? !a.npc.indoor === !f.inside && a.npc.anim === 'talk' : !f.inside));
    if (!cands.length) return;
    let social = cands.filter((a) => a.group || a.state === 'chat' || (a.spot?.kind === 'lawn' && a.spot.slots.length > 1) || a.state === 'phone' || a.npc);
    const seen = social.filter((a) => (a.position.x - f.x) * f.fx + (a.position.z - f.z) * f.fz > 1);
    if (seen.length) social = seen;
    const a = social.length && this.rng() < 0.85 ? pick(this.rng, social) : this.rng() < 0.35 ? pick(this.rng, cands) : null;
    if (!a) return;
    const other = a.group?.members.find((m) => m !== a) ?? (a.spot && a.spot.slots.length > 1 ? cands.find((b) => b !== a && b.spot === a.spot) : undefined);
    const topic: Topic = this.demand.customs.shelter && !a.npc ? 'storm' : this.topic(a);
    const closing = topic === 'night' && this.demand.customs.closing;
    const place = a.state === 'phone' || closing ? undefined : a.spot?.place ?? (this.rng() < 0.15 ? this.placeNear(a) : undefined);
    const talk = this.overhearing.choose(this.rng, this.time, {
      topic: closing ? 'late' : topic, own: a.ch, pair: !!other, place, night: a.ch === 'night',
      local: (heard) => this.quip(a, topic === 'lawn' ? 'leisure' : topic, closing ? 1 : 0.45, !!other, heard),
    });
    if (!talk) { this.chatT = 3; return; }
    this.say(a, talk.text, 'chatter');
    if (a.state === 'chat') { a.anim = 'talk'; a.fidget = 3; }
    if (talk.cheer) this.cheer(a);
    if (other) this.crowd.living.turn([a, other], a, false);
    if (other && talk.reply) this.replies.push(talk.duo
      ? { a: other, t: range(this.rng, 3.1, 3.8), text: talk.reply, laugh: talk.laugh, with: a }
      : { a: other, t: talk.cheer ? 1.2 : range(this.rng, 2.2, 3.2), text: talk.reply, cheer: talk.cheer });
    this.chatT = this.overhearing.gap(this.rng) / clamp(cands.length / 6, 0.8, 1.5);
  }

  private placeNear(a: Agent) {
    if (a.ch !== 'food' && a.ch !== 'night') return undefined;
    for (const b of this.data.businesses ?? []) if (Math.abs(b.at[0] - a.position.x) < 60 && Math.abs(b.at[1] - a.position.z) < 60 && businessChannel(b) === a.ch) return b.name;
    return undefined;
  }


  host() { return { world: this.world, levels: this.levels, ensure: (e: WEdge) => this.ensure(e) }; }

  spawnNpc(at: V3, yaw: number, opts: NpcOptions = {}): Agent {
    const seed = Math.floor(this.rng() * 1e9);
    const mine = isActorHeld(opts), own: Appearance | null = mine ? { seed, outfit: 'casual', ...opts.appearance } : null;
    if (!mine) opts = settledNpc(opts, opts.appearance?.seed ?? seed);
    const a = new Agent(this.nextId++, { ...(own ?? opts.appearance!) });
    if (own) a.owned(own); else if (onlyDrawn(opts)) noteDrawn(a);
    const inside = this.focus.building, b = inside && inPolygon(inside.polygon, at.x, at.z) ? inside : this.obs.buildingAt(at.x, at.z);
    const y = Number.isFinite(at.y) ? at.y : this.world.groundY(at.x, at.z, Math.hypot(at.x - this.focus.x, at.z - this.focus.z) < 60 ? this.focus.y : LOWEST);
    const anim = opts.anim ?? 'idle';
    a.npc = { yaw: yaw || 0, anim, opts, indoor: opts.indoor ?? !!b, building: b?.id, greeted: -100, look: 0, hidden: false, react: 0, reactAnim: 'hit' };
    a.position = { x: at.x, y, z: at.z };
    a.state = 'npc'; a.name = opts.name; a.anim = anim; a.yaw = a.face = yaw || 0;
    a.dist = Math.hypot(at.x - this.focus.x, at.z - this.focus.z);
    this.npcs.push(a);
    return a;
  }

  private npcLine(a: Agent) {
    const o = a.npc!.opts;
    return o.lines?.length ? pick(this.rng, o.lines) : line(this.rng, a.look.outfit === 'staff' ? 'staff' : 'greet');
  }

  private tickNpc(a: Agent, dt: number) {
    const n = a.npc!, f = this.focus, p = a.position;
    a.dist = Math.hypot(p.x - f.x, p.z - f.z);
    if (a.dist > 80) return;
    const seated = n.anim === 'sit' || isSeatActivity(n.anim) || n.anim === 'drive' || n.anim === 'ride' || n.anim === 'down';
    let close = f.onFoot && a.dist < 4.5 && Math.abs(f.y - p.y) < 1.8 && n.indoor === !!f.inside;
    if (close && n.indoor && this.world.walled) {
      if (this.time > n.look) { n.look = this.time + 0.4; n.hidden = this.world.walled(p, f); }
      close = !n.hidden;
    }
    const social = n.opts.greet ?? (!seated && (n.anim === 'idle' || n.anim === 'talk' || n.anim === 'wave' || n.anim === 'interact'));
    const acts = n.opts.acts;
    if (acts && acts.length > 1 && n.react <= 0 && (n.shift = (n.shift ?? 6 + (a.id % 5)) - dt) <= 0) {
      n.shift = 6 + ((a.id * 7 + Math.floor(this.time)) % 6);
      n.anim = acts[(acts.indexOf(n.anim) + 1) % acts.length];
    }
    if (n.opts.gestures) lounge(a, this.crowd, dt);
    a.face = n.yaw; a.anim = n.anim;
    if (n.react > 0) {
      a.anim = seated || n.anim === 'sit_ground' ? keepSeated(a, this.crowd) : n.reactAnim; n.react -= dt;
      if (n.react <= 0 && n.reactAnim === 'hit') { n.react = 3; n.reactAnim = 'cower'; }
    } else if (close && social && !n.opts.reserved) {
      if (!seated) a.face = yawFromDir(f.x - p.x, f.z - p.z);
      if (this.time - n.greeted > 45 && (n.opts.name || n.opts.lines || a.look.outfit === 'staff')) { n.greeted = this.time; this.say(a, this.npcLine(a), 'greet'); }
      if (!seated && this.time - a.lastSaid < 2.5) a.anim = 'talk';
    }
    if (calmly()) calmNpc(this, a, dt);
    a.yaw += clamp(angleDiff(a.yaw, a.face), -5 * dt, 5 * dt);
  }
}
guardCrowd(Sim.prototype);
