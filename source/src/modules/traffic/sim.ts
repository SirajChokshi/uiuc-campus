import { street as walkedStreet } from '../../core/hillclimb/walkin-street.ts';
import { gapTaken } from './ntraffic2/gap.ts';
import { heedCourse, readsCourse, skidOn, watchCourse } from './drive-popin/course.ts';
import type { Clearance, Mover } from './drivers/clearance.ts';
import { cruiseLane, cruiseMoves } from './drivers/cruise.ts';
import type { Road } from '../../core/data.ts';
import { takeTurns } from './ntraffic2/beside.ts';
import type { VehicleKind } from '../vehicles/api.ts';
import { goRound, rounding } from './ncross/around.ts';
import { Behavior } from './behavior/behavior.ts';
import { letPlayerBy } from './bugtraffic/rightofway.ts';
import { brakeRoom, tooLate } from './bugtraffic/beside.ts';
import { comer, upstream } from './bugtraffic/lookout.ts';
import { easeTo, Foresight, type Guide, type Hold } from './behavior/foresight.ts';
import { shunTraps, trapped } from './njam/trap.ts';
import { Inflow } from './behavior/inflow.ts';
import type { Mood } from './behavior/mood.ts';
import { roomAside } from './ntraffic2/pullover.ts';
import { swingAhead } from './njam/pullout.ts';
import { Slips } from './behavior/slips.ts';
import { keptOut } from './ngarage/scramble.ts';
import { crossingBusy } from './ntraffic2/pathends.ts';
import { edgePast } from './njam/squeeze.ts';
import { maySkid, settle, temper, unwind } from './behavior/smooth.ts';
import { hobbled } from './drive-jams/hobble.ts';
import { fresh } from './drive-hooks/index.ts';
import type { Helm, HelmOps, Helms } from './cabby-chauffeur/hook.ts';
import type { Zones } from './drive-hooks/zones.ts';
import { along, carry, cornerSpeed, round, type Rounding } from './bugtraffic/corner.ts';
import { pulledAway } from './njam/pulledaway.ts';
import { dayFactor, handling, pickBike, pickCar, weatherFactor, type Handling } from './fleet.ts';
import { BIKE, BUS, CAR, type Edge, type Group, type Hit, type Lane, type LaneGraph, type Move, type Turn } from './graph.ts';
import { farSide } from './njam/farside.ts';
import { steerAcross, steerPace } from './bugactors/steerout.ts';
import { passOnPath, pastWalker, rollingPast } from './ndoor1/pass.ts';
import { queueing } from './nstuck/queue.ts';
import { Buckets, settleDriver } from './hillclimb/sctraffic.ts';
import { clamp, sample, wrap, yawOf } from './path.ts';
import { squeezeSide } from './ntraffic2/squeeze.ts';
import { findRoute, goalHits, startHits, type Route } from './route.ts';
import { routed, serves, shut, sorting, wayOut } from './ntraffic2/arrows.ts';
import { ringed } from './njam/ring.ts';
import { beyondLeader, brakeFor, lineHeld, lineRoom, watchCrossers } from './ntraffic2/crossers.ts';

export type Signal = 'green' | 'yellow' | 'red' | 'none';

export interface Body {
  x: number; z: number; y?: number;
  vx: number; vz: number;
  hl: number; hw: number;
  dx: number; dz: number;
  kind: 'ped' | 'player' | 'vehicle' | 'crash';
  player?: boolean;
  ai?: boolean;
  siren?: boolean;
  crossing?: boolean;
  far?: { readonly x: number; readonly z: number } | null;
  dwelling?: boolean;
  crew?: boolean;
  turn?: 'left' | 'right' | null;
  guide?: Guide | null;
  ref?: unknown;
  mover?: Mover; road?: { x: number; z: number; on: boolean };
}

export interface Host {
  spawn(a: Agent): boolean;
  visit?(a: Agent): boolean;
  remove(a: Agent): void;
  honk(a: Agent): void;
  signal(node: string, road: Road): Signal;
  visible(x: number, z: number, bike?: boolean): boolean;
  facing?(): { x: number; z: number };
  hour(): number;
}

export interface Limits {
  radius: number; cars: number; bikes: number;
  view?: number;
  slice?: number;
}

export interface Trip {
  x: number; z: number;
  edges: Edge[];
  i: number;
  goal: Hit;
  speed?: number;
  urgent: boolean;
  done: (ok: boolean) => void;
  planned: number;
  updated: number;
  chase: boolean;
}

export type Wait = 'none' | 'queue' | 'red' | 'stop' | 'yield' | 'ped' | 'blocked' | 'held';

const A = sample(), B = sample(), C = sample();
const none: Body[] = [];

export class Agent {
  id: number;
  kind: VehicleKind;
  cls: number;
  h: Handling;
  hl = 2.25; hw = 0.95;
  lane: Lane;
  s: number;
  v = 0;
  acc = 0;
  x = 0; y = NaN; z = 0; yaw = 0; dx = 0; dz = -1;
  ox = 0; oz = 0; oyaw = 0;
  shift = 0; shiftGoal = 0; shiftV = 0;
  glide = 0; glideFrom = 0; glideAt = 0; glideLen = 1; slope = 0;
  glideSrc: Lane | null = null;
  intend: Lane | null = null;
  blink: Turn | null = null;
  blinkUntil = 0;
  changedAt = -10;
  yawRate = 0; yawBody = 0;
  plan: Lane[] = [];
  held: Lane[] = [];
  prev: Lane | null = null;
  prev2: Lane | null = null;
  rounding: Rounding | null = null;
  pace = 1;
  nerve = 0.5;
  ambient = true;
  cruising = false;
  mover: Mover | undefined = undefined; crawl = 0; brisk = false; flank = 0; flanked = 0;
  trip: Trip | null = null;
  parked = false;
  coast = 0;
  siren = false;
  wait: Wait = 'none';
  leader: Agent | null = null;
  blocker: Body | null = null;
  still = 0;
  atLight = false;
  inbound = false;
  yielding: Hold | null = null; yieldAt = 0;
  brakeUntil = 0;
  shave = 0;
  sorted: Edge | null = null;
  owed = 0; want = 0; room = Infinity; roomV = 0;
  stuck = 0;
  stopAt = 0; stopDone = false;
  arrivedAt = -1;
  queued: Group | null = null;
  push = 0;
  seen: Agent | null = null;
  honkAt = 0;
  think = 0;
  react = 0;
  halt = 0;
  pull = 0;
  pullFrom = -99; pullSeen = -99;
  age = 0;
  dead = false;
  body: unknown = null;
  indicator: Turn | null = null;
  passing: Body | null = null;
  scanGap = Infinity; scanV = 0;
  heldGreen = -9;
  heldGate: Group | null = null;
  mood: Mood | null = null;
  helm: Helm | null = null;
  get off() { return this.shift !== 0 || this.ox !== 0 || this.oz !== 0 || this.glide !== 0 || this.mood?.wide === true; }

  constructor(id: number, kind: VehicleKind, lane: Lane, s: number) {
    this.id = id; this.kind = kind; this.lane = lane; this.s = s; this.h = handling(kind);
    settleDriver(this);
    this.cls = kind === 'bike' || kind === 'scooter' ? BIKE : kind === 'bus' ? BUS : CAR;
    if (this.cls === BIKE) { this.hl = 0.9; this.hw = 0.35; }
  }
}

const CYCLE = 50;
function fallbackSignal(g: Group, phase: number, t: number): Signal {
  const u = (t + g.offset + phase * (CYCLE / 2)) % CYCLE;
  return u < 19 ? 'green' : u < 22.5 ? 'yellow' : 'red';
}

const offCell = (x: number, z: number) => (Math.floor(x / 40) + 2048) * 4096 + Math.floor(z / 40) + 2048;
const flowOf = (e: Edge) => e.density * Math.min(e.lanes.length, 3);
const queueOf = (l: Lane) => (l.shared ?? l).agents;
const sameTrack = (a: Lane, b: Lane) => (a.shared ?? a) === (b.shared ?? b);

function enlist(a: Agent) {
  const q = queueOf(a.lane);
  let i = q.length;
  while (i > 0 && q[i - 1].s < a.s) i--;
  q.splice(i, 0, a);
}
function delist(a: Agent) {
  const q = queueOf(a.lane), i = q.indexOf(a);
  if (i >= 0) q.splice(i, 1);
}

function idm(a: number, b: number, v: number, v0: number, gap: number, dv: number, s0: number, T: number) {
  const des = s0 + Math.max(0, v * T + (v * dv) / (2 * Math.sqrt(a * b)));
  const r = gap === Infinity ? 0 : des / Math.max(gap, 0.1);
  const f = v / Math.max(v0, 0.1), f2 = f * f;
  return a * (1 - f2 * f2 - r * r);
}

export class Sim {
  g: LaneGraph;
  host: Host;
  rng: () => number;
  agents: Agent[] = [];
  time = 0;
  density = 1;
  limits: Limits;
  focus = { x: 0, z: 0 };
  bodies: Body[] = [];
  speedK = 1; headK = 1; bikeK = 1;
  stats = { spawned: 0, removed: 0, recovered: 0 };
  target = { cars: 0, bikes: 0 };
  private nextId = 1;
  private fill = true;
  private owed = 0; private owedMiss = 0; private owedFill = false;
  private tick = 0;
  private spawnAcc = 0; private surveyed = 0; private surveyedD = 0;
  private lastFocus = { x: NaN, z: NaN };
  private cand: { e: Edge; w: number; b: number }[] = [];
  private candW = 0; private candB = 0;
  private grid = new Buckets<Agent>();
  private sirens: { x: number; y?: number; z: number; dx: number; dz: number; v: number; by?: Agent }[] = [];

  life = new Behavior(this, {
    cruise: (a, e) => this.cruise(a, e),
    laneFree: (a, to, k) => this.laneFree(a, to, k),
    moveTo: (a, to, k) => this.moveTo(a, to, k),
    askLane: (a, to, k) => this.askLane(a, to, k),
    sideClear: (a, sft, span, skip) => {
      const was = a.blocker;
      a.blocker = skip ?? was;
      const ok = this.sideClear(a, sft, span);
      a.blocker = was;
      return ok;
    },
    extend: (a) => this.extend(a),
    glide: (a, from, len) => this.startGlide(a, from, len),
    ahead: (a, d, out) => this.ahead(a, d, out),
    bodies: (x, z, r, out) => this.bodiesAround(x, z, r, out),
    sinceJunction: (a) => this.sinceJunction(a),
    enlist: (a, on) => (on ? enlist(a) : delist(a)),
    despawn: (a) => this.despawn(a),
    inView: (x, z) => this.flow.ahead(x, z),
  });

  constructor(g: LaneGraph, host: Host, rng: () => number, limits: Limits = { radius: 320, cars: 120, bikes: 30 }) {
    this.g = g; this.host = host; this.rng = rng; this.limits = limits;
    this.slips = Slips.of(g);
  }

  get ambientCount() { let n = 0; for (const a of this.agents) if (a.ambient) n++; return n; }
  setWeather(w: string, wet: number) { [this.speedK, this.headK, this.bikeK] = weatherFactor(w, wet); }
  refill() { this.fill = true; }
  get filling() { return this.fill || (this.owed > 0 && this.owedFill); }
  hurried = 0;


  zones: Zones | null = null;
  resurvey() { this.surveyed = -9; }

  add(kind: VehicleKind, lane: Lane, s: number, v = 0, ambient = true, visit = false): Agent | null {
    if (this.zones && ambient && !this.zones.admits(lane, s)) return null;
    const a = new Agent(this.nextId++, kind, lane, s);
    if (visit) {
      a.cls = CAR; this.pose(a, 0);
      if (!this.host.visit?.(a)) { this.nextId--; return null; }
    }
    a.pace = a.cls === BIKE ? 0.8 + this.rng() * 0.4 : 0.9 + this.rng() * 0.24;
    if (a.cls !== BIKE && this.rng() < 0.06) a.pace += 0.15;
    a.nerve = this.rng();
    a.v = v; a.ambient = ambient; a.think = this.rng() * 0.5;
    if (ambient && a.cls === CAR) this.life.dress(a);
    this.pose(a, 0);
    if (ambient && !visit && !this.host.spawn(a)) return null;
    enlist(a);
    this.agents.push(a);
    return a;
  }

  drop(a: Agent) {
    if (a.dead) return;
    a.dead = true;
    delist(a);
    this.unreserve(a);
    this.leaveQueue(a);
    const t = a.trip;
    a.trip = null;
    t?.done(false);
    a.helm?.gone();
  }

  private despawn(a: Agent) {
    this.stats.removed++;
    this.drop(a);
    this.host.remove(a);
  }


  update(dt: number) {
    if (dt <= 0) return;
    this.time += dt;
    this.tick++;
    const f = this.focus;
    if (Math.hypot(f.x - this.lastFocus.x, f.z - this.lastFocus.z) > 150) this.fill = true;
    this.spawnAcc -= dt;
    if (this.fill || (this.spawnAcc <= 0 && this.owed <= 0)) {
      this.spawnAcc = 0.25;
      this.lastFocus.x = f.x; this.lastFocus.z = f.z;
      this.populate(this.fill);
      this.fill = false;
    } else if (this.owed > 0) this.populate(this.owedFill, true);

    this.bodyGrid.clear();
    for (const b of this.bodies) this.bodyGrid.push(this.bcell(b.x, b.z), b);
    this.grid.clear();
    this.offGrid.clear();
    for (const l of this.leaving) l.leaving!.length = 0;
    this.leaving.length = 0;
    this.sirens.length = 0;
    this.anyOff = false;
    for (const a of this.agents) {
      if (a.dead) continue;
      this.grid.push(this.cell(a.x, a.z), a);
      if (a.off) {
        this.anyOff = true; this.offGrid.push(offCell(a.x, a.z), a);
        if (a.glideSrc && Math.abs(a.glide) > a.hw * 0.7) {
          const out = (a.glideSrc.leaving ??= []);
          if (!out.length) this.leaving.push(a.glideSrc);
          out.push(a);
        }
      }
      if (a.siren && a.v > 1.5 && !a.parked) this.sirens.push({ x: a.x, y: a.y, z: a.z, dx: a.dx, dz: a.dz, v: a.v, by: a });
    }
    for (const b of this.bodies) if (b.siren) { const v = b.vx * b.dx + b.vz * b.dz; if (v > 2) this.sirens.push({ x: b.x, y: b.y, z: b.z, dx: b.dx, dz: b.dz, v }); }

    this.life.update(dt);
    this.fore.update(dt);
    watchCourse(this, dt);
    this.clearance?.update(dt);
    const slice = dt < 0.04 ? 3 : 1;
    for (let i = 0; i < this.agents.length; i++) {
      const a = this.agents[i];
      if (a.dead) continue;
      if (slice > 1 && (this.tick + a.id) % slice !== 0 && a.ambient && a.age > 0.5 && a.owed < 0.07 && (a.x - f.x) ** 2 + (a.z - f.z) ** 2 > 130 * 130) this.carryOn(a, dt);
      else if (walkedStreet.kept && walkedStreet.far && (this.tick + a.id) % 4 !== 0 && a.ambient && a.age > 0.5 && a.owed < 0.6 && !a.trip?.urgent && (a.x - f.x) ** 2 + (a.z - f.z) ** 2 > walkedStreet.far) this.carryOn(a, dt);
      else this.drive(a, dt);
    }
    this.zones?.tend();
    if (this.agents.some((a) => a.dead)) this.agents = this.agents.filter((a) => !a.dead);
  }

  private bodyGrid = new Buckets<Body>();
  private bcell(x: number, z: number) { return (Math.floor(x / 48) + 2048) * 4096 + Math.floor(z / 48) + 2048; }
  private bodiesAround(x: number, z: number, r: number, out: Body[]) {
    out.length = 0;
    if (!this.bodies.length) return out;
    const i1 = Math.floor((x + r) / 48), j0 = Math.floor((z - r) / 48), j1 = Math.floor((z + r) / 48);
    for (let i = Math.floor((x - r) / 48); i <= i1; i++) for (let j = j0; j <= j1; j++) {
      this.bodyGrid.into((i + 2048) * 4096 + j + 2048, out);
    }
    return out;
  }

  private cell(x: number, z: number) { return (Math.floor(x / 16) + 2048) * 4096 + Math.floor(z / 16) + 2048; }
  around(x: number, z: number, r: number, fn: (a: Agent) => void) {
    const i0 = Math.floor((x - r) / 16), i1 = Math.floor((x + r) / 16), j0 = Math.floor((z - r) / 16), j1 = Math.floor((z + r) / 16);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      this.grid.each((i + 2048) * 4096 + j + 2048, fn);
    }
  }


  private survey() {
    const R = this.limits.radius, { x, z } = this.focus;
    this.cand = []; this.candW = this.candB = 0; this.inflow.length = 0;
    for (const e of this.g.edgesNear(x, z, R)) {
      if (!(e.roam & (CAR | BIKE)) || e.internal || this.slips.has(e)) continue;
      const l = e.lanes[0] ?? e.bike;
      if (!l || (l.len < 6 && e.portal >= 0) || (e.portal > 0 && l.len < 30 && !(e.roam & BIKE))) continue;
      const n = Math.max(1, Math.min(12, Math.ceil(l.len / 25)));
      let inside = 0;
      for (let i = 0; i < n; i++) { l.path.at(((i + 0.5) / n) * l.len, A); if ((A.x - x) ** 2 + (A.z - z) ** 2 < R * R) inside++; }
      if (!inside) continue;
      const km = (l.len * inside) / n / 1000;
      if (e.roam & CAR && e.portal < 0) { const q = l.path.at(0, A); if (Math.hypot(q.x - x, q.z - z) < R) this.inflow.push(e); }
      const zk = this.zones ? this.zones.weight(e) : 1;
      const w = e.roam & CAR ? flowOf(e) * km * zk : 0;
      const b = e.roam & BIKE && e.bike ? e.bikeDensity * km * zk : 0;
      if (w + b <= 0) continue;
      this.candW += w; this.candB += b;
      this.cand.push({ e, w: this.candW, b: this.candB });
    }
    if (this.feeding) this.flow.survey();
    const h = this.host.hour(), d = Math.max(0, this.density);
    this.target.cars = this.zones ? this.zones.budget(Math.round(this.candW * dayFactor(h) * d), this.limits.cars) : Math.min(this.limits.cars, Math.round(this.candW * dayFactor(h) * d));
    this.target.bikes = Math.min(this.limits.bikes, Math.round(this.candB * dayFactor(h, true) * this.bikeK * d));
  }

  private populate(all: boolean, more = false) {
    const slice = this.limits.slice, end = slice ? performance.now() + Math.max(this.hurried, all ? slice * 2 : slice) : Infinity;
    if (!more && (all || this.time - this.surveyed > 2 || this.surveyedD !== this.density)) { this.survey(); this.surveyed = this.time; this.surveyedD = this.density; }
    const R = this.limits.radius, { x, z } = this.focus;
    let cars = 0, bikes = 0, culled = 0;
    const crowd = this.feeding && !all && this.flow.rush > 0.3 && this.agents.length > this.target.cars;
    for (const a of this.agents) {
      if (a.dead || !a.ambient) continue;
      const d = Math.hypot(a.x - x, a.z - z), bike = a.cls === BIKE;
      const away = (d > R * 1.05 && (a.age > 8 || d > R * 1.25) && !(a.inbound && this.flow.keeps(a.x, a.z, d, a.age))) || (crowd && !bike && this.flow.left(a.x, a.z, d));
      const surplus = bike ? bikes >= this.target.bikes * 1.2 + 2 : cars >= this.target.cars * 1.15 + 3;
      const gone = !more && (this.density === 0 || (all ? d > R : d > R * 1.6 || (culled < (crowd ? 6 : 3) && (away || (surplus && d > 60)) && !fresh(a, this.time) && !this.host.visible(a.x, a.z, bike))));
      if (gone) { this.despawn(a); culled++; continue; }
      if (bike) bikes++; else cars++;
    }
    let quota = this.target.cars;
    if (this.feeding && !more) {
      if (all) this.flow.rest();
      else if (this.flow.gates.length && quota > 0) {
        const want = Math.round(this.candW * dayFactor(this.host.hour()) * Math.max(0, this.density));
        const level = (quota / Math.max(want, 1)) * dayFactor(this.host.hour()) * this.density * this.speedK;
        cars += this.flow.feed(level * clamp(1 + 4 * (1 - cars / quota), 0.4, 2), Math.min(this.limits.cars, Math.ceil(quota * 1.1) + 2) - cars, 3, level / this.speedK);
        quota = Math.floor(quota * (0.6 + 0.4 * this.flow.travel - 0.6 * Math.min(1, this.flow.rush * 2)));
      }
    }
    const short = quota + this.target.bikes - cars - bikes;
    let budget = more ? this.owed : all ? 600 : clamp(Math.ceil(short / 6), 2, 8), misses = more ? this.owedMiss : 0;
    this.owed = 0;
    while (budget > 0 && misses < (all ? 300 : 10 + budget * 3) && (cars < quota || bikes < this.target.bikes)) {
      const bike = cars >= quota || (bikes < this.target.bikes && this.rng() < 0.25);
      if (this.spawnOne(bike, all)) { if (bike) bikes++; else cars++; budget--; } else misses++;
      if (slice && performance.now() > end) { this.owed = budget; this.owedMiss = misses; this.owedFill = all; return; }
    }
  }

  private spawnOne(bike: boolean, anywhere: boolean): boolean {
    const total = bike ? this.candB : this.candW;
    if (total <= 0) return false;
    const r = this.rng() * total;
    let lo = 0, hi = this.cand.length - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if ((bike ? this.cand[m].b : this.cand[m].w) < r) lo = m + 1; else hi = m; }
    const feed = !anywhere && !bike && this.inflow.length && !this.feeding && this.rng() < 0.3;
    const e = feed ? this.drawEdge(this.inflow) : this.cand[lo].e, lane = bike ? e.bike! : e.lanes[Math.floor(this.rng() * e.lanes.length)];
    const entering = !anywhere && !bike && e.portal < 0;
    if (!lane || (entering ? lane.len < 1 : lane.len < 6) || (!bike && this.feeding && trapped(e, this.focus))) return false;
    const s = entering ? Math.min(1, lane.len / 2) : 3 + this.rng() * (lane.len - 6);
    if (!entering && lane.converge > 0 && lane.len - s < lane.converge + 15) return false;
    lane.path.at(s, A);
    const R = this.limits.radius;
    const d = Math.hypot(A.x - this.focus.x, A.z - this.focus.z);
    if (d > R || d < (anywhere ? 14 : 70)) return false;
    if (!anywhere && this.host.visible(A.x, A.z, bike)) return false;
    if (!anywhere && !bike && (this.flow.ahead(A.x, A.z) || (this.feeding && this.flow.trails(A.x, A.z)))) return false;
    const gapNeed = anywhere ? (bike ? 6 : 16) : bike ? 6 : 12;
    if (!this.roomOn(lane, s, gapNeed)) return false;
    for (const b of this.bodies) {
      const rx = b.x - A.x, rz = b.z - A.z;
      if (Math.abs(rx) < 20 && Math.abs(rz) < 20 && Math.abs(rx * A.dx + rz * A.dz) < 16 && Math.abs(rz * A.dx - rx * A.dz) < 3) return false;
    }
    if (!anywhere && d > R * 0.5 && (!this.feeding || bike || this.flow.travel > 0.5) && (A.dx * (this.focus.x - A.x) + A.dz * (this.focus.z - A.z)) / d < -0.2 && this.rng() < 0.8) return false;
    const roomy = !bike && !!this.host.visit && e.rank >= 2 && e.laneW > 2.8 && s > 9 && lane.len - s > 12 && this.roomOn(lane, s, 20) && !this.agents.some((o) => o.ambient && o.kind === 'bus');
    const a = (roomy ? this.add('bus', lane, s, 0, true, true) : null) ?? this.add(bike ? pickBike(e, this.rng) : pickCar(e, this.host.hour(), this.rng), lane, s);
    if (!a) return false;
    this.stats.spawned++;
    a.v = Math.min(this.cruise(a, e) * 0.75, 2 + (lane.len - s) * 0.3);
    return true;
  }

  private slips: Slips;
  private flow = new Inflow(this);
  fore = new Foresight(this, (a, d, out) => this.ahead(a, d, out));
  clearance: Clearance | null = null;
  readonly way = { ahead: (a: Agent, d: number, out: typeof A) => along(a, d, out, this.laid), despawn: (a: Agent) => this.despawn(a) };
  private get feeding() { return !!this.limits.view && !!this.host.facing; }
  private inflow: Edge[] = [];

  private drawEdge(list: Edge[]): Edge {
    let total = 0;
    for (const e of list) total += flowOf(e);
    let r = this.rng() * total;
    for (const e of list) if ((r -= flowOf(e)) <= 0) return e;
    return list[list.length - 1];
  }

  roomOn(l: Lane, s: number, r: number) {
    for (const o of queueOf(l)) if (Math.abs(o.s - s) < r + o.hl) return false;
    return s >= Math.min(r, l.len / 3) || !l.edge.from.group?.active.length;
  }


  helms: Helms | null = null;
  readonly helmOps: HelmOps = { park: (a) => this.park(a), free: (a) => { this.unreserve(a); this.leaveQueue(a); }, tripLane: (a, l, e, i) => this.tripLane(a, l, e, i), validQueue: (a) => this.validQueue(a) };

  private cruise(a: Agent, e: Edge) {
    if (a.helm) return a.helm.cruise(e);
    const t = a.trip;
    if (t?.speed) return t.speed;
    if (a.cls === BIKE) return a.h.top * 0.85 * a.pace;
    if (t?.urgent) return Math.min(a.h.top, Math.max(e.speed * 1.9, 22));
    if (a.mood?.act === 'rage') return Math.min(a.h.top, Math.max(e.speed * 2, 25));
    const v = Math.min(a.h.top, e.speed * a.pace) * this.speedK;
    return this.helms ? this.helms.hurry(a, v) : v;
  }

  private options(a: Agent, e: Edge) {
    return e.moves.filter((m) => (m.to.cls & a.cls) && (a.cls === BIKE ? m.to.bike : m.to.lanes.length));
  }

  private choose(a: Agent, lane: Lane): Lane | null {
    const e = lane.edge, t = a.trip;
    if (t) {
      let i = t.i;
      for (const l of a.plan) if (!l.src) i++;
      const next = t.edges[i + 1];
      if (t.edges[i] !== e || !next) return null;
      const m = e.moves.find((q) => q.to === next);
      if (!m) return null;
      return a.helm ? a.helm.link(lane, this.g.link(lane, m)) : this.g.link(lane, m);
    }
    if (!a.ambient && !a.cruising) return null;
    if (e.portal > 0 && a.cls !== BIKE) return null;
    const all = a.cruising ? cruiseMoves(this.options(a, e)) : this.options(a, e);
    let opts = all.filter((m) => m.to.roam & a.cls);
    if (!opts.length) opts = all;
    if (this.zones && !(opts = this.zones.moves(a, lane, opts)).length) return null;
    if (a.cls !== BIKE && this.feeding) opts = shunTraps(e, opts, this.focus);
    const slips = this.slips;
    if (a.cls !== BIKE && opts.length > 1 && opts.some((m) => !slips.allows(lane, m))) { const fit = opts.filter((m) => slips.allows(lane, m)); if (fit.length) opts = fit; }
    let best: Lane | null = null, total = 0;
    const weigh = (m: Move, l: Lane) => {
      const turn = slips.turn(m), to = slips.toward(m);
      let w = (turn === 'straight' ? 6 : turn === 'right' ? 1.2 : turn === 'left' ? 0.9 : 0.05) * (slips.share(m) || 1);
      w *= to.count ? clamp(0.75 + flowOf(to) * 0.06, 1, 2.6) : 1 + Math.max(0, to.rank - 1) * 0.3;
      if (m.to.road.name && m.to.road.name === e.road.name) w *= 1.8;
      if (a.cls === BIKE && (m.to.bikeDensity >= 5)) w *= 2.5;
      if (!l.legal) w *= 0.01;
      if (l.legal && turn === 'straight' && l.group && e.rank >= 3 && l.dst!.feeders && lane.index + m.shift !== l.dst!.index && !e.to.minor) w *= 0.3;
      if (a.hl > 3 && m.to.rank < 3) w *= 0.2;
      if (m.turn === 'left' && !(lane.turns && !lane.turns.includes('through'))) w *= queueOf(lane).length > 1 ? (e.lanes.length > 1 ? 0.5 : 0.25) : e.control === 'signal' ? 0.7 : 0.8;
      const jam = queueOf(l.dst!)[queueOf(l.dst!).length - 1];
      if (jam && jam.v < 1 && jam.s < 15 && l.dst!.len > 15) w *= 0.3;
      if (a === this.life.rager) return 1e-6 + this.life.steer(a, m, l);
      if (this.zones) w *= this.zones.weigh(a, m.to);
      return w;
    };
    const legal = opts.filter((m) => this.g.link(lane, m).legal);
    if (legal.length) opts = legal;
    for (const m of opts) {
      const l = this.g.link(lane, m), w = weigh(m, l);
      total += w;
      if (this.rng() * total < w) best = l;
    }
    return best && this.freest(a, best);
  }

  private freest(a: Agent, l: Lane) {
    const m = l.move!, from = l.src!, to = m.to;
    if (a.cls === BIKE || m.turn !== 'straight' || to.lanes.length <= from.edge.lanes.length || !l.legal || l.len < 10) return l;
    const load = (q: Lane) => queueOf(q).reduce((n, o) => n + (o.v < 3 ? 2 : 1), 0);
    let pickL = l.dst!, low = load(pickL) + this.rng() * 2.2;
    for (const d of to.lanes) {
      const by = d.index - l.dst!.index, other = by ? from.edge.lanes[from.index + by] : undefined;
      if (Math.abs(by) !== 1 || (d.turns && !d.turns.includes('through')) || (other && this.g.link(other, m).dst === d)) continue;
      const c = load(d) + this.rng() * 2.5;
      if (c < low) { low = c; pickL = d; }
    }
    return pickL === l.dst ? l : this.g.linkTo(from, pickL, m);
  }

  private tripLane(a: Agent, lane: Lane, edges: Edge[], i: number): Lane {
    const e = lane.edge;
    if (e !== edges[i] || a.cls === BIKE || e.lanes.length < 2) return lane;
    const early = e.approach && routed(this.g, lane, edges, i);
    if (early) return early;
    let dist = 0;
    for (let k = i; k < edges.length - 1 && dist < 160; k++) {
      const m = edges[k].moves.find((q) => q.to === edges[k + 1]);
      if (!m) break;
      if (k === i && edges[k].lanes.some((l) => l.turns)) {
        if (this.g.link(lane, m).legal) return lane;
        return e.lanes.filter((l) => this.g.link(l, m).legal).sort((p, q) => Math.abs(p.index - lane.index) - Math.abs(q.index - lane.index))[0] ?? lane;
      }
      if (m.turn !== 'straight') return m.turn === 'right' ? e.lanes[e.lanes.length - 1] : e.lanes[0];
      dist += edges[k + 1].center.len;
    }
    if (dist < 160 && i + 3 >= edges.length && !a.trip?.urgent) return e.lanes[e.lanes.length - 1];
    return lane;
  }

  private extend(a: Agent) {
    let ahead = a.lane.len - a.s;
    for (const l of a.plan) ahead += l.len;
    const need = Math.max(70, a.v * 5);
    let guard = 0;
    while ((ahead < need || (a.plan[a.plan.length - 1] ?? a.lane).edge.internal) && guard++ < 14 && a.plan.length < 24) {
      const last = a.plan[a.plan.length - 1] ?? a.lane;
      if (last.dst) { a.plan.push(last.dst); ahead += last.dst.len; continue; }
      const l = this.choose(a, last);
      if (!l) break;
      a.plan.push(l);
      ahead += l.len;
    }
  }


  signalFor(e: Edge): Signal {
    if (e.litAt === this.time) return e.lit;
    e.litAt = this.time;
    const s = this.lookup(e);
    if (s !== e.lit) { if (s === 'green') e.greenAt = e.lit === 'red' ? this.time : -9; e.lit = s; }
    return s;
  }

  private lookup(e: Edge): Signal {
    const g = e.to.group;
    if (!g || e.internal) return 'none';
    if (!g.lead || this.time > g.leadAt) {
      g.leadAt = this.time + (g.external ? 30 : 10);
      g.lead = [null, null];
      g.external = false;
      for (const o of g.entries) if (o.cls !== BIKE && this.host.signal(o.signalKey, o.signalRoad ?? o.road) !== 'none') { g.external = true; g.lead[o.phase] ??= o; }
    }
    if (g.external) {
      if (farSide(e)) return 'none';
      const own = e.cls !== BIKE ? this.host.signal(e.signalKey, e.signalRoad ?? e.road) : 'none';
      if (own !== 'none') return own;
      const same = g.lead[e.phase], cross = g.lead[1 - e.phase];
      if (same) return this.host.signal(same.signalKey, same.signalRoad ?? same.road);
      if (cross) return this.host.signal(cross.signalKey, cross.signalRoad ?? cross.road) === 'red' ? 'none' : 'red';
      return 'none';
    }
    return g.signalled ? fallbackSignal(g, e.phase, this.time) : 'none';
  }

  private leaveQueue(a: Agent) {
    if (!a.queued) return;
    const w = a.queued.waiting, i = w.indexOf(a);
    if (i >= 0) w.splice(i, 1);
    a.queued = null; a.arrivedAt = -1; a.stopDone = false; a.stopAt = 0;
  }

  private unreserve(a: Agent) {
    for (const l of a.held) {
      const act = l.group?.active;
      if (act) { const i = act.indexOf(a); if (i >= 0) act.splice(i, 1); }
    }
    a.held = [];
  }

  private reserve(a: Agent, links: Lane[]) {
    for (const l of links) { a.held.push(l); if (!l.group!.active.includes(a)) l.group!.active.push(a); }
  }

  private rel(o: Agent, link: Lane): number {
    if (o.lane === link) return o.s;
    let d = o.lane.len - o.s;
    for (const l of o.plan) { if (l === link) return -d; d += l.len; }
    return Infinity;
  }

  private chainFrom(a: Agent, k: number, out: Lane[]): number {
    out.length = 0;
    let i = k;
    for (; i < a.plan.length; i += 2) {
      const l = a.plan[i];
      out.push(l);
      const next = a.plan[i + 2];
      if (!next?.group || !l.dst!.group) break;
      out.push(l.dst!);
    }
    return i + 1;
  }

  private exitRoom(a: Agent, k: number, need: number): Agent | null {
    let d = 0;
    for (let i = k; i < a.plan.length && d < need; i++) {
      const l = a.plan[i], q = queueOf(l), tail = q[q.length - 1];
      if (tail && tail !== a) return tail.v < 2.5 && d + tail.s - tail.hl < need ? tail : null;
      d += l.len;
    }
    return null;
  }

  private priority(a: Agent, link: Lane, sig: Signal) {
    if (a.trip?.urgent) return 1000;
    if (this.helms && this.helms.waved(a)) return this.helms.rank(a);
    const e = link.src!.edge, t = link.move!.turn;
    const turn = t === 'straight' ? 4 : t === 'right' ? 2 : t === 'left' ? 0 : -2;
    if (sig === 'red') return -200 + turn;
    if (sig !== 'none') return turn + (a.cls === BIKE && t === 'straight' ? 1 : 0);
    const ctl = e.control === 'stop' || e.control === 'yield' ? -100 : 0;
    return (e.roundabout ? 50 : 0) + ctl + e.rank * 10 + turn;
  }

  private linkChain: Lane[] = [];
  private otherChain: Lane[] = [];

  private gate(a: Agent, k: number, dist: number, dt: number): Wait | null {
    const link = a.plan[k], g = link.group!, e = link.src!.edge;
    const urgent = !!a.trip?.urgent, relax = a.push > 0;
    const commit = Math.max(3, (a.v * a.v) / 10 + 1.5);
    let sig: Signal = urgent || e.internal ? 'none' : this.signalFor(e);
    if (this.helms && this.helms.waved(a)) { sig = this.helms.light(a, sig); a.stopDone = true; }
    const turn = link.move!.turn;

    const sneak = (sig === 'yellow' || sig === 'red') && this.time - a.heldGreen < 4 && a.queued === g;
    if (sneak) { if (sig === 'yellow') a.heldGreen = this.time - 0.5; sig = 'green'; }

    if (!relax) {
      if (sig === 'yellow' && dist > ((a.v * a.v) / 9) * this.life.press(a) - 1) return this.hold(a, g, dist, 'red');
      if (sig === 'red') {
        const allowed = turn === 'right' && a.cls !== BIKE && e.road.tags?.['red_turn:right'] !== 'no' && !e.roundabout;
        if (!allowed) return this.hold(a, g, dist, 'red');
        if (!a.stopDone) {
          this.hold(a, g, dist, 'red');
          if (a.v < 0.4 && dist < 4) a.stopAt += dt;
          if (a.stopAt < 1.5 + a.nerve) return 'red';
          a.stopDone = true;
        }
      } else if (sig === 'none' && !urgent && !e.internal && e.control === 'stop' && !a.stopDone) {
        this.hold(a, g, dist, 'stop');
        if (a.v < 0.5 && dist < 4.5) a.stopAt += dt;
        if (a.stopAt < (a.cls === BIKE ? 0.4 : 0.8 + (1 - a.nerve))) return 'stop';
        a.stopDone = true;
      }
    }

    if (this.sirens.length && a.ambient && !relax && dist > (a.v * a.v) / 12 - 1 && this.sirenComing(a, link)) return this.hold(a, g, dist, 'held');

    if (!urgent && !e.internal && keptOut(this, a, g, dist)) return this.hold(a, g, dist, sig === 'red' ? 'red' : 'held');

    const links = this.linkChain, exitK = this.chainFrom(a, k, links);
    const exit = links[links.length - 1].dst!;
    if (!(relax && a.stuck > 70) && !urgent && exit.edge !== a.trip?.goal.lane.edge) {
      const tail = this.exitRoom(a, exitK, a.hl * 2 + 1.5);
      if (tail) { a.leader = tail; return this.hold(a, g, dist, 'queue'); }
    }

    for (const l of links) for (const o of l.group!.active) {
      if (o === a) continue;
      if (o.still > 3 && this.waitsOn(o, a)) continue;
      for (const ol of o.held) {
        if (ol.group !== l.group) continue;
        const os = this.rel(o, ol);
        if (os === Infinity) continue;
        if (ol === l) {
          if (o.v < 2 && os < ol.len) { a.leader = o; return this.hold(a, g, dist, 'queue'); }
          continue;
        }
        const c = this.g.conflict(l, ol);
        if (!c) continue;
        const oc = ol.conflicts.get(l)!;
        if (os - o.hl > oc.s1 + 0.5) continue;
        if (c.o0 < 0) {
          if (o.v < 2 || (l !== link && o.v < 6)) { a.leader = o; return this.hold(a, g, dist, 'queue'); }
          continue;
        }
        if (c.merge && os > oc.s0 + o.hl + 6 && o.v > 4) continue;
        if (c.merge && o.cls === BIKE && a.cls !== BIKE && os > oc.s0 - 2 && o.v > 2) {
          const along = c.s0 - this.rel(a, l) - (oc.s0 - os);
          if (along > 3) {
            this.consider(a, o, along);
            if (this.gapFound < (a.v * a.v) / 8) return this.hold(a, g, dist, 'queue');
            continue;
          }
        }
        if (!c.merge && (o.v > 3 || (o.acc > 0.8 && o.v > 1)) && o.acc > -2 && o.scanGap > 20) {
          const clear = (oc.s1 - os + o.hl) / Math.max(o.v, 2.5), reach = Math.max(0, c.s0 - this.rel(a, l) - a.hl);
          const eta = a.v < 3 ? Math.min(reach / 1.5, Math.sqrt((2 * reach) / 3)) : reach / (a.v + 2);
          if (clear + 0.9 < eta) continue;
        }
        if (relax && o.v < 0.3 && o.still > 8 && !this.overlapsAhead(a, o)) continue;
        if (a.stuck > 10 && !relax) this.claim(g, a);
        if (sig === 'green' && turn !== 'straight' && a.queued === g) a.heldGreen = this.time;
        return this.hold(a, g, dist, 'yield');
      }
    }

    if (!relax) {
      const c = g.claim;
      if (!urgent && c && c !== a && c.queued === g && c.wait === 'yield' && this.time < g.claimUntil && c.plan[0]?.src && c.plan[0].src.edge !== e && this.crosses(c, links, 0, true))
        return this.hold(a, g, dist, 'yield');
      if (e.control === 'stop' && sig === 'none' && !urgent && a.arrivedAt >= 0) for (const o of g.waiting) {
        const ol = o.plan[0];
        if (o === a || !ol?.src || ol.src.edge === e || ol.src.edge.control !== 'stop') continue;
        if (o.arrivedAt < a.arrivedAt && this.time - o.arrivedAt < 10 && (o.wait === 'stop' || o.wait === 'yield') && this.g.conflict(link, ol)) return this.hold(a, g, dist, 'yield');
      }
      if (a.stuck < 40 && !sneak && (this.mustYield(a, link, links, dist, sig) || crossingBusy(this, a, link, dist))) {
        if (a.stuck > 10) this.claim(g, a);
        a.heldGate = g;
        if (sig === 'green' && turn !== 'straight' && a.queued === g) a.heldGreen = this.time;
        return this.hold(a, g, dist, 'yield');
      }
      const lowly = turn !== 'straight' || e.control === 'yield' || e.control === 'stop' || sig === 'red';
      if (lowly && !urgent && !sneak && letPlayerBy(this, a, links, dist, sig)) {
        a.heldGate = g;
        if (sig === 'green' && turn !== 'straight' && a.queued === g) a.heldGreen = this.time;
        return this.hold(a, g, dist, 'yield');
      }
      if (this.bodies.length && !urgent && (lowly || (a.stuck < 6 && dist > (a.v * a.v) / 10)) && this.bodyNear(g, link, lowly))
        return this.hold(a, g, dist, 'yield');
      if (!urgent && !e.to.minor && a.stuck < 12 && a.blocker && (turn === 'straight' || (a.blocker.ai && a.blocker.kind === 'vehicle')) && dist > lineRoom(a, link, this.time)) {
        const w = lineHeld(a, link, this.time, this.blockedBeyond(a, exitK, dist, a.blocker));
        if (w) return this.hold(a, g, dist, w);
      }
    }

    if (dist <= commit) {
      if (a.still > 1 && !urgent) {
        if (!a.react) a.react = this.time + 0.1 + (1 - a.nerve) * 0.35 + this.life.dawdle(a);
        if (this.time < a.react) return 'yield';
      }
      a.react = 0; a.heldGreen = -9; a.heldGate = null;
      this.reserve(a, links);
      this.leaveQueue(a);
    }
    return null;
  }

  private blockedBeyond(a: Agent, exitK: number, dist: number, b: Body): Wait | null {
    if (a.scanV > 1.5 || a.scanGap < dist) return null;
    let through = a.lane.len - a.s - a.hl;
    for (let i = 0; i < exitK; i++) through += a.plan[i].len;
    if (a.scanGap > through + a.hl) return null;
    if (b.kind === 'ped' || b.kind === 'player') return a.scanGap < dist + 5 || a.stuck > 6 ? null : 'ped';
    return 'queue';
  }

  private claim(g: Group, a: Agent) {
    if (!g.claim || this.time > g.claimUntil || g.claim.queued !== g || a.stuck > g.claim.stuck) { g.claim = a; g.claimUntil = this.time + 1; }
    else if (g.claim === a) g.claimUntil = this.time + 1;
  }

  private waitsOn(o: Agent, a: Agent) {
    for (let q = o.leader, i = 0; q && i < 6; q = q.leader, i++) if (q === a) return true;
    return false;
  }

  private overlapsAhead(a: Agent, o: Agent) {
    for (let d = 0; d < 16; d += 2) { this.ahead(a, d, C); if (Math.hypot(C.x - o.x, C.z - o.z) < o.hw + a.hw + 0.5) return true; }
    return false;
  }

  private up: Agent[] = [];
  private upstream(g: Group, r: number) { this.up.length = 0; this.around(g.x, g.z, r, this.collect); return this.up; }
  private collect = (o: Agent) => { this.up.push(o); };

  private crossesAt = (o: Agent, links: Lane[], k: number) => this.crosses(o, links, k);
  private crosses(o: Agent, links: Lane[], k: number, strict = false) {
    this.chainFrom(o, k, this.otherChain);
    for (const x of this.otherChain) for (const m of links) {
      const c = x.group === m.group ? this.g.conflict(m, x) : null;
      if (c && (!strict || c.o0 >= 0)) return true;
    }
    return false;
  }

  private mustYield(a: Agent, link: Lane, links: Lane[], dist: number, sig: Signal) {
    if (a.trip?.urgent) return false;
    const e = link.src!.edge, mine = this.priority(a, link, sig), g = link.group!;
    const lowly = sig === 'red' || (sig === 'none' && (e.control === 'yield' || e.control === 'stop'));
    const left = link.move!.turn === 'left';
    const horizon = Math.max(1.2, (lowly ? 4.2 : left ? 3.3 : 2.0) * this.life.accept(a) + a.hl * 0.2 - a.stuck * 0.12) * (a.heldGate === g && a.v < 3 ? 1.1 : 1);
    let short = false;
    for (const ie of g.entries) {
      if (ie === e) continue;
      for (let q = 0; q <= ie.lanes.length; q++) {
        const il = q < ie.lanes.length ? ie.lanes[q] : ie.bike;
        const o = comer(il, g, links, this.crossesAt);
        if (!o || !il || o.held.length || o.parked || o.halt > this.time) continue;
        const rushing = !!o.trip?.urgent, ol = o.plan[0];
        if (ol?.group !== g) continue;
        const d = il.len - o.s - o.hl;
        const starting = o.v < 1.5 && !rushing;
        if (starting && !(left && sig === 'green' && d < 12 && ol.move!.turn === 'straight' && o.wait !== 'blocked' && o.wait !== 'ped' && o.wait !== 'held')) continue;
        if (d / Math.max(o.v, 3) > horizon) continue;
        const os = rushing ? 'none' : this.signalFor(ie);
        if ((starting && (os !== 'green' || this.time - ie.greenAt > 3)) || (os === 'red' && d > 2) || (!rushing && os === 'none' && ie.control === 'stop')) continue;
        const them = this.priority(o, ol, os);
        if (them < mine || (them === mine && (d > dist || (d === dist && o.id > a.id)))) continue;
        if (this.crosses(o, links, 0)) return true;
      }
      if ((lowly || left) && ie.lanes[0]?.len < horizon * ie.speed && a.cls !== BIKE) short = true;
    }
    if (short) for (const o of this.upstream(g, horizon * 16)) {
      if (o === a || o.v < 3 || !upstream(o, g)) continue;
      let d = o.lane.len - o.s - o.hl;
      for (let k = 0; k < o.plan.length && d < horizon * o.v; k++) {
        const ol = o.plan[k];
        if (ol.group === g && ol.src) {
          const ie = ol.src.edge;
          if (ie === e || d / o.v > horizon) break;
          const rushing = !!o.trip?.urgent, os = rushing ? 'none' : this.signalFor(ie);
          if (!rushing && (os === 'red' || (os === 'none' && ie.control === 'stop'))) break;
          if (this.priority(o, ol, os) > mine && this.crosses(o, links, k)) return true;
          break;
        }
        d += ol.len;
      }
    }
    return false;
  }

  private cand2: Body[] = [];
  private bodyNear(g: Group, link: Lane, lowly: boolean) {
    for (const b of this.bodiesAround(g.x, g.z, 60, this.cand2)) {
      if (b.kind !== 'vehicle') continue;
      const sp2 = b.vx * b.vx + b.vz * b.vz;
      if ((sp2 < 4 && !(b.ai && sp2 > 0.16 && b.hl > 3)) || Math.hypot(b.x - g.x, b.z - g.z) > 70) continue;
      if (!lowly) {
        link.path.at(link.len / 2, C);
        if (Math.abs(b.dx * C.dx + b.dz * C.dz) < 0.6 && (sp2 >= 4 || (C.x - b.x) * b.dx + (C.z - b.z) * b.dz > 0) && link.path.project(b.x + b.vx * 0.8, b.z + b.vz * 0.8).dist < b.hl + 1.5 && !this.fore.keepsOff(b, link)) return true;
        continue;
      }
      for (let t = 0.5; t <= 3; t += 0.8) if (link.path.project(b.x + b.vx * t, b.z + b.vz * t).dist < b.hw + 2.2) { if (t > 0.5 && this.fore.keepsOff(b, link)) break; return true; }
    }
    return false;
  }

  private hold(a: Agent, g: Group, dist: number, w: Wait): Wait {
    if (dist < 5 && a.v < 1.5 && a.queued !== g) {
      this.leaveQueue(a);
      a.queued = g; g.waiting.push(a); a.arrivedAt = this.time;
    }
    return w;
  }


  private drive(a: Agent, dt: number) {
    const span = dt + a.owed;
    a.owed = 0;
    a.age += span;
    if (a.push > 0) a.push -= span;
    if (a.helm && a.helm.step(span)) return;
    if (a.coast && (a.v < 0.5 || (!a.plan.length && a.lane.len - a.s < 2))) this.park(a);
    if (a.parked) { a.v = 0; a.wait = 'held'; return; }
    if (a.mood?.resting && !this.life.parking.wait(a, a.mood)) return;
    this.extend(a);

    const urgent = !!a.trip?.urgent, bike = a.cls === BIKE;
    let v0 = this.cruise(a, a.lane.edge);
    const acc = a.h.acc * (urgent ? 1.7 : 0.85 + a.nerve * 0.4), dec = a.h.dec * (urgent ? 1.5 : 1);
    const ck = (urgent ? 1.45 : 0.92 + a.nerve * 0.2) * (0.5 + this.speedK / 2);
    const look = Math.max(40, (a.v * a.v) / 4 + 20);
    const limit = (d: number, vmax: number) => { if (vmax < v0) v0 = Math.min(v0, Math.sqrt(vmax * vmax + 1.4 * dec * Math.max(0, d - a.v * 0.4))); };

    a.indicator = this.time < a.blinkUntil ? a.blink : null;
    let d = -a.s, lane: Lane | undefined = a.lane, gateK = -1, gateD = 0;
    for (let k = -1; lane && d < Math.min(look, 120); lane = a.plan[++k]) {
      if (lane.src) {
        limit(d, bike ? Math.max(lane.vmax * 0.8, 2.5) : lane.vmax * ck);
        if (!bike) cornerSpeed(lane, d, ck, limit);
        if (d > 0 && !urgent) limit(d + lane.len, this.cruise(a, lane.edge));
        const t = d < 45 ? this.slips.turn(lane.move!) : 'straight';
        if (!a.indicator && d < 45 && t !== 'straight' && lane.group) a.indicator = t === 'right' ? 'right' : 'left';
        if (gateK < 0 && k >= 0 && lane.group && !a.held.includes(lane)) { gateK = k; gateD = d - a.hl; }
      } else for (const b of this.g.bendsOf(lane)) if (d + b.s > -2 && d + b.s < look) limit(d + b.s - 2, b.v * ck);
      d += lane.len;
    }
    if (a.rounding) cornerSpeed(a.rounding.link, 0, ck, limit);
    if (Math.abs(a.ox) + Math.abs(a.oz) > 6) limit(0, urgent ? 10 : 6);
    if (urgent && gateK >= 0 && this.signalFor(a.plan[gateK].src!.edge) === 'red') limit(gateD, 12);

    let gap = Infinity, gapV = 0, wait: Wait = 'none', s0 = a.h.gap * (urgent ? 0.7 : 1);
    const raw = this.findLeader(a, look);
    if (a.leader) { gap = raw; gapV = a.leader.v; wait = 'queue'; }

    let end = Infinity;
    if (a.helm) end = a.helm.left();
    else if (a.trip) end = this.remaining(a);
    else if (a.coast) v0 = Math.max(0.3, a.v - 3);
    else if (!lane) end = Math.max(0, d - 1);
    const shut = this.zones ? this.zones.stop(a, end, !lane) : Infinity;
    if (shut < Infinity) end = Infinity;
    if (end < 150) {
      if (a.trip?.chase && end < 12) { this.arrive(a); return; }
      if (a.trip && !a.helm && end < 1.5 && (a.v < 3 || end < 0.5)) { this.arrive(a); return; }
      if (!a.trip && !a.cruising && end < 60) {
        const last = a.plan[a.plan.length - 1] ?? a.lane;
        const back = last.edge.portal > 0 && !last.src ? last.edge.moves.find((m) => m.to.cls & a.cls) : undefined;
        const rim = !bike && last.edge.portal > 0 && this.feeding && this.flow.atRim(last.edge.to.x, last.edge.to.z);
        if (end < (back || rim ? 55 : 40)) {
          if (!this.host.visible(a.x, a.z, bike) || (rim && end < 2)) { this.despawn(a); return; }
          if (rim) end = Infinity;
          else if (back) { a.plan.push(this.g.link(last, back)); this.extend(a); end = Infinity; }
          else if (end < 4 && a.still > 20 && (Math.hypot(a.x - this.focus.x, a.z - this.focus.z) > 120 || (!bike && last.edge.portal > 0))) { this.despawn(a); return; }
        }
      }
      if (!(a.trip?.chase && this.time - a.trip.updated < 3)) { limit(end - 0.3, 0); if (end < 4) v0 = Math.max(v0, 1); }
    }
    if (shut < gap) { gap = shut; gapV = 0; wait = 'held'; }

    const courtesy = this.fore.holding && a.ambient && (this.time >= a.yieldAt || a.yielding?.to) ? this.fore.give(a, span, look, raw, gateK, gateD) : Infinity;
    const keep = this.clearance, clear = keep ? keep.gap(a) : Infinity;
    const atGate = clear < Infinity && keep!.yielding(a) && gateK >= 0 && gateD > -0.5 && clear > gateD && clear < gateD + a.plan[gateK].len + 4 && (a.v < 2 || (a.v * a.v) / 8 < gateD);
    if (gateK >= 0 && gateD < Math.max(15, (a.v * a.v) / 4 + 10) && raw > gateD - 0.5) {
      const w = atGate || courtesy <= Math.max(0, gateD) + 0.5 ? this.hold(a, a.plan[gateK].group!, gateD, this.signalFor(a.plan[gateK].src!.edge) === 'red' ? 'red' : 'yield') : this.gate(a, gateK, gateD, span);
      if (this.gapFound < raw && a.leader) { gap = this.gapFound; gapV = a.leader.v; wait = 'queue'; }
      if (w && gateD + 1 < gap) { gap = Math.max(0, gateD); gapV = 0; s0 = 1.0; wait = w; }
    }
    let giving = false;
    const atLine = wait === 'yield' && gateK >= 0 && courtesy <= Math.max(0, gateD) + 0.5;
    const before = atLine ? raw : gap, beforeV = atLine ? a.leader?.v ?? 0 : gapV;
    if (courtesy < gap || atLine) { gap = courtesy; gapV = 0; s0 = 1; wait = 'yield'; giving = true; }

    if (span > dt ? (this.tick + a.id) % 2 === 0 || a.scanGap < 10 : (this.tick + a.id) % 3 === 0) this.scan(a, Math.min(look, 60, Math.max(12, raw + a.hl + 6)));
    if (a.scanGap < gap + 0.5) {
      const b = a.blocker, person = b && (b.kind === 'ped' || b.kind === 'player');
      gap = Math.min(gap, Math.max(0, a.scanGap)); gapV = a.scanV;
      s0 = person ? (bike ? 1.5 : 3) : a.h.gap + (b ? 1.5 : 0);
      wait = person ? 'ped' : b ? 'blocked' : 'queue';
      if (a.seen && !a.leader) a.leader = a.seen;
      giving = false;
    }
    let easing = giving;
    giving ||= atGate && wait === 'yield';
    if (keep) {
      if (clear < Infinity && !atGate && clear < gap + (keep.wait === 'yield' ? 0 : 1.5)) {
        keep.blame(a);
        gap = Math.min(gap, clear); gapV = keep.lead; s0 = keep.stand(a); wait = keep.wait;
        giving = wait === 'yield'; easing = false;
      }
      v0 = Math.min(v0, keep.cap(a));
    }

    if (a.helm) v0 = a.helm.pace(v0, raw, keep ? keep.cap(a) : Infinity);
    else if (a.passing && Math.abs(a.shiftGoal - a.shift) > 0.5 && !a.mood?.rolling && !rollingPast(a)) v0 = Math.min(v0, urgent && Math.abs(a.shiftGoal - a.shift) < 1.5 ? 12 : 2.5);
    if (this.sirens.length && a.ambient && (span > dt || (this.tick + a.id) % 6 === 0)) this.heed(a);
    if (a.pull > this.time && !a.lane.src && !a.held.length && !a.lane.edge.internal) { v0 = Math.min(v0, a.crawl); wait = 'held'; }
    else if (!a.passing && a.pull <= this.time && !a.mood?.curb) a.shiftGoal = 0;
    if (a.helm) a.shiftGoal = a.shift;
    if (a.halt > this.time) { v0 = 0; wait = 'held'; }
    if (a.mood) {
      v0 = steerPace(this.life, a, a.mood, span, this.life.drive(a, a.mood, span, v0));
      if (this.life.gap < gap) { giving = false; gap = this.life.gap; gapV = 0; s0 = 1; wait = this.life.wait; } else if (v0 <= 0.05 && this.life.wait !== 'none') wait = this.life.wait;
    }
    v0 = hobbled(a, v0);

    const T = a.h.headway * this.headK * (urgent ? 0.55 : 1.05 - a.nerve * 0.3);
    let ac = v0 <= 0.05 ? -5 : idm(acc, dec, a.v, v0, gap, a.v - gapV, s0, T);
    if (wait === 'queue' && gapV > a.v && a.v < 8 && gap < 30 && v0 > a.v + 1 && a.leader && a.leader.acc > -0.5) ac = Math.max(ac, Math.min(acc, 0.5 * (gapV - a.v) + 0.12 * (gap - s0 - a.v * T)));
    else if (a.v > v0 && v0 > 0.5 && gap > 15 && a.v < v0 + 6) ac = Math.max(ac, -3.5);
    if (a.v < 0.5 && gap < s0 * 1.2 && gapV < 0.5) ac = Math.min(ac, -3);
    if (wait === 'ped' && v0 > 0.5) ac = brakeFor(a, ac, idm(acc, dec, a.v, v0, raw, a.v - (a.leader?.v ?? 0), a.h.gap, T), gap, s0, this.time, span);
    else if (wait === 'queue' && gapV > 2 && a.scanGap < gap + 10) ac = beyondLeader(a, ac, this.time, span);
    if (a.mood && ac < -3 && v0 > 0.5 && wait !== 'ped') ac = temper(ac, a.v, gap, gapV, s0, a.leader ? -a.leader.acc : 2);
    if (giving && easing && ac < -2.5 && v0 > 0.5) ac = Math.min(easeTo(ac, a.v, gap), before < Infinity ? idm(acc, dec, a.v, v0, before, a.v - beforeV, a.h.gap, T) : 0);
    if (a.mood) ac = this.life.accel(a, a.mood, ac, acc);
    ac = clamp(ac, -9, acc);
    if (keep) ac = keep.ease(a, ac);
    a.want = ac;
    const ds = giving && a.v > 1.5 ? this.move(a, Math.max(gap, 1), 0, dt) : this.move(a, keep && wait === 'ped' ? brakeRoom(a, gap, before, this.time) : gap, gapV, dt);
    if (a.v < 0.8) {
      if ((wait === 'red') !== (a.wait === 'red') && wait !== 'none') { a.still = 0; a.stuck = 0; }
      if (wait !== 'none' || a.still === 0) a.wait = wait;
      a.still += span;
      a.atLight = a.wait === 'red' || (a.wait === 'queue' && !!a.leader?.atLight && !ringed(a));
      a.stuck += a.wait === 'held' ? 0 : a.atLight ? span * 0.1 : span;
    } else {
      a.atLight = false;
      a.wait = 'none'; a.still = 0; a.react = 0;
      if (a.stuck > 0) a.stuck = Math.max(0, a.stuck - a.v * span * (a.v > 4 ? 12 : 6));
    }
    if (a.helm) a.helm.slide(ds, dt);
    if (!this.advance(a, ds, dt)) return;
    if (a.helm) a.shiftGoal = a.helm.aim();
    a.think -= span;
    if (a.think <= 0) { if (a.helm) { a.think = 0.25; a.helm.decide(raw); return; } a.think = 0.45 + this.rng() * 0.3; if (!queueing(this, a)) this.decide(a, raw); }
  }

  private move(a: Agent, gap: number, gapV: number, dt: number) {
    const ac = a.want;
    a.acc += (ac - a.acc) * Math.min(1, dt * (ac < a.acc - 3 ? 25 : ac < a.acc ? 8 : 6));
    a.v = Math.max(0, a.v + a.acc * dt);
    let ds = a.v * dt;
    if (ds > gap - 0.3 && ((a.mood && maySkid(a, gap, gapV, ds)) || skidOn(a, gap, gapV, ds))) { a.acc = Math.min(a.acc, -9); a.v = Math.max(0, a.v - 3 * dt); ds = a.v * dt; }
    else if (ds > gap - 0.3) { ds = Math.max(0, gap - 0.3); a.v = Math.min(a.v, gapV); }
    if (this.clearance && ds > 0) ds = this.clearance.bound(a, ds, dt);
    if (a.scanGap < Infinity) a.scanGap -= ds;
    a.room = gap - ds + gapV * dt; a.roomV = gapV;
    return ds;
  }

  private carryOn(a: Agent, dt: number) {
    a.owed += dt;
    this.advance(a, this.move(a, a.room, a.roomV, dt), dt);
  }

  private advance(a: Agent, ds: number, dt: number) {
    if (ds === 0 && a.shift === a.shiftGoal && a.shiftV === 0 && a.yawRate === 0 && a.still > 0.5) return true;
    a.s += ds;
    while (a.s > a.lane.len) {
      const next = a.plan.shift();
      if (!next) { a.s = a.lane.len; a.v = 0; if (a.trip) this.arrive(a); return false; }
      a.s -= a.lane.len;
      delist(a);
      if (a.held.length) this.pass(a, a.lane);
      if (a.glideSrc && !next.src) {
        const m = a.lane.move, on = m && m.turn === 'straight' && a.glideSrc.edge === a.lane.src!.edge && (!a.lane.group || next.edge.from.minor) ? next.edge.lanes[a.glideSrc.index + m.shift] : undefined;
        a.glideSrc = on && !sameTrack(on, next) ? on.shared ?? on : null;
      }
      a.prev2 = a.prev; a.prev = a.lane; a.lane = next; a.intend = null;
      if (a.rounding) carry(a, a.prev);
      enlist(a);
      if (!next.src && a.trip) a.trip.i++;
    }
    if (a.mood && (a.mood.sweepLen > 0 || a.mood.nudge !== a.mood.nudgeGoal || a.mood.nudgeGoal !== a.mood.bias || a.mood.nudgeV !== 0)) this.life.sway(a, a.mood, ds, dt);
    if ((a.shift !== a.shiftGoal || a.shiftV !== 0 || a.mood?.steer) && !a.mood?.sweepLen && !steerAcross(this, a, ds, this.beside)) {
      const top = a.passing && a.v < 4 ? 1.6 : a.brisk && a.pull > this.time ? 1.1 : clamp(a.v * 0.28, a.v < 0.3 ? 0.4 : 0.8, 2.2), gapL = a.shiftGoal - a.shift;
      const want = Math.sign(gapL) * Math.min(top, Math.sqrt(3.2 * Math.abs(gapL)));
      a.shiftV += clamp(want - a.shiftV, -3 * dt, 3 * dt);
      const by = a.shiftV * dt;
      if (a.push <= 0 && this.besideInLane(a, by)) a.shiftV = 0;
      else if (Math.abs(by) >= Math.abs(gapL) || (Math.abs(gapL) < 0.01 && Math.abs(a.shiftV) < 0.3)) { a.shift = a.shiftGoal; a.shiftV = 0; }
      else a.shift += by;
    }
    if ((a.passing || a.push > 0) && ds > 0) {
      const q = queueOf(a.lane);
      for (let i = q.indexOf(a); i > 0 && q[i - 1].s < a.s; i--) { q[i] = q[i - 1]; q[i - 1] = a; }
    }
    this.pose(a, ds, dt);
    return true;
  }

  private pass(a: Agent, l: Lane) {
    const i = a.held.indexOf(l);
    if (i < 0) return;
    a.held.splice(i, 1);
    const g = l.group;
    if (g && !a.held.some((q) => q.group === g)) { const j = g.active.indexOf(a); if (j >= 0) g.active.splice(j, 1); }
  }

  private clears(a: Agent, o: Agent) {
    if (a.push > 0 && queueOf(o.lane) === queueOf(a.lane) && Math.abs(o.s - a.s) < a.hl + 0.25 && Math.abs((o.z - a.z) * a.dx - (o.x - a.x) * a.dz) > 0.8) return true;
    if (!a.passing) return false;
    return !!a.lane.src || Math.abs(a.shiftGoal + a.lane.lat - (o.shift + o.lane.lat)) > a.hw + o.hw + 0.2;
  }

  private beside = (a: Agent, by: number) => this.besideInLane(a, by);
  private besideInLane(a: Agent, by: number) {
    if (a.flanked > this.time && a.flank * by > 0) return true;
    for (const o of queueOf(a.lane)) {
      if (o === a || Math.abs(o.s - a.s) > o.hl + a.hl + 0.5) continue;
      const side = (o.z - a.z) * a.dx - (o.x - a.x) * a.dz;
      if (side * by > 0 && Math.abs(side) < a.hw + o.hw + 0.25) return true;
    }
    return false;
  }

  private gapFound = Infinity;
  private follow = (a: Agent, o: Agent, along: number) => this.consider(a, o, along);
  private consider(a: Agent, o: Agent, along: number) {
    const gap = along - o.hl - a.hl;
    if (gap < this.gapFound) { this.gapFound = gap; a.leader = o; }
  }

  private findLeader(a: Agent, look: number) {
    a.leader = null; this.gapFound = Infinity;
    const q = queueOf(a.lane);
    for (let j = q.indexOf(a) - 1; j >= 0; j--) if (!this.clears(a, q[j])) { this.consider(a, q[j], q[j].s - a.s); break; }
    let d = -a.s, l = a.lane;
    if (l.leaving?.length) for (const o of l.leaving) {
      const along = (o.x - a.x) * a.dx + (o.z - a.z) * a.dz;
      if (o !== a && !o.dead && along > 1 && !a.passing) this.consider(a, o, Math.max(along, a.hl + o.hl + (Math.abs(o.glide) > o.hw ? 0.4 : 1.5)));
    }
    takeTurns(a, this.follow);
    if (a.lane.funnel) this.zip(a, -1, d);
    else for (let k = 0, ahead = d + l.len; k < a.plan.length && ahead < look; ahead += a.plan[k++].len) if (a.plan[k].funnel) { this.zip(a, k, ahead); break; }
    for (let k = -1; ; k++) {
      if (l.src && l.group) for (const o of l.group.active) {
        const ol = o.lane;
        if (o === a || !ol.src || ol === l) continue;
        const c = this.g.conflict(l, ol);
        if (!c) continue;
        if (c.o0 < 0) {
          if (o.s - o.hl <= ol.conflicts.get(l)!.s1 && d + o.s > 0.5) this.consider(a, o, d + o.s);
        } else if (c.merge && k < 0) {
          const mine = l.len - a.s, theirs = ol.len - o.s;
          if (theirs < mine || (theirs === mine && o.id < a.id)) this.consider(a, o, mine - theirs);
        }
      }
      d += l.len;
      if (a.leader || d > look || k + 1 >= a.plan.length) break;
      l = a.plan[k + 1];
      const nq = queueOf(l);
      for (let j = nq.length - 1; j >= 0; j--) if (nq[j] !== a && !this.clears(a, nq[j])) { this.consider(a, nq[j], d + nq[j].s); break; }
      if (l.leaving?.length && !a.passing) for (const o of l.leaving) if (o !== a && !o.dead) this.consider(a, o, (o.x - a.x) * a.dx + (o.z - a.z) * a.dz);
    }
    return this.gapFound;
  }

  private zip(a: Agent, k: number, d: number) {
    const l = k < 0 ? a.lane : a.plan[k], into = l.funnel!, link = a.plan[k + 1];
    if (!link || link.dst !== into || (link.group && !l.edge.to.minor)) return;
    const left = d + l.len;
    if (left > 70) return;
    const mine = this.progress(a, k, into);
    for (const f of into.feeders!) {
      if (f === l || f.edge !== l.edge) continue;
      const fl = this.g.link(f, link.move!);
      for (const o of fl.agents) this.consider(a, o, left + o.s);
      const room = left - Math.max(l.converge, f.converge, 6) * 0.5 - 3;
      let cur = f, done = 0;
      for (let n = 0; n < 5 && done < 76; n++) {
        for (let part = 0; part < 2; part++) {
          const back = part ? cur.back : cur;
          if (!back) break;
          const here = part ? this.g.link(back, back.edge.moves.find((m) => m.to === cur.edge)!) : cur, q = here.agents;
          for (let j = q.length - 1; j >= 0; j--) {
            const o = q[j], along = left - (done + here.len - o.s);
            if (along < -8) continue;
            const ok = o === a ? -2 : n === 0 && !part ? (o.plan[0] === fl ? -1 : -2) : o.plan.indexOf(fl) - 1;
            if (ok < -1) continue;
            const theirs = this.progress(o, ok, into);
            if (theirs > mine || (theirs === mine && o.id > a.id) || (room > 45 && along < 0)) continue;
            const tight = a.hl + o.hl;
            this.consider(a, o, room > 0 ? Math.max(along, Math.min(tight + room, Math.max(0, along - tight) + tight + room * 0.25 - 6 * (1 - Math.min(1, room / 12)))) : along);
            return;
          }
          done += here.len;
        }
        if (!cur.back) break;
        cur = cur.back;
      }
    }
  }

  private progress(o: Agent, k: number, into: Lane) {
    let p = 0;
    const first = o.lane.src ? 0 : -1;
    for (let i = first; i <= k; i += 2) {
      const l = i < 0 ? o.lane : o.plan[i];
      p += (i < 0 ? 1 - o.s / l.len : 1) * (l.edge.center.len - 2) + (first === 0 && i === 0 ? o.lane.len - o.s : 2);
    }
    const f = k < 0 ? o.lane : o.plan[k];
    return p + (o.plan[k + 1].move!.shift + f.index !== into.index ? 2 : 0);
  }

  private glideAhead(a: Agent, d: number) { const u = Math.min(1, a.glideAt + Math.max(0, d) / a.glideLen); return a.glideFrom * (1 - u * u * (3 - 2 * u)); }

  private ahead(a: Agent, dist: number, out: typeof A) {
    let l = a.lane, s = a.s + dist, k = 0;
    while (s > l.len && k < a.plan.length) { s -= l.len; l = a.plan[k++]; }
    if (s < 0) {
      let p = a.prev;
      if (p && p.len + s < 0 && a.prev2) { s += p.len; p = a.prev2; }
      if (p) { l = p; s += p.len; }
      if (s >= 0) return l.path.at(s, out);
      l.path.at(0, out);
      out.x += out.dx * s; out.z += out.dz * s;
      return out;
    }
    return l.path.at(s, out);
  }

  private laid = (a: Agent, d: number, out: typeof A) => this.ahead(a, d, out);

  private anyOff = false;
  private leaving: Lane[] = [];
  private offGrid = new Buckets<Agent>();
  private offNear(x: number, z: number) {
    const i0 = Math.floor((x - 30) / 40), i1 = Math.floor((x + 30) / 40), j0 = Math.floor((z - 30) / 40), j1 = Math.floor((z + 30) / 40);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) if (this.offGrid.has((i + 2048) * 4096 + j + 2048)) return true;
    return false;
  }
  private nearB: Body[] = [];
  private nearA: Agent[] = [];
  private corridor = new Float64Array(20);

  private scan(a: Agent, look: number) {
    a.scanGap = Infinity; a.scanV = 0; a.blocker = null; a.seen = null;
    const near = this.nearB;
    near.length = 0;
    const around = this.bodies.length ? this.bodiesAround(a.x + a.dx * look * 0.4, a.z + a.dz * look * 0.4, look * 0.7 + 8, this.cand2) : none;
    if (around.length) {
      const K = this.corridor, n = Math.min(9, Math.ceil(look / 8));
      for (let i = 0; i <= n; i++) { this.ahead(a, (i / n) * look, B); K[2 * i] = B.x - B.dz * a.shift + a.ox; K[2 * i + 1] = B.z + B.dx * a.shift + a.oz; }
      const slack = look / n / 2 + Math.abs(a.glide) + 0.5;
      for (let j = 0; j < around.length; j++) {
        const b = around[j], person = b.kind === 'ped' || b.kind === 'player';
        let r = look + 8 + b.hl, rx = b.x - a.x, rz = b.z - a.z;
        if (rx * rx + rz * rz >= r * r || rx * a.dx + rz * a.dz <= -(look * 0.4) || Math.abs((b.y ?? 0) - a.y) > 4) continue;
        r = slack + a.hw + b.hl + (person ? (a.lane.crossings ? a.lane.edge.width : b.crossing ? 7 : 4) : b.vx === 0 && b.vz === 0 ? 1.5 : 6.5) + Math.abs(a.shiftGoal);
        for (let i = 0; i <= n; i++) { rx = b.x - K[2 * i]; rz = b.z - K[2 * i + 1]; if (rx * rx + rz * rz < r * r) { near.push(b); break; } }
      }
    }
    const eager = !!this.clearance && near.length > 0 && this.clearance.eager(a);
    const cw = !a.lane.src && near.length && !a.trip?.urgent && !eager ? a.lane.crossings : null;
    if (cw) for (const cs of cw) {
      const dist = cs - a.s - a.hl;
      if (dist < 2 || dist > look || dist < (a.v * a.v) / 10) continue;
      a.lane.path.at(cs, B);
      for (const b of near) {
        if ((b.kind !== 'ped' && b.kind !== 'player') || rounding(a, b)) continue;
        const rx = b.x - B.x, rz = b.z - B.z, lon = rx * B.dx + rz * B.dz, lat = -rx * B.dz + rz * B.dx;
        const fromCentre = lat + a.lane.lat, vl = -b.vx * B.dz + b.vz * B.dx;
        if ((a.stuck > 8 && Math.abs(lat) > 4) || Math.abs(lon) > 2.5 || Math.abs(fromCentre) > a.lane.edge.width / 2 + 0.3 || (Math.abs(vl) < 0.4 && Math.abs(fromCentre) > a.lane.edge.width / 2 - 1) || (lat * vl > 0 && Math.abs(lat) > 3)) continue;
        a.scanGap = dist - 1.5; a.blocker = b;
      }
    }
    watchCrossers(this, a, near, look, eager);
    const crossGap = a.scanGap;
    if (near.length) {
      const tFar = look / Math.max(a.v, 3);
      const late = a.stuck > 8 && !a.trip?.urgent;
      let found = false;
      let skip = 0;
      for (let d = 0; d <= Math.min(look, crossGap + a.hl + 2) && !found; d += 1.5 + skip) {
        skip = 30;
        along(a, d, B, this.laid);
        const sh = a.glide ? a.shift + this.glideAhead(a, d) : a.shift, px = B.x - B.dz * sh + a.ox, pz = B.z + B.dx * sh + a.oz;
        for (const b of near) {
          if (b.kind === 'crash' && a.push > 0 && a.trip) continue;
          if (this.clearance && b.kind === 'ped' && ((eager && a.v < 4) || tooLate(a, b, this.time))) continue;
          const rx = b.x - px, rz = b.z - pz, r2 = rx * rx + rz * rz;
          if (r2 > (b.hl + 12) ** 2) { if (skip > 0) skip = Math.min(skip, Math.floor((Math.sqrt(r2) - b.hl - 12) / 1.5) * 1.5); continue; }
          skip = 0;
          const person = b.kind === 'ped' || b.kind === 'player';
          const lon = rx * B.dx + rz * B.dz;
          let lat = -rx * B.dz + rz * B.dx;
          if (a.helm) lat += a.shift - a.helm.sideAt(d);
          else if (a.shift > 0 && !a.glide) lat += a.shift - swingAhead(a, d);
          const c = Math.abs(b.dx * B.dx + b.dz * B.dz), sn = Math.abs(b.dx * B.dz - b.dz * B.dx);
          const el = c * b.hl + sn * b.hw, ew = sn * b.hl + c * b.hw;
          if (Math.abs(lon) > el + 0.8 || (d === 0 && lon < a.hl * 0.5)) continue;
          if (b.ai && !person && b.dx * B.dx + b.dz * B.dz < -0.7 && Math.abs(lat) > 1.5) continue;
          let reach = a.hw + ew + (person ? (b.ai ? -b.hw : 0.35) : b.vx === 0 && b.vz === 0 ? -0.05 : b.ai ? 0 : 0.2);
          if (b.kind === 'ped' && a.v < 2.5 && d <= a.hl + a.hw && lon < a.hl && Math.abs(lat) > a.hw * 0.8) continue;
          const past = a.passing ? pastWalker(a, b, lat, d, B.dx, B.dz) : 0;
          if (past) { if (past > 0) continue; lat = 0; }
          else if (a.passing && (b === a.passing || (b.ref !== undefined && b.ref === a.passing.ref))) { lat -= a.shiftGoal - (a.helm ? a.helm.sideAt(d) : a.shift); reach = a.hw + ew + 0.05; }
          else if (!(a.trip?.urgent && b.player)) {
            const vl = -b.vx * B.dz + b.vz * B.dx;
            if (lat * vl < 0) {
              const eta = Math.max(0, d - a.hl) / Math.max(a.v, 4);
              reach += b.crossing ? Math.min(6, Math.abs(vl) * (late ? 1.1 : clamp(eta + (a.v < 1 ? 1.8 : 2.4), 1.6, 4.2))) : person ? (late && b.kind === 'ped' ? 0 : Math.min(3, Math.abs(vl) * Math.min(2, 0.6 + eta))) : Math.abs(vl) > 1.5 && !readsCourse(this, a, b) && !(b.ai && Math.abs(lat) <= reach + 5 && Math.abs(lat) > reach && this.fore.clears(a, b, d)) ? Math.min(5, Math.abs(vl) * Math.min(1.2, tFar)) : 0;
            } else if (b.kind === 'ped' && Math.abs(vl) > 0.6 && Math.abs(lat) > a.hw + 0.1) reach -= 0.3;
          }
          if (Math.abs(lat) > reach) continue;
          let gp = Math.max(0, d + lon - el - a.hl);
          if ((b.hl > 3 || (b.ai && !b.crew && b.kind === 'vehicle')) && c > 0.08 && c < 0.995 && a.passing !== b && Math.abs(reach - a.hw - ew) < 0.3) {
            const lx = lat * B.dz - lon * B.dx, lz = -lat * B.dx - lon * B.dz;
            const across = Math.abs(lx * -b.dz + lz * b.dx), lengthwise = Math.abs(lx * b.dx + lz * b.dz);
            const tightBy = b.ai && (a.stuck > 5 || this.time < a.shave) && b.vx === 0 && b.vz === 0 ? 0.45 : 0.1;
            if (tightBy > 0.1 && a.stuck > 5) a.shave = this.time + 6;
            if (across > b.hw + a.hw * (0.7 + 0.3 * c) - tightBy || lengthwise > b.hl + 0.4) continue;
            gp = Math.max(0, d - a.hl);
          } else if (b.ai && !person && a.passing !== b && (a.lane.src || a.held.length) && b.vx === 0 && b.vz === 0 && c < 0.8 && Math.abs(lat) > a.hw + ew - 0.5 && (a.stuck > 8 || this.time < a.shave)) {
            if (a.stuck > 8) a.shave = this.time + 6;
            continue;
          }
          if (gp < a.scanGap) { found = true; a.scanGap = gp; a.scanV = Math.max(0, b.vx * B.dx + b.vz * B.dz); a.blocker = b; }
        }
      }
    }
    heedCourse(this, a, look);

    const others = this.nearA, R = Math.min(look, 6 + a.v * 1.2);
    others.length = 0;
    const meOff = a.off, cramped = (!!a.lane.edge.to.minor && a.lane.len - a.s < R + 12) || a.lane.len < 10 || (!!a.lane.src && a.lane.edge.from.minor) || a.push > 0;
    if (meOff || cramped || (this.anyOff && this.offNear(a.x + a.dx * R * 0.5, a.z + a.dz * R * 0.5))) {
      this.ahead(a, R / 2 + a.hl, B);
      this.around(B.x, B.z, R / 2 + 5, (o) => {
        if (o === a || o === a.leader || o.mood?.resting) return;
        const offO = o.off;
        if (!meOff && !offO && !cramped) return;
        if ((o.x - a.x) * a.dx + (o.z - a.z) * a.dz < 0.8) return;
        if (a.passing && !o.lane.src && o.lane.edge === a.lane.edge && this.clears(a, o)) return;
        if ((a.push > 0 || o.push > 0) && o.still > 1) return;
        if (!meOff && !offO) {
          const dot = o.dx * a.dx + o.dz * a.dz;
          if (dot < -0.6) return;
          if (o.lane.edge === a.lane.edge && !o.lane.src && !a.lane.src) return;
          if (dot > 0.7 && (a.plan.includes(o.lane) || sameTrack(a.lane, o.lane))) return;
          const otherSees = (a.x - o.x) * o.dx + (a.z - o.z) * o.dz >= 0.8;
          if (otherSees && (a.lane.src ? !o.lane.src || a.id < o.id : !o.lane.src && a.id < o.id)) return;
          if (a.lane.src && a.still > 2 && o.v < 1 && !o.held.length) return;
        } else if (o.seen === a && a.still > 1 && (!o.off || a.id < o.id)) return;
        else if ((a.glide !== 0 || o.glide !== 0) && !a.lane.src && !o.lane.src && o.lane.edge === a.lane.edge && o.dx * a.dx + o.dz * a.dz > 0.8 && a.shift === 0 && o.shift === 0 && a.ox === 0 && o.ox === 0) {
          if (queueOf(o.lane) === queueOf(a.lane)) return;
          if (Math.abs(o.lane.lat + o.glide - a.lane.lat - a.glide) > 1.6) return;
        }
        others.push(o);
      });
    }
    if (!others.length) return;
    for (let d = a.hl; d <= R + a.hl; d += 1.2) {
      this.ahead(a, d, B);
      const sh = a.glide ? a.shift + this.glideAhead(a, d - a.hl) : a.helm ? a.helm.sideAt(d - a.hl) : a.shift > 0 ? swingAhead(a, d - a.hl) : a.shift, px = B.x - B.dz * sh + a.ox, pz = B.z + B.dx * sh + a.oz;
      for (const o of others) {
        const rx = px - o.x, rz = pz - o.z;
        const lon = rx * o.dx + rz * o.dz, lat = -rx * o.dz + rz * o.dx;
        if (Math.abs(lon) > o.hl + 0.3 || Math.abs(lat) > o.hw + a.hw * 0.7) continue;
        const gp = Math.max(0, d - a.hl);
        if (gp < a.scanGap) { a.scanGap = gp; a.scanV = Math.max(0, o.v * (o.dx * B.dx + o.dz * B.dz)); a.seen = o; a.blocker = null; }
        return;
      }
    }
  }

  private patient(a: Agent) {
    if (this.time - a.pullSeen > 4) a.pullFrom = this.time;
    a.pullSeen = this.time;
    return this.time - a.pullFrom < 10;
  }

  private heed(a: Agent) {
    const l = a.lane, e = l.edge;
    if (l.src || a.held.length || e.internal || e.roundabout || a.passing || a.push > 0) return;
    for (const s of this.sirens) {
      const rx = a.x - s.x, rz = a.z - s.z, lon = rx * s.dx + rz * s.dz, lat = -rx * s.dz + rz * s.dx;
      if (lon < 0 || lon > clamp(s.v * 4, 25, 70) || Math.abs(s.y! - a.y) > 4) continue;
      const dot = a.dx * s.dx + a.dz * s.dz, same = dot > 0.5;
      if (!same && (dot > -0.7 || lon < 8 || Math.abs(lat) > a.hw + 1.6)) continue;
      if (Math.abs(same ? lat - l.lat : -lat - l.lat) > e.width / 2 + 1.5) continue;
      if (!this.patient(a)) return;
      if (this.sinceJunction(a) + (a.v * a.v) / 10 < a.hl + 5) return;
      const shift = this.kerbShift(a);
      if (same && s.by?.trip?.urgent && !this.opensWay(a, s.by, shift)) return;
      a.shiftGoal = shift;
      a.pull = this.time + (same ? 2 : 1);
      a.intend = null;
      return;
    }
  }

  private opensWay(a: Agent, by: Agent, shift: number) {
    const l = a.lane, e = l.edge;
    if (by.passing || !(sameTrack(by.lane, l) || by.plan.some((q) => sameTrack(q, l)))) return true;
    const need = a.hw + by.hw + 0.7, fit = e.width / 2 - by.hw + 1.0;
    return l.len - a.s > 15 && (Math.abs(l.lat + shift - need) < fit || Math.abs(l.lat + shift + need) < fit);
  }

  private kerbShift(a: Agent) { return roomAside(this, a, this.kerbLean(a)); }
  private kerbLean(a: Agent) {
    const l = a.lane, e = l.edge, ls = e.lanes;
    if (a.cls !== BIKE && ls.length > 1 && l.index < ls.length - 1) {
      if (l.index === 0) return -clamp(e.oneway ? e.width / 2 + l.lat - a.hw + 0.3 : 0.7, 0.4, 1.5);
      return 0;
    }
    return clamp(e.width / 2 - l.lat - a.hw + 0.5, 0.5, 1.8);
  }

  private sinceJunction(a: Agent) {
    let l = a.lane, d = a.s;
    for (let i = 0; i < 6 && d < 40; i++) {
      const n = l.edge.from;
      if (n.group && !n.minor) return d;
      if (!l.back) return i === 0 && a.prev?.src && a.prev.move!.turn !== 'straight' ? d : Infinity;
      l = l.back; d += l.len + 2;
    }
    return Infinity;
  }

  private sirenComing(a: Agent, link: Lane) {
    const g = link.group!, turn = link.move!.turn, e = link.src!.edge;
    for (const s of this.sirens) {
      const rx = g.x - s.x, rz = g.z - s.z, lon = rx * s.dx + rz * s.dz;
      if (lon < -4 || lon > clamp(s.v * 4, 15, 70) || Math.abs(rz * s.dx - rx * s.dz) > 14 || Math.abs(s.y! - a.y) > 4) continue;
      const dot = e.inX * s.dx + e.inZ * s.dz;
      if (dot > 0.6 || (dot < -0.6 && turn !== 'left' && turn !== 'uturn')) continue;
      if (this.patient(a)) return true;
    }
    return false;
  }


  honk(a: Agent) {
    if (this.time < a.honkAt || (a.cls === BIKE && a.blocker?.kind !== 'player')) return;
    if (this.clearance && !a.trip?.urgent && a.blocker?.kind !== 'player' && !a.blocker?.player && a.mood?.act !== 'rage' && this.clearance.startles(a)) { a.honkAt = this.time + 2; return; }
    a.honkAt = this.time + 3.5 + this.rng() * 5;
    this.host.honk(a);
  }

  private decide(a: Agent, raw: number) {
    if (a.wait === 'ped' || a.passing?.kind === 'player') goRound(this, a);
    if (a.mood && this.life.decide(a, a.mood, raw)) return;
    if (passOnPath(this, a, raw)) return;
    const t = a.trip, urgent = !!t?.urgent, l = a.lane, e = l.edge;

    const p = a.passing;
    if (p) {
      const rx = p.x - a.x, rz = p.z - a.z;
      const behind = rx * a.dx + rz * a.dz < -(a.hl + p.hl + 1);
      const blocked = behind && queueOf(l).some((o) => o !== a && Math.abs(o.s - a.s) < o.hl + a.hl + 2);
      const aheadBlocked = !behind && !blocked && queueOf(l).some((o) => o !== a && Math.abs(o.s - a.s) < o.hl + a.hl + 2);
      const giveUp = (a.still > 8 && !urgent && !aheadBlocked) || (!aheadBlocked && pulledAway(a, p, this.bodies));
      if ((behind && (!blocked || l.len - a.s < 5)) || giveUp || (l.src && l.group && !e.from.minor)) { a.passing = null; a.shiftGoal = 0; queueOf(l).sort((p, q) => q.s - p.s); }
    }

    const b = a.scanGap < 30 ? a.blocker : null;
    const byPlayer = !!b && (b.kind === 'player' || !!b.player);
    if (a.wait === 'ped' && a.still > (byPlayer ? 3 - a.nerve * 1.5 : 10) && (byPlayer || a.nerve > 0.7)) this.honk(a);
    else if (a.wait === 'blocked' && a.still > 4 - a.nerve * 2.5 && (byPlayer || a.nerve > 0.5)) this.honk(a);
    else if ((a.wait === 'queue' || a.wait === 'yield') && a.still > 30 && a.nerve > 0.8 && this.rng() < 0.08) this.honk(a);
    else if (urgent && a.still > 1.2) this.honk(a);

    if (a.pull > this.time) return;
    if (a.intend) {
      const to = a.intend;
      a.intend = null;
      if (!l.src && !a.held.length && to.edge === e && this.moveTo(a, to, 1.15)) return;
    }
    if (!l.src && !a.held.length) {
      const body = !!b && b.kind !== 'ped' && b.kind !== 'player' && b.vx * b.vx + b.vz * b.vz < 1 && (urgent || (a.still > (b.dwelling ? 3 : b.ai ? 12 : 4.5) - a.nerve * 2 && !a.queued));
      const o = a.leader, v0 = this.cruise(a, e);
      const slow = !!o && !o.lane.src && o.lane.edge === e && raw < (urgent ? 50 : 30) && o.v < v0 * (urgent ? 0.85 : 0.65);
      const bypass = slow && (o.parked || urgent || (o.cls === BIKE && a.cls !== BIKE && l.len - a.s > 80 && o.v > 2));
      const lingering = !!b && b.kind === 'ped' && !!b.ai && a.still > 3 && a.scanGap < 8 && Math.abs(b.vx * a.dx + b.vz * a.dz) >= Math.abs(b.vz * a.dx - b.vx * a.dz);
      if (lingering) { if (!this.changeLane(a) && l.len - a.s > 4) this.overtake(a, b); }
      else if ((body || bypass) && !this.changeLane(a) && l.len - a.s > (a.cls === BIKE ? 4 : 12)) this.overtake(a, body ? b : null);
      else if (e.lanes.length > 1 && a.cls !== BIKE && l.len - a.s > (t ? 8 : 6)) {
        if (t) {
          const want = this.tripLane(a, l, t.edges, t.i);
          if (want !== l && (a.glide === 0 || urgent)) {
            const to = e.lanes[l.index + Math.sign(want.index - l.index)];
            if (urgent || l.len - a.s < 30) this.moveTo(a, to); else this.askLane(a, to, 1.1);
          } else if (want === l && urgent && slow && a.glide === 0) this.changeLane(a);
        } else if (a.ambient) this.pickLane(a, raw, slow);
      }
    }
    if (a.wait === 'blocked' && edgePast(a, this.agents, this.bodies, this.way.ahead)) return;
    if (a.stuck > (urgent ? 4 : 12) && !this.zones?.held(a)) this.recover(a);
  }

  private recover(a: Agent) {
    const t = a.trip, urgent = !!t?.urgent, l = a.lane, e = l.edge, b = a.blocker;
    const recycle = () => { this.stats.recovered++; this.despawn(a); };
    if (t && this.remaining(a) < (urgent ? 25 : 18)) { this.arrive(a); return; }

    if (a.wait === 'ped') {
      if (a.ambient && a.stuck > (b?.ai ? 15 : 30) && !this.host.visible(a.x, a.z, a.cls === BIKE)) return recycle();
      if (!b || b.kind === 'player') { if (t && a.stuck > 45) this.fail(a); return; }
      if (a.stuck > 30 && !l.src && !this.changeLane(a) && this.sideClear(a, this.freeSide(a), 30)) { a.passing = b; a.shiftGoal = this.freeSide(a); }
      if (a.ambient && a.stuck > (b.ai ? 60 : 150)) return recycle();
      if (t && a.stuck > 45) { if (urgent) this.arrive(a); else this.fail(a); }
      return;
    }

    const free = !l.src && !a.held.length;
    const legit = a.wait === 'red' || a.atLight || ((a.wait === 'queue' || (a.wait === 'yield' && a.leader)) && this.validQueue(a));
    if (a.ambient && free && !legit && a.wait !== 'blocked' && a.wait !== 'red' && a.stuck > 16 && this.rng() < 0.2) {
      const cur = a.plan[0];
      const alt = this.options(a, e).filter((m) => m.to.roam & a.cls && (a.cls === BIKE || this.slips.allows(l, m)) && m.to !== cur?.edge && m.turn !== 'uturn').map((m) => this.g.link(l, m)).filter((q) => q.legal);
      const pickAlt = alt.length ? alt[Math.floor(this.rng() * alt.length)] : null;
      if (pickAlt && (cur?.move?.turn !== 'straight' || pickAlt.move!.turn !== 'left')) { a.plan = [pickAlt]; this.extend(a); }
    }
    if (t && free && a.stuck > (urgent ? 10 : 14) && this.time - t.planned > 14 && t.edges[t.i + 1] && t.i + 1 < t.edges.length - 1) {
      const r = this.route(a.cls, a.x, a.z, a.yaw, t.x, t.z, a, new Map([[t.edges[t.i + 1], 300]]));
      if (r) this.replan(a, r); else t.planned = this.time;
    }
    const q = a.leader;
    if (a.push <= 0 && !b && a.wait === 'queue' && q && q.v < 1 && queueOf(q.lane) === queueOf(l) && Math.abs(q.s - a.s) < a.hl && Math.abs((q.z - a.z) * a.dx - (q.x - a.x) * a.dz) > 1) {
      a.push = 4;
      return;
    }
    const lim = urgent ? 4 : legit ? (a.wait === 'red' ? 18 : 90) : a.wait === 'blocked' ? 16 : 35;
    if (a.stuck < lim + (urgent ? 0 : a.id % 6)) return;
    if (a.ambient && a.stuck > lim + 10 && !this.host.visible(a.x, a.z, a.cls === BIKE)) return recycle();
    if ((a.wait === 'blocked' && b) || (a.wait === 'queue' && a.leader && !legit)) {
      if (free && !a.passing && l.len - a.s > 14 && !this.changeLane(a) && ((b && (urgent || !this.clearance?.queued(b))) || (!b && (a.leader!.parked || urgent)))) {
        const side = this.freeSide(a);
        if (urgent || this.sideClear(a, side, 25)) {
          const o = a.leader;
          a.passing = b ?? { x: o!.x, z: o!.z, vx: 0, vz: 0, hl: o!.hl, hw: o!.hw, dx: o!.dx, dz: o!.dz, kind: 'crash' };
          a.shiftGoal = side; this.stats.recovered++;
        }
      }
      else if (!b && a.push <= 0 && (a.seen || !free)) { a.push = 5; this.stats.recovered++; }
    } else if (a.push <= 0 && a.wait !== 'none' && !(a.leader && a.leader.lane === l)) { a.push = 5; this.stats.recovered++; }
    if (t && free && !legit && a.wait !== 'yield' && a.stuck > lim + (urgent ? 4 : 15) && this.time - t.planned > 10 && e.rev && e.rev.cls & a.cls && e.rev.lanes.length) {
      t.planned = this.time;
      const back = e.rev.lanes[0], s = back.path.project(a.x, a.z).s;
      const r = findRoute([{ lane: back, s, dist: 0 }], goalHits(this.g, t.x, t.z, a.cls, 2, true), a.cls);
      if (r) {
        const { x, z, yaw } = a;
        delist(a); this.leaveQueue(a);
        a.lane = back; a.s = s; a.prev = a.prev2 = null; a.plan = []; a.passing = null; a.shift = a.shiftGoal = a.shiftV = 0; this.startGlide(a, 0, 1); a.blocker = null; a.scanGap = Infinity;
        enlist(a);
        back.path.at(s, C);
        a.ox = x - C.x; a.oz = z - C.z; a.oyaw = wrap(yaw - yawOf(C.dx, C.dz));
        this.pose(a, 0);
        this.replan(a, r);
        a.stuck = Math.min(a.stuck, lim);
        return;
      }
    }
    if (a.ambient && a.stuck > lim + 150 && Math.hypot(a.x - this.focus.x, a.z - this.focus.z) > 100) return recycle();
    if (t && a.stuck > (urgent ? (legit ? 60 : 15) : 75) && !(urgent && a.still < 6)) {
      if (Math.hypot(t.x - a.x, t.z - a.z) < 60) this.arrive(a); else this.fail(a);
    }
  }

  private validQueue(a: Agent) {
    for (let o: Agent | null = a, i = 0; i < 40 && o; i++, o = o.leader) {
      if (i > 0 && o === a) return false;
      if (o.wait === 'red' || o.wait === 'stop' || (i > 0 && (o.wait === 'yield' || o.held.length) && o.stuck < 40 && (a.wait === 'queue' || o.held.length))) return true;
      if (o.parked || o.wait === 'blocked' || o.wait === 'ped' || o.wait === 'held') return false;
    }
    return false;
  }

  private freeSide(a: Agent) {
    const by = a.cls === BIKE ? 1.6 : a.hw * 2 + 1.1;
    return squeezeSide(a, by);
  }

  private sideClear(a: Agent, sft: number, span: number) {
    if (sft === 0) return false;
    a.lane.path.at(a.s, C);
    for (const q of this.agents) {
      if (q === a || q.dead || Math.abs(q.x - C.x) > 160 || Math.abs(q.z - C.z) > 160) continue;
      const rx = q.x - C.x, rz = q.z - C.z;
      if (Math.abs(-rx * C.dz + rz * C.dx - sft) > q.hw + a.hw + 0.3) continue;
      const lon = rx * C.dx + rz * C.dz, oncoming = q.dx * C.dx + q.dz * C.dz < 0;
      if (lon > -(oncoming ? 4 : 8 + q.v) && lon < span + (oncoming ? q.v * 6 + 8 : 5)) return false;
    }
    for (const q of this.bodies) {
      if (q === a.blocker) continue;
      const rx = q.x - C.x, rz = q.z - C.z, lon = rx * C.dx + rz * C.dz;
      if (Math.abs(-rx * C.dz + rz * C.dx - sft) < q.hw + a.hw + 0.4 && lon > -5 && lon < span + Math.hypot(q.vx, q.vz) * 6) return false;
    }
    return true;
  }

  private changeLane(a: Agent) {
    const l = a.lane, ls = l.edge.lanes;
    if (ls.length < 2 || a.cls === BIKE || l.src) return false;
    return (l.index > 0 && this.moveTo(a, ls[l.index - 1])) || (l.index < ls.length - 1 && this.moveTo(a, ls[l.index + 1]));
  }

  private laneFree(a: Agent, to: Lane, slack = 1) {
    const s = (a.s / a.lane.len) * to.len, soft = slack > 1 ? 0.6 : 0;
    const crowds = (o: Agent, d: number) => {
      const need = o.hl + a.hl + 2.5 * slack;
      if (d > 0 ? d < need + (Math.max(0, a.v - o.v) * 1.5 + a.v * soft) * slack + (o.v < 1 && slack >= 1 ? 10 : 0) : -d < need + (Math.max(0, o.v - a.v) * 2 + o.v * soft) * slack) return true;
      return o.glide !== 0 && Math.abs(d) < need + 6;
    };
    for (const o of queueOf(to)) if (crowds(o, o.s - s)) return false;
    for (const o of to.leaving ?? []) if (o !== a && crowds(o, (o.x - a.x) * a.dx + (o.z - a.z) * a.dz)) return false;
    let cur = to, d = -s;
    for (let n = 0; n < 3 && cur.back && d > -35; n++) {
      const up = cur.back, link = this.g.link(up, up.edge.moves.find((m) => m.to === cur.edge)!);
      for (const l of [link, up]) { d -= l.len; for (const o of queueOf(l)) if (o !== a && crowds(o, Math.min(-0.01, d + o.s))) return false; }
      cur = up;
    }
    cur = to; d = to.len - s;
    for (let n = 0; n < 3 && d < 25 && (!cur.edge.to.junction || cur.edge.to.minor); n++) {
      const m = cur.edge.moves.find((q) => q.turn === 'straight');
      if (!m) break;
      const link = this.g.link(cur, m);
      for (const l of [link, link.dst!]) { for (const o of queueOf(l)) if (o !== a && crowds(o, d + o.s)) return false; d += l.len; }
      cur = link.dst!;
    }
    if (gapTaken(a, to, s, slack, this.bodies)) return false;
    to.path.at(s + 6, C);
    for (const b of this.bodiesAround(C.x, C.z, 8, this.cand2)) if (Math.hypot(b.x - C.x, b.z - C.z) < 7) return false;
    return true;
  }

  private signalTurn(a: Agent, to: Lane, secs: number) { a.blink = to.index < a.lane.index ? 'left' : 'right'; a.blinkUntil = this.time + secs; }

  private askLane(a: Agent, to: Lane, slack = 1.3) {
    if (!this.laneFree(a, to, slack)) return false;
    a.intend = to; this.signalTurn(a, to, 1.6);
    return true;
  }

  private moveTo(a: Agent, to: Lane, slack = 1) {
    const from = a.lane, s = (a.s / from.len) * to.len;
    if (!this.laneFree(a, to, slack)) return false;
    const urgent = !!a.trip?.urgent;
    from.path.at(a.s, B); to.path.at(s, C);
    const rx = B.x - C.x, rz = B.z - C.z, lon = rx * C.dx + rz * C.dz, lat = rz * C.dx - rx * C.dz + a.shift + a.glide;
    const s1 = clamp(s + lon, 0, to.len);
    const rest = lon - (s1 - s);
    this.signalTurn(a, to, a.v < 4 ? 3 : 2.2);
    const keep = !a.trip && a.plan[0]?.src ? a.plan[0].move : null;
    delist(a);
    a.lane = to; a.s = s1; a.prev = a.prev2 = null; a.plan = []; a.shift = a.shiftGoal = a.shiftV = 0; a.passing = null; a.blocker = null; a.scanGap = Infinity;
    a.intend = null; a.changedAt = this.time; a.glideSrc = from.shared ?? from;
    a.ox += C.dx * rest; a.oz += C.dz * rest;
    enlist(a);
    this.leaveQueue(a);
    if (keep) { const l = this.g.link(to, keep); if (l.legal && this.slips.allows(to, keep)) a.plan.push(l); }
    this.extend(a);
    this.nextTurn(a);
    this.startGlide(a, lat, Math.min(Math.max(8, this.runway + 3), clamp(a.v * (urgent ? 1.6 : 3.2), 9, urgent ? 38 : 50) * clamp(Math.abs(lat) / 3.3, 0.6, 1.2)));
    if (a.mood && s1 < 12 && a.v > 1 && a.ox === 0) settle(a, a.mood, this.ahead(a, Math.max(0.7, a.hl * 0.75), C));
    return true;
  }

  private runway = 0;
  private nextTurn(a: Agent): Lane | null {
    let d = a.lane.len - a.s;
    for (const l of a.plan) {
      if (l.src && (l.move!.turn !== 'straight' || (l.group && !l.src.edge.to.minor))) { this.runway = d; return l; }
      d += l.len;
    }
    this.runway = d;
    return null;
  }

  private load(a: Agent, to: Lane) {
    const s = (a.s / a.lane.len) * to.len, q = queueOf(to);
    let c = 0;
    for (let j = q.length - 1; j >= 0; j--) {
      const o = q[j];
      if (o.s < s) continue;
      c += Math.max(0, this.cruise(a, to.edge) - o.v) * clamp(1.2 - (o.s - s) / 60, 0, 1);
      break;
    }
    const m = to.funnel ? to.edge.moves.find((q) => q.to === to.funnel!.edge) : undefined;
    if (to.turns && !to.turns.includes('through')) return 50;
    if (m && m.shift + to.index !== to.funnel!.index) c += 3;
    return c;
  }

  private pickLane(a: Agent, raw: number, slow: boolean) {
    const l = a.lane, e = l.edge, ls = e.lanes;
    if (this.time - a.changedAt < 5 || a.glide !== 0 || a.passing) return;
    const escape = wayOut(this.g, l);
    if (escape && this.moveTo(a, escape, 1)) return;
    const sortFor = sorting(e, a.sorted, l.len - a.s);
    if (sortFor) {
      a.sorted = sortFor;
      const only = (q: Lane) => !!q.turns && !q.turns.includes('through');
      const near = [ls[l.index - 1], ls[l.index + 1]].filter(Boolean);
      const exit = a.plan[0]?.move;
      let to: Lane | undefined;
      if (only(l) && l.len - a.s > 10 && this.rng() < 0.8) to = near.find((q) => !only(q));
      else if (!only(l) && exit?.turn === 'straight' && l.len - a.s > 10 && this.rng() < 0.22) to = near.find((q) => only(q) && q.agents.length < 3 && !shut(this.g, q) && serves(this.g, q, (m) => !!(m.to.roam & CAR)));
      if (to && this.moveTo(a, to, 1.1)) return;
    }
    let ahead = l.len - a.s;
    for (let k = -1; k < a.plan.length && ahead < 110; k++) {
      const f = k < 0 ? l : a.plan[k];
      if (k >= 0) ahead += f.len;
      if (f.src) continue;
      if (!f.funnel) continue;
      const m = a.plan[k + 1]?.move;
      if (m && a.plan[k + 1].dst === f.funnel && m.shift + f.index !== f.funnel.index && ahead > f.converge) {
        const to = ls[l.index - Math.sign(m.shift + f.index - f.funnel.index)];
        if (to && this.askLane(a, to, 1.1)) return;
      }
      break;
    }
    const out = this.nextTurn(a), o = a.leader;
    if (this.runway < 18 || l.len - a.s < 6) return;
    const held = !!o && (slow || (raw < 20 && o.v < 2 && (o.wait === 'yield' || o.wait === 'queue') && o.plan[0]?.move?.turn !== 'straight'));
    if (!held || !o || (out && out.move!.turn !== 'straight')) return;
    if (this.rng() > (o.v < 2 ? 0.5 : 0.3)) return;
    if (o.atLight && (o.v > 1 || this.rng() < 0.7)) return;
    let best: Lane | null = null, cost = (o.atLight ? this.load(a, l) * 0.6 - 2 : this.load(a, l) - 2.5);
    for (const to of [ls[l.index - 1], ls[l.index + 1]]) {
      if (!to) continue;
      if (this.runway < 60 && o.v >= 2 && !o.atLight) continue;
      const c = this.load(a, to) + (to.index < l.index ? -0.3 : 0);
      if (c < cost) { cost = c; best = to; }
    }
    if (best) this.askLane(a, best, a.v < 3 ? 1 : 1.4);
  }

  private overtake(a: Agent, b: Body | null) {
    if (a.passing || (b && !a.trip?.urgent && this.clearance?.queued(b))) return;
    const o = a.leader, l = a.lane, e = l.edge, urgent = !!a.trip?.urgent;
    l.path.at(a.s, C);
    let lat: number, hw: number, hl: number, fwd: number;
    if (b) {
      const p = l.path.project(b.x, b.z), c = Math.abs(b.dx * C.dx + b.dz * C.dz), sn = Math.abs(b.dx * C.dz - b.dz * C.dx);
      lat = p.lat; fwd = p.s - a.s; hw = sn * b.hl + c * b.hw; hl = c * b.hl + sn * b.hw;
    } else if (o) { lat = (urgent && o.pull > this.time ? o.shiftGoal : o.shift) + o.lane.lat - l.lat; hw = o.hw; hl = o.hl; fwd = o.s - a.s; }
    else return;
    const rider = a.cls === BIKE, slack = urgent || rider ? 1.0 : 0.1, m = rider ? 0.4 : 0.7;
    if (a.glide !== 0) { a.shift += a.glide; this.startGlide(a, 0, 1); }
    if (a.ox !== 0 || a.oz !== 0) {
      const side = a.oz * C.dx - a.ox * C.dz;
      a.ox += C.dz * side; a.oz -= C.dx * side; a.shift += side;
      if (Math.abs(a.ox) + Math.abs(a.oz) < 0.01) a.ox = a.oz = 0;
    }
    const fits = (sft: number) => Math.abs(l.lat + sft) < e.width / 2 - a.hw + slack;
    const left = lat - hw - a.hw - m, right = lat + hw + a.hw + m;
    const sft = fits(left) ? left : fits(right) ? right : 0;
    const oncoming = !e.oneway && l.lat + sft < a.hw;
    if ((oncoming && a.trip && this.remaining(a) < fwd + hl + 20) || !sft || !this.sideClear(a, sft, Math.max(fwd + hl + 10, 15) + (oncoming ? 25 : 0))) { if (!a.passing) a.shiftGoal = 0; return; }
    a.shiftGoal = sft;
    a.passing = b ?? { x: o!.x + o!.dx * o!.v * 3, z: o!.z + o!.dz * o!.v * 3, vx: 0, vz: 0, hl: o!.hl, hw: o!.hw, dx: o!.dx, dz: o!.dz, kind: 'crash' };
  }


  private startGlide(a: Agent, from: number, len: number) {
    if (!from) a.glideSrc = null;
    a.glide = a.glideFrom = Math.abs(from) < 0.02 ? 0 : from; a.glideAt = 0; a.glideLen = len; a.slope = 0;
  }

  pose(a: Agent, ds: number, dt = 0) {
    const wb = Math.max(0.7, a.hl * 0.75);
    if (a.cls !== BIKE) round(a, wb, this.laid);
    const off = a.ox !== 0 || a.oz !== 0 ? Math.sqrt(a.ox * a.ox + a.oz * a.oz) : 0, rate = off > 0 ? clamp(off * 0.15, 0.1, 0.7) : 0;
    along(a, wb, A, this.laid); along(a, -wb, B, this.laid);
    let fx = A.x - B.x, fz = A.z - B.z;
    const fl = Math.sqrt(fx * fx + fz * fz);
    if (fl < 0.4) { fx = A.dx; fz = A.dz; B.x = A.x - fx * 2 * wb; B.z = A.z - fz * 2 * wb; } else { fx /= fl; fz /= fl; }
    if (off > 0) {
      const keep = Math.max(0, 1 - (ds * rate) / off);
      a.ox *= keep; a.oz *= keep;
    }
    if (a.glide !== 0 && ds > 0) {
      a.glideAt += ds / a.glideLen;
      const u = Math.min(1, a.glideAt);
      const w = u * u * u * (10 + u * (6 * u - 15));
      a.glide = u >= 1 ? 0 : a.glideFrom * (1 - w);
      a.slope = u >= 1 ? 0 : (-a.glideFrom * 30 * u * u * (1 - u) * (1 - u)) / a.glideLen;
    }
    let steer = off > 0.01 ? Math.atan(((-a.ox * fz + a.oz * fx) * rate) / off) * Math.min(1, off * 1.5) : 0;
    if (a.slope) steer -= clamp(Math.atan(a.slope), -0.45, 0.45);
    if (a.shiftV !== 0) steer -= clamp(Math.atan2(a.shiftV, Math.max(a.v, 2.5)) * 0.9, -0.3, 0.3);
    let side = a.shift + a.glide;
    if (a.mood) { side += a.mood.nudge; steer += a.mood.steer + (a.mood.trim ? unwind(a.mood, ds) : 0); }
    const x = (A.x + B.x) / 2 - fz * side + a.ox, z = (A.z + B.z) / 2 + fx * side + a.oz;
    let yaw: number;
    if (dt > 0) {
      const lead = Math.min(2.5, a.v * 0.16);
      along(a, wb + lead * 2, C, this.laid);
      const hx = C.x - B.x, hz = C.z - B.z;
      const aim = (lead > 0.05 && hx * fx + hz * fz > 0.4 * wb ? yawOf(hx, hz) : yawOf(fx, fz)) + steer;
      const diff = wrap(aim - a.yawBody);
      if (ds > 0 || Math.abs(diff) > 0.01) {
        const w0 = 14, lim = 0.3 + a.v / Math.max(2.4, a.hl * 1.25), n = dt > 0.04 ? Math.ceil(dt / 0.04) : 1, h = dt / n;
        let moved = 0;
        for (let i = 0; i < n; i++) { a.yawRate = clamp(a.yawRate + (w0 * w0 * (diff - moved) - 1.9 * w0 * a.yawRate) * h, -lim, lim); moved += a.yawRate * h; }
        yaw = a.yawBody + moved;
      } else { yaw = a.yawBody; a.yawRate = 0; }
    } else { yaw = yawOf(fx, fz) + steer; a.yawRate = 0; }
    a.yawBody = wrap(yaw);
    a.x = x; a.z = z;
    if (a.oyaw !== 0) { a.oyaw *= Math.exp(-ds / 2.5); if (Math.abs(a.oyaw) < 1e-3) a.oyaw = 0; }
    const y = a.oyaw ? wrap(a.yawBody + a.oyaw) : a.yawBody;
    if (y !== a.yaw) { a.yaw = y; a.dx = -Math.sin(y); a.dz = -Math.cos(y); }
  }

  private fail(a: Agent) { this.finish(a, false); }
  private arrive(a: Agent) { this.finish(a, true); }

  private finish(a: Agent, ok: boolean) {
    if (a.helm) { a.helm.ended(); return; }
    const t = a.trip!;
    a.trip = null; a.stuck = 0; a.still = 0; a.indicator = null;
    t.done(ok);
    if (t.chase && ok && a.v > 3) { a.coast = this.time; return; }
    this.park(a);
  }

  private park(a: Agent) {
    a.parked = true; a.coast = 0; a.v = 0; a.acc = 0; a.plan = [];
    a.shiftGoal = a.shift; a.indicator = null; a.passing = null;
    this.unreserve(a); this.leaveQueue(a);
  }


  adopt(kind: VehicleKind, x: number, z: number, yaw: number, v: number, lane: Lane, s: number): Agent {
    const a = this.add(kind, lane, s, Math.max(0, v), false)!;
    a.pace = 1; a.nerve = 0.6;
    lane.path.at(s, C);
    a.ox = x - C.x; a.oz = z - C.z;
    a.oyaw = wrap(yaw - yawOf(C.dx, C.dz));
    if (Math.abs(a.oyaw) > 1.2) a.v = Math.min(a.v, 3);
    this.pose(a, 0);
    return a;
  }

  roam(kind: VehicleKind, x: number, z: number, yaw: number, v: number, snap = false): Agent | null {
    const h = cruiseLane(this.g, x, z, yaw, (q) => this.roomOn(q.lane, q.s, 5), snap ? 7 : 4);
    if (!h) return null;
    const a = this.adopt(kind, x, z, yaw, v, h.lane, h.s);
    if (snap) { a.ox = a.oz = a.oyaw = 0; this.pose(a, 0); }
    a.cruising = true; a.pace = 0.85;
    return a;
  }

  private committed(a: Agent) {
    let k = a.lane.src ? 0 : -1;
    for (const l of a.held) k = Math.max(k, a.plan.indexOf(l.dst ?? l));
    return a.lane.src || (a.held.length && a.v > 4) ? Math.min(k, a.plan.length - 1) : -1;
  }

  route(cls: number, x: number, z: number, yaw: number, tx: number, tz: number, a?: Agent, avoid?: Map<Edge, number>): Route | null {
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    let own: Hit[] | null = null;
    if (a) {
      const k = this.committed(a);
      own = [{ lane: k >= 0 ? a.plan[k] : a.lane, s: k >= 0 ? 0 : a.s, dist: 0 }];
    }
    for (const [wide, core] of [[1, false], [3, true], [6, false]] as [number, boolean][]) {
      const starts = (own ?? startHits(this.g, x, z, cls, wide, core)).map((h) => {
        h.lane.path.at(h.s, C);
        return { ...h, extra: own ? 0 : (1 - (C.dx * fx + C.dz * fz)) * 12 };
      });
      const r = findRoute(starts, goalHits(this.g, tx, tz, cls, wide, core), cls, avoid);
      if (r) return r;
    }
    return null;
  }

  setTrip(a: Agent, r: Route, x: number, z: number, done: (ok: boolean) => void, opts: { speed?: number; urgent?: boolean } = {}) {
    const old = a.trip;
    const chase = !!opts.urgent && ((!!old && this.time - old.updated < 4 && Math.hypot(old.x - x, old.z - z) < 60) || a.coast > 0);
    if (a.mood) this.life.undress(a);
    a.trip = { x, z, edges: r.edges, i: 0, goal: r.goal, speed: opts.speed && opts.speed > 0 ? opts.speed : undefined, urgent: !!opts.urgent, chase, done, planned: this.time, updated: this.time };
    a.parked = false; a.ambient = false; a.cruising = false; a.halt = 0; a.coast = 0;
    this.replan(a, r);
    old?.done(false);
  }

  private replan(a: Agent, r: Route) {
    const t = a.trip!, k = r.start.lane === a.lane ? -1 : a.plan.indexOf(r.start.lane);
    if (k >= 0) {
      a.plan.length = k + 1;
      for (const l of [...a.held]) if (l !== a.lane && !a.plan.includes(l)) this.pass(a, l);
      t.i = -a.plan.filter((l) => !l.src).length;
    } else {
      this.unreserve(a);
      a.plan = [];
      t.i = 0;
    }
    t.edges = r.edges; t.goal = r.goal; t.planned = this.time;
    this.extend(a);
  }

  remaining(a: Agent) {
    const t = a.trip!, gs = t.goal.s / t.goal.lane.len, last = t.edges.length - 1;
    if (t.i >= last) return Math.max(0, gs * a.lane.len - a.s);
    let d = a.lane.len - a.s, i = t.i;
    for (const l of a.plan) {
      if (!l.src && ++i >= last) return d + gs * l.len;
      d += l.len;
    }
    return d + 500;
  }
}
