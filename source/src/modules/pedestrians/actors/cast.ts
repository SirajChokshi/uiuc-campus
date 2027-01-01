import { addOwnPassenger, isOwnPassenger, ownPassengerBoards, removeOwnPassenger, watchAboard, watchDriver } from '../../../core/peaceful-borrow/borrow.ts';
import { peacefulSpares } from '../../player/peaceful-start/start.ts';
import { nearDoor } from '../../vehicles/entry-hands/grip.ts';
import { mayHarm, refuseBy } from '../../../core/peaceful-vehicles.ts';
import { yawFromDir } from '../../../core/geo.ts';
import { actorHeld } from '../people-pdata9/persona.ts';
import { peacefulUnreported } from '../../player/peaceful-start/start.ts';
import type { XZ } from '../../../core/data.ts';
import type { V3 } from '../../../core/physics.ts';
import { fellActor, reelActor } from '../ncarin2/struck.ts';
import { outdoors } from '../nreact/room.ts';
import { onTerrain } from '../people-infree/floor.ts';
import type { Anim } from '../../characters/api.ts';
import type { SeatRole, Vehicle } from '../../vehicles/api.ts';
import type { Agent } from '../agent.ts';
import type { HitCause } from '../api.ts';
import { SLIDE, slideAcross } from '../bugseat/across.ts';
import { line as quip } from '../chatter.ts';
import { lying, riseFor } from '../nreact/rise.ts';
import { bandAt, type Band } from '../corridor.ts';
import { calmly } from '../peaceful-pdata/calm.ts';
import { LOWEST, type Levels } from '../levels.ts';
import type { Crossing, WEdge } from '../network.ts';
import type { Sim, World } from '../sim.ts';
import { Courtesy } from '../tightrooms/courtesy.ts';
import { drivingOff } from '../nfollow/kerbside.ts';
import { inLane, leftInRoad, offLane } from '../nfollow/kerb.ts';
import { footsteps } from '../nfollow/footsteps.ts';
import { holdMark, reach } from '../nfollow/mark.ts';
import { ontoSpan } from '../nfollow/threshold.ts';
import { calmActor } from '../peaceful-pdata/actors.ts';
import { carried } from '../nfollow/snag.ts';
import { carryTumble, startTumble, tumbleAnim } from '../tumble.ts';
import { angleDiff, clamp, segT, type Rng, type Sample } from '../util.ts';
import type { Actor, ActorOptions, ActorPoint, ActorState, BoardOptions, DismissOptions, ExitOptions, FleeOptions, FollowOptions, LeadOptions, WalkOptions } from './api.ts';
import { Budget, searching, type Job } from './grid.ts';
import { coneSight, doorNear, entrance, exits, type Cover, type Doorway, type Scene, type Sight } from './cover.ts';
import { waitsAshore } from '../nwater/shore.ts';
import { arrange, pursue, slot, swing } from './follow.ts';
import { attend, company, setOut, spare, watcherFor } from '../entry-pal/hook.ts';
import type { Watcher } from '../entry-pal/watch.ts';
import { toPt, type ActorControl, type Borrower, type Loan, type ActorEnv, type Climb, type Pt, type Rider } from './host.ts';
import { keepPersona, keptPersona, onRecast, personaOn, recastPersona, spoken, type ActorPersona, type Recast } from './persona.ts';
import { legAt, Router, type Leg, type Route } from './router.ts';
import { Passage, type Threshold } from './threshold.ts';
import { vacant, man } from '../nfollow/vacant.ts';
import { endOf, otherSeat, roomAt } from '../../vehicles/entry-riders/squeeze.ts';
import { keptSeat } from '../../vehicles/entry-riders/sameSeat.ts';
import { giveWay, stopWaiting, waitsTurn } from '../../vehicles/entry-riders/giveWay.ts';
import { exitPace } from '../../vehicles/entry-riders/pace.ts';
import { guardActors } from '../peaceful-push/guard.ts';
import { Watchdog } from '../people-pop/watchdog.ts';
import { Suspended, seated } from '../entry-lend/suspend.ts';

const WALK = 1.6, JOG = 4.0, SPRINT = 7.6, R = 0.3;
const NEAR = 110;
const LOOK: Sample = { x: 0, z: 0, dx: 0, dz: 0 }, HERE: Sample = { x: 0, z: 0, dx: 0, dz: 0 };
const band: Band = { lo: 0, hi: 0, min: 0, max: 0 };
const ONCE: Partial<Record<Anim, number>> = { jump: 0.9, jump_land: 0.6, hit: 0.6, punch: 0.7 };
const STILL = new Set<Anim>(['sit', 'sit_ground', 'drive', 'ride', 'ride_stand', 'down']);
const SELF = { x: 0, z: 0, vx: 0, vz: 0 };
const PLACES: { flank: number; n: number }[] = [];
const URGES = ['This way!', 'Come on, keep up!', 'Over here!'];

type Done = (ok: boolean) => void;
type Order =
  | { kind: 'idle' }
  | { kind: 'walk'; asked: Pt; to: Pt; speed: number; within: number; done: Done; direct?: boolean; fixed?: boolean; door?: Doorway }
  | { kind: 'lead'; to: Pt; speed?: number; run: boolean; within: number; leash: number; who?: () => ActorPoint; lines: string[]; waiting: boolean; nag: number; done: Done; waited: number }
  | { kind: 'follow'; who: () => ActorPoint; gap: number; run: boolean; top?: number; catchUp: boolean; mark: boolean; ride: boolean; role?: SeatRole; skip?: Vehicle; rest: boolean; replan: number; lost: number }
  | { kind: 'flee'; who: () => ActorPoint; speed: number; dist: number; time: number; replan: number; done: Done }
  | { kind: 'board'; v: Vehicle; seat: Seat; index: number; way: boolean; hurry: boolean; to: Pt; speed: number; time: number; done: Done; back?: Order; auto?: boolean }
  | { kind: 'go' };

type Seat = 'driver' | 'passenger';
interface Ride {
  v: Vehicle; seat: Seat; index: number; rider: Rider | null; tried: boolean; after?: Order; auto: boolean; left: number;
  swing: number; pending?: Done; out?: Done; climbs?: boolean;   brake?: number;   slide?: number;
}
interface Going { paced: boolean; done: Done; result: Promise<boolean>; speed: number; to: Pt | null; ends: '' | 'door' | 'there'; door?: Doorway | null; delay: number; t: number; unseen: number; check: number; stuck: number }
interface Car { v: Vehicle; x: number; y: number; z: number; fx: number; fz: number; hw: number; hl: number; speed: number }

class Track {
  x = 0; z = 0; y: number | undefined; vx = 0; vz = 0; speed = 0; hx = 0; hz = -1; seen = false; jumped = false; turned = false;
  trail: number[] = [];
  update(p: Pt, dt: number, known?: { vx: number; vz: number }) {
    this.jumped = false;
    if (!this.seen) { this.x = p.x; this.z = p.z; this.y = p.y; this.seen = true; this.trail = [p.x, p.z]; return; }
    const dx = p.x - this.x, dz = p.z - this.z, d = Math.hypot(dx, dz);
    if (d > 8 + dt * 40) { this.jumped = true; this.vx = this.vz = 0; this.trail = [p.x, p.z]; }
    else if (known) { this.vx = known.vx; this.vz = known.vz; }
    else if (dt > 0) { const k = Math.min(1, dt * 6); this.vx += (dx / dt - this.vx) * k; this.vz += (dz / dt - this.vz) * k; }
    this.x = p.x; this.z = p.z; this.y = p.y;
    this.speed = Math.hypot(this.vx, this.vz);
    if (this.speed > 0.6) {
      if ((this.vx * this.hx + this.vz * this.hz) / this.speed < -0.4) { this.hx = this.vx / this.speed; this.hz = this.vz / this.speed; this.turned = true; }
      else swing(this, this.vx, this.vz, dt * (known ? 4.5 : 3.5));
    }
    const n = this.trail.length;
    if (Math.hypot(p.x - this.trail[n - 2], p.z - this.trail[n - 1]) > 1) {
      this.trail.push(p.x, p.z);
      if (this.trail.length > 160) this.trail.splice(0, 2);
    }
  }
}

function sparing<T extends { report(cause: HitCause, byPlayer: boolean, speed: number, crime?: boolean): void }>(l: T): T {
  const report = l.report;
  l.report = (cause, byPlayer, speed, crime) => { if (!peacefulUnreported(cause)) report(cause, byPlayer, speed, crime); };
  return l;
}
const promise = () => { let done!: Done; const p = new Promise<boolean>((r) => (done = r)); return { p, done }; };
const num = (v: number | undefined, d: number, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? clamp(v, lo, hi) : d);

export class Cast {
  readonly list: ActorBody[] = [];
  readonly sim: Sim; readonly world: World; readonly levels: Levels; readonly router: Router; readonly rng: Rng; readonly env: ActorEnv;
  cars: Car[] = [];
  time = 0;
  private surveyed = { x: 1e9, z: 1e9 };

  constructor(sim: Sim, rng: Rng, env: ActorEnv = {}) {
    watchAboard((v) => this.list.filter((c) => c.borrowSeat(v)));
    watchDriver((v) => this.list.some((c) => c.borrowSeat(v) === 'driver'));
    const h = sim.host();
    this.sim = sim; this.world = h.world; this.levels = h.levels; this.rng = rng; this.env = env; this.ensure = h.ensure;
    this.router = new Router(sim.net, sim.obs, h.levels, h.world, env.route);
    this.budget = new Budget(env.slice);
    this.sight = env.sight ?? coneSight(sim, NEAR);
  }
  readonly ensure: (e: WEdge) => void;
  readonly budget: Budget;
  private cursor = 0;
  ticking = false;

  spawn(at: ActorPoint, yaw: number, opts: ActorOptions = {}): Actor | null {
    const p = toPt(at);
    if (!p) return null;
    opts ??= {};
    const f = this.sim.focus, obs = this.sim.obs;
    const room = this.room(p.x, p.z);
    const indoor = !!room && opts.indoor !== false;
    if (!indoor) this.survey(p.x, p.z);
    let { x, z } = p, y: number;
    if (indoor) {
      const s = this.env.freeInside?.(x, z);
      if (s && (p.y === undefined || Math.abs(s.y - p.y) < 2)) { x = s.x; z = s.z; y = s.y; } else y = p.y ?? f.y;
    } else {
      const near = p.y ?? (Math.hypot(x - f.x, z - f.z) < 60 ? f.y : LOWEST);
      if (!obs.free(x, z, 0.22) && !this.sim.net.nearest(x, z, 2, (e) => e.through || !!e.deck)) {
        const seated = opts.anim !== undefined && STILL.has(opts.anim) && !obs.buildingAt(x, z);
        if (!seated) {
          this.router.cars = [];
          const s = this.router.stand(x, z, 2.5) ?? this.router.resolve(p, f);
          if (s) { x = s.x; z = s.z; }
        }
      }
      y = obs.lift(x, z, this.world.groundY(x, z, near));
      if (p.y !== undefined && STILL.has(opts.anim ?? 'idle') && Math.abs(p.y - y) < 1) y = p.y;
    }
    yaw = Number.isFinite(yaw) ? yaw : 0;
    const shy = !!opts.unseen && this.sees(x, y, z);
    const cover = shy && !(opts.anim && STILL.has(opts.anim)) ? this.coverFor({ x, y, z }, indoor ? room : null) : null;
    const a = this.sim.spawnNpc(cover ?? { x, y, z }, cover ? yawFromDir(x - cover.x, z - cover.z) : yaw, actorHeld({
      ...opts, indoor, greet: opts.greet ?? !!opts.lines?.length, anim: 'idle',
    }));
    if (indoor && room) a.npc!.building = f.inside ?? a.npc!.building;
    const c = new ActorBody(this, a, opts, indoor ? room : null);
    a.npc!.actor = c;
    this.list.push(c);
    if (cover) c.arrive({ x, y, z }, yaw, cover.door); else if (shy) c.hideFor();
    return c;
  }

  sees(x: number, y: number, z: number) {
    const f = this.sim.focus;
    return Math.hypot(x - f.x, z - f.z) <= NEAR && this.sight.sees(x, y, z);
  }
  private sight: Sight;
  private sceneOf?: Scene;
  get scene(): Scene {
    return (this.sceneOf ??= {
      sim: this.sim, world: this.world, router: this.router,
      sees: (x, y, z) => this.sees(x, y, z),
      buildings: (x, z, r) => this.env.buildings?.(x, z, r) ?? [...new Set(this.sim.spots.near(x, z, r).doors.map((d) => d.building))],
      taken: (x, z, r) => this.inCar(x, z, 0.5) || this.list.some((c) => Math.abs(c.position.x - x) < r && Math.abs(c.position.z - z) < r),
    });
  }
  private coverFor(at: V3, room: string | null): Cover | null {
    if (room) return this.hideInside(at);
    this.around(at.x, at.z);
    const c = entrance(this.scene, at, this.rng() * 6.28);
    this.router.cars = [];
    return c;
  }
  hideInside(at: V3, orFar = false): Cover | null {
    const env = this.env, f = this.sim.focus, room = this.room(at.x, at.z);
    if (!room || !env.freeInside) return null;
    const away = Math.atan2(at.z - f.z, at.x - f.x);
    let fallback: Cover | null = null, most = 0;
    for (const r of [5, 8, 12, 3.5]) for (const k of [0, 0.7, -0.7, 1.4, -1.4, 2.2, -2.2, 3.1]) {
      const s = env.freeInside(at.x + Math.cos(away + k) * r, at.z + Math.sin(away + k) * r);
      if (!s || Math.abs(s.y - at.y) > 1.5 || this.room(s.x, s.z) !== room) continue;
      const d = Math.hypot(s.x - at.x, s.z - at.z), df = Math.hypot(s.x - f.x, s.z - f.z);
      if (d < 2.5 || df < 3 || (env.clearInside && !env.clearInside(at.x, at.z, s.x, s.z, at.y))) continue;
      if (!this.sees(s.x, s.y, s.z)) return s;
      if (df > most) { most = df; fallback = s; }
    }
    return orFar ? fallback : null;
  }

  room(x: number, z: number) {
    const r = this.env.inside?.();
    return r && r.contained(x, z) ? r.key : null;
  }

  survey(x: number, z: number, later = false) {
    if (Math.hypot(x - this.surveyed.x, z - this.surveyed.z) < 30) return;
    if (later) { if (!this.pending) { this.surveyed = { x, z }; this.pending = this.levels.surveying(x, z, 60); } return; }
    this.surveyed = { x, z };
    this.pending = null;
    this.levels.survey(x, z, 60);
  }
  private pending: Generator<void> | null = null;

  around(x: number, z: number, skip?: Vehicle) {
    this.router.cars = Math.hypot(x - this.sim.focus.x, z - this.sim.focus.z) < 100 ? this.cars.filter((c) => Math.abs(c.speed) < 1 && c.v !== skip) : [];
  }

  update(dt: number, vehicles: readonly Vehicle[]) {
    this.time += dt;
    this.budget.reset(clamp(dt * 60, 1, 2));
    for (let i = this.echoes.length - 1; i >= 0; i--) {
      const q = this.echoes[i];
      if ((q.t -= dt) <= 0) { this.echoes.splice(i, 1); this.env.sound?.('door_close', q.at); }
    }
    if (!this.list.length) return;
    if (dt > 0.25) dt = 0.25;
    if (this.pending) { const end = performance.now() + 1; do { if (this.pending.next().done) { this.pending = null; break; } } while (performance.now() < end); }
    this.gather(vehicles);
    this.router.cars = [];
    if (this.env.brawl) spare(this);
    for (let i = 0, n = this.list.length, k = ++this.cursor; i < n; i++) this.list[(k + i) % n].pursue();
    for (let i = 0; i < this.list.length; i++) {
      const c = this.list[i];
      this.ticking = true;
      try { c.tick(dt); } catch (e) { console.warn('[actors]', e); c.recover(); }
      this.ticking = false;
    }
  }

  private echoes: { t: number; at: V3 }[] = [];
  shutLater(at: V3) { this.echoes.push({ t: 0.5, at }); }

  threshold(p: V3, door: Doorway): Threshold {
    const { fx, fz } = door, reach = 4.5, obs = this.sim.obs;
    let depth = this.env.wall?.(p.x, p.y + 1.2, p.z, -fx, -fz, reach) ?? Infinity;
    if (depth === Infinity) for (let u = 0.1; u < reach; u += 0.15) {
      const x = p.x - fx * u, z = p.z - fz * u;
      if (obs.buildingAt(x, z) || obs.hits(x, z, 0.05, undefined, true)) { depth = u; break; }
    }
    const listed = (p.x - door.x) * fx + (p.z - door.z) * fz;
    depth = Math.max(0.3, Math.min(depth, listed > 0 ? listed + 0.1 : 0.8));
    return { fx, fz, depth, sound: door.sound };
  }

  private gather(vs: readonly Vehicle[]) {
    this.cars.length = 0;
    for (const v of vs) {
      const p = v?.position;
      if (!p) continue;
      let near = false;
      for (const c of this.list) { const a = c.position; if (c.body.dist < NEAR && Math.abs(a.x - p.x) < 60 && Math.abs(a.z - p.z) < 60) { near = true; break; } }
      if (!near) continue;
      const fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw);
      this.cars.push({ v, x: p.x, y: p.y, z: p.z, fx, fz, hw: (v.size?.x || 1.9) / 2, hl: (v.size?.z || 4.5) / 2, speed: v.speed || 0 });
    }
  }

  inCar(x: number, z: number, r = 0.3) {
    for (const c of this.cars) {
      const ox = x - c.x, oz = z - c.z;
      if (Math.abs(ox) < 12 && Math.abs(oz) < 12 && Math.abs(ox * c.fx + oz * c.fz) < c.hl + r && Math.abs(oz * c.fx - ox * c.fz) < c.hw + r) return true;
    }
    return false;
  }
}

export class ActorBody implements Actor, ActorControl {
  readonly body: Agent;
  hidden = false;
  gaze: V3 | null = null;
  private eyes: V3 = { x: 0, y: 0, z: 0 };
  private cast: Cast;
  private opts: ActorOptions;
  private order: Order = { kind: 'idle' };
  private track = new Track();
  private path: Route | null = null;
  private s = 0;
  private inside: string | null;
  private idleAnim: Anim;
  private gesture: Anim | null = null; private gestureT = 0;
  private faceAt: Pt | null = null;
  private hurt = 0; private hurtKind: 'stagger' | 'air' | 'down' | 'dodge' | null = null;
  private floorY = 0; private dodX = 0; private dodZ = 0;
  private health = 0;
  private stalls = 0; private checkT = 0; private checkS = 0; private ghost = 0; private fails = 0;
  private shun = new Set<WEdge>();
  private side = 0; private sideGoal = 0; private think = 0; private sight = false; private brake = 1;
  private off = 0;
  private gait: Anim = 'idle';
  private ride: Ride | null = null;
  private moving = false; private waiting = false;
  private acc = 0;
  private lastEdge: WEdge | null = null;

  constructor(cast: Cast, a: Agent, opts: ActorOptions, inside: string | null) {
    this.cast = cast; this.body = a; this.inside = inside;
    const persona = personaOn(a, opts);
    this.lines = opts.lines;
    onRecast(a, () => this.recastNow());
    this.opts = { ...opts, gender: persona.gender };
    if (persona.role !== undefined) this.opts.role = persona.role;
    if (a.name) this.opts.name = a.name;
    if (opts.sex) this.opts.sex = persona.gender;
    if (opts.lines?.some((l) => l.includes('{'))) this.opts.lines = opts.lines.map((l) => spoken(l, persona));
    if (a.npc) {
      a.npc.opts.gender = persona.gender;
      if (persona.role !== undefined) a.npc.opts.role = persona.role;
      if (a.name) a.npc.opts.name = a.name;
      if (this.opts.lines) a.npc.opts.lines = this.opts.lines;
    }
    this.idleAnim = 'idle';
    if (opts.anim) this.play(opts.anim);
    a.anim = this.gesture ?? this.idleAnim;
  }

  get persona(): ActorPersona { return keptPersona(this.body)!; }
  get gender() { return this.persona.gender; }
  get role() { return this.persona.role; }
  get name() { return this.body.name; }
  get pronouns() { return this.persona.pronouns; }
  get voice() { return this.persona.voice; }
  get appearance() { return keepPersona(this.body); }
  recast(role: string, o?: Recast) { recastPersona(this.body, role, o); }
  private lines: string[] | undefined;
  private recastNow() {
    const a = this.body, p = this.persona;
    this.opts.gender = p.gender;
    this.opts.role = p.role;
    if (a.name) this.opts.name = a.name;
    if (this.opts.sex) this.opts.sex = p.gender;
    if (this.opts.appearance) this.opts.appearance = a.look;
    if (this.lines?.some((l) => l.includes('{'))) {
      this.opts.lines = this.lines.map((l) => spoken(l, p));
      if (a.npc) a.npc.opts.lines = this.opts.lines;
    }
    this.ride?.rider?.dress?.(a.look);
    this.afterglow?.rider?.dress?.(a.look);
  }
  get position(): V3 { return this.body.position; }
  get yaw() { return this.body.yaw; }
  get speed() { return this.body.speed; }
  get ped() { return this.body; }
  get vehicle() { return this.ride?.v ?? null; }
  get cabinSeat() { const r = this.ride ?? (this.order.kind === 'board' ? this.order : null); return r?.v.cabin?.seats[r.index] ?? null; }
  get driving() { return this.ride?.seat === 'driver'; }
  get alive() { return this.body.alive; }
  get state(): ActorState {
    if (!this.body.alive) return 'removed';
    if (this.loan) return this.loan.state;
    if (this.ride) return this.ride.pending ? 'board' : 'ride';
    if (this.hurtKind === 'stagger' || this.hurtKind === 'air') return 'hurt';
    if (this.hurtKind === 'down') return 'down';
    return this.waiting ? 'wait' : this.order.kind === 'go' ? 'walk' : this.order.kind;
  }
  get route() { return this.path; }


  private unclaim() { this.claimed?.cabin?.release(this); this.claimed = null; }
  private claimed: Vehicle | null = null;
  private cancel() {
    const o = this.order;
    if (o.kind === 'board') this.unclaim();
    this.watcher?.drop();
    this.order = { kind: 'idle' }; this.tries = 0;
    this.setPath(null); this.waiting = false; this.fails = 0; this.shun.clear(); this.track = new Track();
    if ('done' in o) o.done(false);
  }
  private finish(ok: boolean) {
    const o = this.order;
    if (o.kind === 'board') this.unclaim();
    this.order = { kind: 'idle' }; this.tries = 0;
    this.setPath(null); this.waiting = false; this.fails = 0; this.shun.clear();
    if ('done' in o) o.done(ok);
  }
  private begin(o: Order) {
    if (this.aside && o.kind !== 'board') { this.aside.put(o); return; }
    this.handBack('replaced');
    this.cancel(); this.lure = null; this.reveal(); this.comeOut(WALK);
    this.faceAt = null; this.rested = 0; this.escorting = false; this.hop = false; this.kerb = this.shuffle = null; this.blind = 0; this.led = this.outOfView = 0; this.gliding = false;
    this.idleAnim = 'idle'; this.gesture = null;
    this.order = o;
  }
  private tries = 0; private noWay = false;
  private setPath(r: Route | null) {
    this.drop(); this.noWay = false;
    this.veil = 0; this.vaulted = 0;
    if (this.passage && !this.passage.out) this.abandon();
    if (this.veiled) { this.veiled = false; this.hidden = false; }
    this.path = r; this.s = 0; this.checkT = 0; this.checkS = 0; this.stalls = 0; this.off = 0; this.ghost = 0;
  }
  private plan(to: Pt, bold = false, direct?: number): Job<Route | null> {
    const from = this.passage?.out ? this.passage.spot : this.position;
    if (this.inside) return this.indoors(to);
    this.cast.around(from.x, from.z);
    if (to.y !== undefined) this.cast.survey(to.x, to.z);
    const job = this.cast.router.routing({ x: from.x, y: from.y, z: from.z }, { ...to }, { bold, direct, shun: this.shun.size ? new Set(this.shun) : undefined });
    this.cast.router.cars = [];
    return job;
  }
  private job: { run: Job<Route | null>; then: (r: Route | null) => void; x: number; z: number; since: number } | null = null;
  private drop() { if (this.job) { const j = this.job; this.job = null; j.run.return(null); } }
  private ask(run: Job<Route | null>, then: (r: Route | null) => void) {
    if (this.aside) return;
    this.drop(); this.noWay = false;
    const got = this.cast.budget.run(run, !this.cast.ticking);
    if (got) then(got.v); else this.job = { run, then, x: this.position.x, z: this.position.z, since: this.cast.time };
  }
  pursue() {
    const j = this.job;
    if (!j) return;
    const waited = this.cast.time - j.since, eager = this.path ? 0 : waited > 2.2 ? 10 : waited > 1.2 ? 1 : 0;
    let got: { v: Route | null } | null;
    try { got = this.cast.budget.run(j.run, false, eager); } catch (e) { console.warn('[actors]', e); got = { v: null }; }
    if (!got) return;
    this.job = null;
    let r = got.v;
    const p = this.position, moved = Math.hypot(p.x - j.x, p.z - j.z);
    if (r && moved > 1.5 && !r.slip) {
      const u = r.line.project(p.x, p.z, 0, Math.min(r.line.len, moved * 2 + 6)), m = r.line.sample(u, LOOK);
      if (this.clear(p.x, p.z, m.x, m.z) || moved < 6) r = this.cast.router.splice(r, u, [p.x, p.z, m.x, m.z]);
    }
    try { j.then(r); } catch (e) { console.warn('[actors]', e); this.recover(); }
  }
  private take(o: { to: Pt }) {
    return (r: Route | null) => {
      if (!r) { this.finish(false); return; }
      o.to = { x: r.x, z: r.z, y: o.to.y };
      this.setPath(r);
    };
  }
  private clearIn(ax: number, az: number, bx: number, bz: number) { return this.cast.env.clearInside?.(ax, az, bx, bz, this.position.y) ?? true; }
  private *indoors(to: Pt): Job<Route | null> {
    const p = this.position, s = this.cast.env.freeInside?.(to.x, to.z) ?? { x: to.x, y: p.y, z: to.z };
    const end = Math.hypot(s.x - to.x, s.z - to.z) > 6 ? to : s;
    if (Math.hypot(end.x - p.x, end.z - p.z) > 60) return null;
    const clear = (ax: number, az: number, bx: number, bz: number) => this.clearIn(ax, az, bx, bz);
    if (clear(p.x, p.z, end.x, end.z)) return this.cast.router.straight([p.x, p.z, end.x, end.z]);
    const pts = yield* searching({ cost: (x, z) => (this.cast.room(x, z) ? 1 : 0), step: clear, clear }, p.x, p.z, end.x, end.z, { cell: 0.4, margin: 8, limit: 900 });
    return pts ? this.cast.router.straight(pts) : null;
  }
  private clear(ax: number, az: number, bx: number, bz: number) {
    return this.inside ? this.clearIn(ax, az, bx, bz) : this.cast.router.clear(ax, az, bx, bz, 0.25);
  }

  walkTo(at: ActorPoint, o: WalkOptions = {}) {
    const to = toPt(at);
    if (!this.alive || this.going) return Promise.resolve(false);
    const speed = num(o?.speed, o?.run ? JOG : WALK, 0.3, 12), within = num(o?.within, 0.4, 0.15, 100);
    const was = this.order;
    if (to && was.kind === 'walk' && !was.fixed && (this.path || this.job) && Math.hypot(was.asked.x - to.x, was.asked.z - to.z) < 0.3) {
      const { p, done } = promise(), old = was.done;
      this.lure = null;
      was.speed = speed; was.within = within; was.done = done; old(false);
      return p;
    }
    if (this.ride && to) { const { p, done } = promise(); this.alight({ kind: 'walk', asked: to, to: { ...to }, speed, within, done }); return p; }
    if (this.ride) this.leave();
    if (this.aside) { if (!to) { this.aside.put(null); return Promise.resolve(false); } const { p, done } = promise(); this.aside.put({ kind: 'walk', asked: to, to: { ...to }, speed, within, done }); return p; }
    this.cancel();
    if (!to) return Promise.resolve(false);
    const { p, done } = promise();
    this.begin({ kind: 'walk', asked: to, to: { ...to }, speed, within, done, direct: o?.direct });
    this.ask(this.plan(to, !!o?.direct, o?.direct ? 70 : undefined), this.take(this.order as Extract<Order, { kind: 'walk' }>));
    return p;
  }

  walkAlong(way: number[], o: WalkOptions = {}) {
    if (!this.alive || this.going || this.ride || this.inside || !(way?.length >= 2)) return Promise.resolve(false);
    const from = this.passage?.out ? this.passage.spot : this.position, to = { x: way[way.length - 2], z: way[way.length - 1] };
    const { p, done } = promise();
    this.begin({ kind: 'walk', asked: to, to, speed: num(o?.speed, WALK, 0.3, 12), within: num(o?.within, 0.3, 0.15, 100), done, fixed: true });
    this.setPath(this.cast.router.straight([from.x, from.z, ...way]));
    return p;
  }
  open(x: number, z: number, r: number) { return this.cast.sim.obs.free(x, z, r); }

  goIn({ at, yaw }: { at: XZ; yaw: number }) {
    if (!this.alive || this.going || this.ride || this.inside || this.hurtKind || this.behind) return Promise.resolve(false);
    const known = doorNear(this.cast.scene, this.position.x, this.position.z);
    const door: Doorway = { x: at[0], z: at[1], fx: -Math.sin(yaw), fz: -Math.cos(yaw), sound: known?.sound ?? 'door_open' };
    const { p, done } = promise(), to = { x: this.position.x, z: this.position.z };
    this.begin({ kind: 'walk', asked: to, to, speed: WALK, within: 0.3, done, fixed: true, door });
    if (!this.pass(door, false, WALK)) this.stayIn(door);
    return p;
  }
  private stayIn(door: Doorway) {
    const a = this.body, i = this.cast.sim.npcs.indexOf(a);
    a.velocity.x = a.velocity.z = a.speed = 0;
    this.finish(true);
    this.behind = door; this.hidden = this.kept = true; this.moving = false; this.gaze = null;
    if (i >= 0) this.cast.sim.npcs.splice(i, 1);
    this.cast.env.release?.(a);
  }
  private kept = false;
  private letOut() {
    if (!this.kept) return;
    this.kept = false;
    if (!this.cast.sim.npcs.includes(this.body)) this.cast.sim.npcs.push(this.body);
  }

  lead(at: ActorPoint, o: LeadOptions = {}) {
    const to = toPt(at);
    if (!this.alive || this.going) return Promise.resolve(false);
    if (!to) { if (this.ride) this.leave(); this.cancel(); return Promise.resolve(false); }
    const { p, done } = promise();
    const order: Extract<Order, { kind: 'lead' }> = {
      kind: 'lead', to: { ...to }, speed: o?.speed ? num(o.speed, JOG, 0.3, 12) : undefined, run: !!o?.run,
      within: num(o?.within, 0.4, 0.15, 100), leash: num(o?.leash, 12, 3, 500), who: o?.follower, lines: (o?.lines ?? URGES).map((l) => spoken(l, this.persona)), waiting: false, nag: 4, done, waited: 0,
    };
    if (this.ride) { this.alight(order); return p; }
    this.begin(order);
    this.ask(this.plan(to), this.take(order));
    return p;
  }

  follow(target: () => ActorPoint, o: FollowOptions = {}) {
    if (!this.alive || this.going || typeof target !== 'function') return;
    const order: Extract<Order, { kind: 'follow' }> = { kind: 'follow', who: target, gap: num(o?.gap, 2, 0.9, 100), run: !!o?.run, top: o?.speed ? num(o.speed, SPRINT, 0.5, 15) : undefined, catchUp: o?.catchUp ?? true, mark: !!o?.mark, ride: !!o?.ride, role: o?.role, rest: false, replan: 0, lost: 0 };
    if (this.ride) { this.release(this.ride); this.ride.after = order; return; }
    const cur = this.order;
    let first: Pt | null;
    try { first = toPt(target()); } catch { first = null; }
    if (cur.kind === 'follow' && first && this.track.seen && Math.hypot(first.x - this.track.x, first.z - this.track.z) < 1) {
      Object.assign(cur, { ...order, rest: cur.rest, replan: cur.replan, lost: cur.lost, skip: cur.skip });
      return;
    }
    this.begin(order); setOut(order, this.position);
    this.markK = this.markAt = 1; this.slotT = 0;
    if (first) { this.track.update(first, 0); this.flank = this.body.id % 2 ? 1 : -1; this.lookAway(); }
  }
  private lookAway() {
    const t = this.track, dx = t.x - this.position.x, dz = t.z - this.position.z, d = Math.hypot(dx, dz);
    if (d > 0.1) { t.hx = dx / d; t.hz = dz / d; }
  }

  flee(from: ActorPoint | (() => ActorPoint), o: FleeOptions = {}) {
    if (!this.alive || this.going) return Promise.resolve(false);
    const who = typeof from === 'function' ? from : () => from;
    let at: Pt | null;
    try { at = toPt(who()); } catch { at = null; }
    const cur = this.order;
    if (at && cur.kind === 'flee' && this.track.seen && Math.hypot(at.x - this.track.x, at.z - this.track.z) < 5) {
      const { p, done } = promise(), old = cur.done;
      cur.who = who; cur.done = done; cur.speed = num(o?.speed, cur.speed, 0.5, 12);
      if (o?.distance) cur.dist = num(o.distance, cur.dist, 3, 2000);
      old(false);
      return p;
    }
    if (!at) { if (this.ride) this.leave(); this.cancel(); return Promise.resolve(false); }
    const { p, done } = promise();
    const chaser = typeof from === 'function';
    const order: Order = { kind: 'flee', who, speed: num(o?.speed, 5.4, 0.5, 12), dist: num(o?.distance, chaser ? 80 : 60, 3, 2000), time: num(o?.time, chaser ? 60 : 40, 0.5, 3600), replan: 0, done };
    if (this.ride) this.alight(order); else this.begin(order);
    if (o?.line) this.cast.sim.say(this.body, spoken(o.line, this.persona), 'panic');
    return p;
  }

  stop() {
    if (!this.alive || this.going) return;
    if (this.ride) this.release(this.ride);
    if (this.aside) { this.aside.put(null); return; }
    this.handBack('replaced'); this.comeOut(WALK);
    this.cancel();
  }

  recover() { this.handBack('broken'); this.abandon(); if (this.going) this.vanish(); else this.stop(); }

  face(at: ActorPoint) { const p = toPt(at); if (p && !this.going) { if (this.lure) this.lure.yaw = yawFromDir(p.x - this.lure.at.x, p.z - this.lure.at.z); this.faceAt = { x: p.x, z: p.z }; } }

  play(anim: Anim, seconds?: number) {
    if (!anim || (this.going && this.going.delay <= 0)) return;
    const info = this.cast.env.clip?.(anim);
    if (this.cast.env.clip && !info && anim !== 'walk' && anim !== 'run' && anim !== 'sprint' && this.cast.env.clip('idle')) return;
    if (STILL.has(anim) || seated(anim)) keepPersona(this.body);
    const once = seconds !== undefined && seconds > 0 || anim !== 'down' && (info ? !info.loop : ONCE[anim] !== undefined);
    if (once && this.moving && this.cast.env.gesture?.(this.body, anim, seconds)) return;
    if (this.aside) { if (!once) this.aside.idle = anim; return; }
    if (once && seconds !== undefined && seconds > 0) { this.gesture = anim; this.gestureT = seconds; }
    else if (once) { this.gesture = anim; this.gestureT = info?.duration ?? ONCE[anim] ?? 0.8; }
    else if (this.lure) this.lure.anim = anim;
    else { this.gesture = null; this.idleAnim = anim; }
  }

  say(text: string) {
    if (!this.alive || !text) return;
    this.cast.sim.say(this.body, spoken(String(text), this.persona), this.opts.tone?.(String(text)) ?? 'greet');
    this.talk = clamp(1 + String(text).length / 16, 1.5, 5);
    if (this.moving) this.cast.env.gesture?.(this.body, 'talk', Math.min(this.talk, 2.5));
  }
  private talk = 0;

  remove() {
    if (!this.alive) return;
    this.handBack('removed');
    this.passage = this.behind = null;
    this.cancel(); this.unglow();
    this.unclaim();
    if (this.ride) { const r = this.ride; this.unseat(); this.ride = null; this.release(r); r.pending?.(false); r.out?.(false); }
    this.going?.done(false); this.going = null;
    this.cast.sim.remove(this.body);
    const i = this.cast.list.indexOf(this);
    if (i >= 0) this.cast.list.splice(i, 1);
  }

  teleport(at: ActorPoint, yaw?: number) {
    const p = toPt(at);
    if (!p || !this.alive || this.going) return;
    if (this.ride) this.leave();
    this.handBack('moved'); this.watcher?.drop();
    this.reveal(); this.unglow();
    const room = this.cast.room(p.x, p.z);
    if (room) {
      const s = this.cast.env.freeInside?.(p.x, p.z);
      this.put(s?.x ?? p.x, s?.y ?? p.y ?? this.cast.sim.focus.y, s?.z ?? p.z, room);
    } else {
      this.cast.survey(p.x, p.z);
      this.cast.around(p.x, p.z);
      const s = this.cast.router.resolve(p) ?? p;
      this.cast.router.cars = [];
      this.put(s.x, this.cast.sim.obs.lift(s.x, s.z, this.cast.world.groundY(s.x, s.z, p.y ?? LOWEST)), s.z, null);
    }
    if (yaw !== undefined && Number.isFinite(yaw)) this.body.yaw = this.body.face = yaw;
  }

  private put(x: number, y: number, z: number, room: string | null) {
    const a = this.body, f = this.cast.sim.focus;
    this.abandon();
    a.position.x = x; a.position.y = y; a.position.z = z;
    a.velocity.x = a.velocity.y = a.velocity.z = 0; a.speed = 0;
    a.dist = Math.hypot(x - f.x, z - f.z);
    if (a.dist > NEAR || room !== this.inside) this.cast.env.release?.(a);
    this.inside = room; this.hidden = false; a.npc!.indoor = !!room; a.npc!.building = room ? f.inside ?? undefined : undefined;
    this.hurtKind = null; this.setPath(null); this.lastEdge = null;
    if (this.order.kind === 'follow') this.order.replan = this.order.lost = 0;
    this.think = 0;
  }


  enter(v: Vehicle, o: BoardOptions = {}) {
    if (!this.alive || !v?.position || this.going) return Promise.resolve(false);
    if (this.ride?.v === v && !this.ride.out) {
      const r = this.ride;
      if (!r.pending) return Promise.resolve(true);
      if (o?.instant) { this.settled(r); return Promise.resolve(true); }
      const prev = r.pending, next = promise();
      r.pending = (ok) => { prev(ok); next.done(ok); };
      return next.p;
    }
    if (this.order.kind === 'board' && this.order.v === v) {
      const o0 = this.order, prev = o0.done;
      if (o?.instant) { this.unboard(o0, true); return Promise.resolve(true); }
      const next = promise();
      o0.done = (ok) => { prev(ok); next.done(ok); };
      return next.p;
    }
    if (this.ride) this.leave();
    const back = this.order.kind === 'follow' ? this.order : undefined;
    this.handBack('replaced');
    this.cancel(); this.reveal();
    if (o?.instant) this.abandon(); else this.comeOut(WALK);
    if (this.inside || !this.exists(v)) return Promise.resolve(false);
    const taken = this.cast.list.filter((c) => c.seatIn(v));
    let seat = o?.seat ?? (v.driver === 'none' && !taken.some((c) => c.seatIn(v)!.seat === 'driver') ? 'driver' : 'passenger');
    if (seat === 'driver' && (v.driver === 'player' || taken.some((c) => c.seatIn(v)!.seat === 'driver'))) seat = 'passenger';
    if (v.kind === 'bike' || v.kind === 'scooter') {
      if (seat === 'passenger') return Promise.resolve(false);
    } else if (taken.length >= 4) return Promise.resolve(false);
    let index = this.freeSeat(v, seat, o?.role);
    ownPassengerBoards(v, this, seat === 'driver', back?.kind === 'follow' && back.ride);
    this.borrowOwn = isOwnPassenger(v, this) ? v : null;
    if (o?.instant) { this.board(v, seat, index, back); return Promise.resolve(true); }
    let way = this.doorway(v, seat, index);
    const spare = !way && this.claimed === v && this.watchable(v, 5) ? otherSeat(v, this, index, (i) => !!(way = this.doorway(v, 'passenger', i))) : null;
    if (spare) index = spare.index;
    if (way && !v.cabin && o?.run && index === 1 && !taken.some((c) => c.seatIn(v)!.index === 3)) {
      const p = this.position, near = this.doorway(v, seat, 3);
      if (near && Math.hypot(near.x - p.x, near.z - p.z) < Math.hypot(way.x - p.x, way.z - p.z) - 1.5) { index = 3; way = near; }
    }
    const to = way ?? this.door(v, seat, index);
    if (!to) { this.unclaim(); return Promise.resolve(false); }
    const { p, done } = promise(), far = Math.hypot(to.x - this.position.x, to.z - this.position.z);
    const speed = o?.speed ? num(o.speed, 2, 0.8, 6.5) : o?.run ? clamp(far / 2.6, JOG + 0.6, 6.5) : far > 8 ? JOG + 0.6 : 2;
    const order: Extract<Order, { kind: 'board' }> = { kind: 'board', v, seat, index, way: !!way, to, speed, hurry: !!o?.run, time: 0, done, back };
    this.begin(order);
    this.lastV = { x: v.position.x, z: v.position.z }; this.boarding = 0; this.think = 1;
    this.ask(this.plan(to, true), (r) => { if (r) this.setPath(r); else this.finish(false); });
    return p;
  }

  exit(o: ExitOptions = {}) {
    const r = this.ride;
    if (!this.alive || !r || this.going) return Promise.resolve(false);
    const { p, done } = promise();
    if (r.out) {
      const prev = r.out;
      r.out = (ok) => { prev(ok); done(ok); };
      if (o?.instant) this.leave();
      return p;
    }
    if (o?.instant) { this.settled(r); r.out = done; this.leave(); return p; }
    const goal = o?.toward && r.seat === 'passenger' && this.claimed === r.v ? toPt(o.toward) : null;
    const over = goal && slideAcross(r.v, this, r.index, goal, (i) => !!this.doorway(r.v, 'passenger', i));
    if (over) {
      this.settled(r); r.index = over.index;
      if (r.rider?.slide && r.rider.climbOut && this.watchable(r.v, 5)) { r.rider.slide(SLIDE); r.slide = SLIDE; r.out = done; return p; }
      this.unseat();
    }
    this.alight();
    const now = this.ride;
    if (now) now.out = done; else done(true);
    return p;
  }

  private alight(next?: Order) {
    const r = this.ride!;
    if (next) { this.release(r); r.after = next; }
    if (r.out) return;
    this.settled(r);
    r.out = () => {};
    const v = r.v, sp = Math.abs(v.speed || 0);
    if (r.seat === 'driver' && !r.rider && vacant(v)) { r.tried = true; r.rider = this.cast.env.seat?.(v, this.appearance, r.seat, r.index, undefined, this) ?? null; }
    if (!r.rider?.climbOut || sp > 4.5 || !this.watchable(v, 5)) { this.leave(); return; }
    if (sp > 0.6) { r.brake = 0; return; }
    this.climbOut(r);
  }
  private climbOut(r: Ride) {
    const v = r.v, next = r.after, way = r.rider?.climbOut ? this.doorway(v, r.seat, r.index) : null;
    r.brake = undefined;
    const turn = way && r.seat === 'passenger' ? giveWay(v, this, r.index, way, (i) => this.doorway(v, 'passenger', i), !!r.rider?.slide && this.claimed === v) : null;
    if (turn === 'wait') return;
    if (turn) { r.index = turn; r.rider!.slide!(SLIDE); r.slide = SLIDE; return; }
    if (!way) {
      const over = r.rider?.slide && r.rider.climbOut && this.claimed === v ? otherSeat(v, this, r.index, (i) => !!this.doorway(v, 'passenger', i), true) : null;
      if (over) { r.index = over.index; r.rider!.slide!(SLIDE); r.slide = SLIDE; return; }
      this.leave(); return;
    }
    const c: Climb = { y: this.floor(way.x, way.z, v.position.y), hurry: r.auto || next?.kind === 'flee', seconds: 0, flee: next?.kind === 'flee' };
    r.rider!.climbOut!(c);
    if (!(c.seconds > 0)) { this.leave(); return; }
    r.swing = c.seconds; r.climbs = true;
  }
  private release(r: Ride) {
    const o = r.after;
    r.after = undefined;
    if (o && 'done' in o) o.done(false);
  }
  private watchable(v: Vehicle, top = 1) {
    const f = this.cast.sim.focus;
    return Math.abs(v.speed || 0) < top && Math.hypot(v.position.x - f.x, v.position.z - f.z) < 45;
  }
  private floor(x: number, z: number, y: number) { return this.cast.sim.obs.lift(x, z, this.cast.world.groundY(x, z, y)); }
  private settled(r: Ride) {
    const done = r.pending;
    r.pending = undefined;
    if (!r.out) r.swing = 0;
    if (done && r.seat === 'driver' && vacant(r.v)) r.v.unoccupied = false;
    done?.(true);
  }
  borrowOwn: Vehicle | null = null;
  borrowSeat(v: object) {
    const k = this.seatIn(v as Vehicle);
    if (!k) return null;
    if (k.seat === 'driver') return k.seat;
    if (this.borrowOwn === v) addOwnPassenger(v, this);
    else if (isOwnPassenger(v, this)) this.borrowOwn = v as Vehicle;
    return k.seat;
  }
  private seatIn(v: Vehicle) {
    if (this.ride) return this.ride.v === v ? this.ride : null;
    return this.order.kind === 'board' && this.order.v === v ? this.order : null;
  }
  private freeSeat(v: Vehicle, seat: Seat, role: SeatRole = v.kind === 'taxi' ? 'fare' : v.kind === 'police' ? 'custody' : 'companion') {
    if (seat === 'driver') return 0;
    if (v.cabin) {
      this.unclaim(); this.claimed = v;
      const got = v.cabin.claim(this, role, { from: this.position });
      return (got && keptSeat(v.cabin, this, got).index) ?? 99;
    }
    const used = new Set(this.cast.list.filter((c) => c !== this).map((c) => c.seatIn(v)?.index));
    let index = 1;
    while (used.has(index)) index++;
    return index;
  }

  private exists(v: Vehicle) { return this.cast.env.exists?.(v) ?? true; }

  private doorway(v: Vehicle, seat: Seat, index: number): Pt | null {
    const w = this.cast.env.doorway?.(v, seat, index);
    if (!w) return null;
    this.cast.around(v.position.x, v.position.z, v);
    const at = roomAt(v, index, w, (x, z, r) => this.cast.router.free(x, z, r) && Math.abs(this.floor(x, z, v.position.y) - v.position.y) < 0.45, !this.ride);
    this.cast.router.cars = [];
    return at ? { x: at.x, z: at.z, y: v.position.y } : null;
  }

  private door(v: Vehicle, seat: Seat, index = 1): Pt | null {
    const fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw), hw = (v.size?.x || 1.9) / 2 + 0.65, hl = (v.size?.z || 4.5) / 2;
    const two = v.kind === 'bike' || v.kind === 'scooter';
    const s = v.cabin?.seats[index];
    const first = s ? (s.side === 'right' ? 1 : -1) : seat === 'driver' ? (Math.abs(v.seat?.x ?? -0.4) > 0.1 || two ? Math.sign(v.seat?.x || -1) : -1) : (index === 3 ? 1 : -1) * Math.sign(v.seat?.x || -1);
    const along = s ? clamp(-s.door.z, -hl, hl) : v.kind === 'bus' ? hl - 1.5 : clamp(-(v.seat?.z ?? 0) - (index >= 2 ? 0.85 : 0), -hl, hl);
    this.cast.around(v.position.x, v.position.z);
    const side = v.kind === 'bus' && !s ? 1 : first;
    let out: Pt | null = null;
    for (const [r, f] of [[side * hw, along], [-side * hw, along], [side * hw, along - 1.2], [0, -hl - 0.8], [0, hl + 0.8], [side * (hw + 0.8), along]]) {
      const x = v.position.x - fz * r + fx * f, z = v.position.z + fx * r + fz * f;
      if (this.cast.router.free(x, z, 0.32)) { out = { x, z, y: v.position.y }; break; }
    }
    out ??= this.cast.router.stand(v.position.x, v.position.z, hl + 6);
    this.cast.router.cars = [];
    return out;
  }

  private board(v: Vehicle, seat: Seat, index: number, after?: Order, auto = false, done?: Done, hurry = false) {
    const a = this.body;
    const r: Ride = { v, seat, index, rider: null, tried: false, after, auto, left: 0, swing: 0 };
    this.abandon();
    this.ride = r;
    if (done) {
      const c: Climb = { y: a.position.y, hurry: hurry || auto, seconds: 0 };
      r.tried = true; r.rider = this.cast.env.seat?.(v, this.appearance, seat, index, c, this) ?? null;
      if (r.rider && c.seconds > 0) { r.swing = c.seconds; r.pending = done; } else { this.quickDoor(v, index, false); done(true); }
    }
    const i = this.cast.sim.npcs.indexOf(a);
    if (i >= 0) this.cast.sim.npcs.splice(i, 1);
    this.cast.env.release?.(a);
    if (seat === 'driver') man(v, !!r.pending);
    a.velocity.x = a.velocity.z = a.speed = 0; a.state = 'npc';
    this.carry(0);
  }
  private quickDoor(v: Vehicle, index: number, leaving: boolean) { const s = v.cabin?.seats[index]; if (s) v.cabin!.board(s, leaving, 0.8); }
  private unseat() { this.ride?.rider?.dispose(); if (this.ride) { this.ride.rider = null; this.ride.tried = false; } }
  private carry(dt: number) {
    const r = this.ride!, v = r.v, a = this.body, f = this.cast.sim.focus;
    if (!this.exists(v)) { this.leave(); return; }
    a.position.x = v.position.x; a.position.y = v.position.y; a.position.z = v.position.z; a.yaw = a.face = v.yaw;
    a.dist = Math.hypot(v.position.x - f.x, v.position.z - f.z);
    if (v.health !== undefined && v.health <= 0 && !r.out) { this.alight(); return; }
    if (r.slide !== undefined) {
      r.rider?.update(dt);
      if ((r.slide -= dt) > 0 && Math.abs(v.speed || 0) <= 5) return;
      r.slide = undefined;
      const sp = Math.abs(v.speed || 0);
      if (sp > 5) this.leave(); else if (sp > 0.6) r.brake = 0; else this.climbOut(r);
      return;
    }
    if (r.out && waitsTurn(this, dt)) { r.rider?.update(dt); if (Math.abs(v.speed || 0) > 4.5) this.leave(); else this.climbOut(r); return; }
    if (r.brake !== undefined) {
      const sp = Math.abs(v.speed || 0);
      r.rider?.update(dt);
      if (sp <= 0.6) this.climbOut(r); else if ((r.brake += dt) > 1.2 || sp > 5) this.leave();
      return;
    }
    if (r.swing > 0) {
      const pace = r.out ? exitPace(v.speed || 0) : 1;
      const gone = Math.abs(v.speed || 0) > (r.out ? 4 : 2.5) || !r.rider || (r.seat === 'driver' && v.driver !== 'none' && !vacant(v));
      dt *= pace; r.swing -= dt;
      if (r.out) {
        if (gone || r.swing <= 0) this.leave(); else r.rider!.update(dt);
        return;
      }
      if (gone || r.swing <= 0) {
        if (gone) this.unseat(); else r.rider!.update(dt);
        this.settled(r);
        return;
      }
      r.rider!.update(dt);
      return;
    }
    if (r.seat === 'passenger' && this.claimed && v.cabin) r.index = v.cabin.claim(this)?.index ?? 99;
    if (r.seat === 'driver' && v.driver === 'player') {
      if (v.kind === 'bike' || v.kind === 'scooter') { this.leave(); return; }
      this.unseat(); r.seat = 'passenger'; r.index = this.freeSeat(v, 'passenger', 'companion');
    }
    if (r.auto && this.cast.env.vehicle?.() !== v) { if ((r.left += dt) > 0.3) { this.alight(); return; } } else r.left = 0;
    const own = !(r.seat === 'driver' && v.driver !== 'none');
    if (own && a.dist < 70) {
      if (!r.tried) { r.tried = true; r.rider = this.cast.env.seat?.(v, this.appearance, r.seat, r.index, undefined, this) ?? null; }
      r.rider?.update(dt);
    } else this.unseat();
  }
  private leave() {
    const r = this.ride;
    if (!r) return;
    const v = r.v;
    stopWaiting(this);
    const stood = r.climbs && r.rider && Math.abs(v.speed || 0) <= 4 ? endOf(v, r.index, this.cast.env.doorway?.(v, r.seat, r.index)) ?? this.doorway(v, r.seat, r.index) : null;
    if (!stood && !r.climbs && r.rider && !r.pending && this.watchable(v) && this.exists(v)) this.quickDoor(v, r.index, true);
    if (stood && this.cast.env.drawn) this.afterglow = { rider: r.rider!, t: 0.6 };
    else this.unseat();
    const gone = this.afterglow?.rider?.body?.object; if (this.borrowOwn === v && gone) gone.userData.borrowLeft = v;
    this.ride = null; this.unclaim(); this.borrowOwn = null; removeOwnPassenger(v, this);
    if (r.seat === 'driver' && v.driver === 'ai' && this.exists(v)) v.unoccupied = true;
    keepPersona(this.body);
    const at = stood ?? this.door(v, r.seat, r.index) ?? { x: v.position.x, z: v.position.z };
    const a = this.body;
    if (!this.cast.sim.npcs.includes(a)) this.cast.sim.npcs.push(a);
    this.put(at.x, this.floor(at.x, at.z, v.position.y), at.z, null);
    a.yaw = a.face = stood ? v.yaw : yawFromDir(at.x - v.position.x, at.z - v.position.z);
    a.anim = this.gait = 'idle';
    r.pending?.(false);
    if (r.after) this.begin(r.after);
    r.out?.(true);
  }
  private afterglow: { rider: Rider; t: number } | null = null;
  private unglow() { this.afterglow?.rider.dispose(); this.afterglow = null; }


  private lure: { at: V3; yaw: number; anim: Anim } | null = null;
  private lurk = 0;
  private going: Going | null = null;

  arrive(at: V3, yaw: number, door?: Doorway) {
    const anim = this.idleAnim, d = Math.hypot(at.x - this.position.x, at.z - this.position.z);
    const order: Extract<Order, { kind: 'walk' }> = {
      kind: 'walk', asked: { ...at }, to: { ...at }, speed: clamp(d / 10, WALK + 0.1, 3.2), within: 0.3,
      done: (ok) => {
        const l = this.lure;
        this.lure = null;
        if (l && ok) { this.body.face = l.yaw; this.idleAnim = l.anim; }
      },
    };
    this.begin(order); this.lure = { at, yaw, anim };
    if (door && this.atDoor) { this.behind = door; this.hidden = true; }
    this.ask(this.plan(at), (r) => {
      if (r && !r.slip && r.line.len < 60) { order.to = { x: r.x, z: r.z, y: at.y }; this.setPath(r); this.comeOut(order.speed); return; }
      this.cancel();
      this.put(at.x, at.y, at.z, this.inside); this.body.yaw = this.body.face = yaw; this.idleAnim = anim;
      this.hideFor();
    });
  }
  hideFor() {
    this.hidden = true; this.lurk = 0.01;
    const i = this.cast.sim.npcs.indexOf(this.body);
    if (i >= 0) this.cast.sim.npcs.splice(i, 1);
  }
  private reveal() {
    if (this.lurk <= 0) return;
    this.lurk = 0; this.hidden = false;
    if (!this.cast.sim.npcs.includes(this.body)) this.cast.sim.npcs.push(this.body);
  }


  private passage: Passage | null = null;
  private behind: Doorway | null = null;
  private get atDoor() {
    const f = this.cast.sim.focus, p = this.position;
    return !this.inside && Math.hypot(p.x - f.x, p.z - f.z) < 75 && this.seen();
  }
  private pass(door: Doorway | null, out: boolean, speed: number) {
    if (!door || !this.atDoor) return false;
    const at = { ...this.position };
    this.passage = new Passage(this.body, out, this.cast.threshold(at, door), speed, (x, z) => this.cast.env.stoop?.(x, at.y, z) ?? this.floor(x, z, at.y));
    return true;
  }
  private comeOut(speed: number) {
    const d = this.behind;
    if (!d) return;
    this.behind = null; this.hidden = false; this.letOut();
    this.pass(d, true, speed);
  }
  private abandon() {
    if (this.behind) { this.behind = null; this.hidden = false; this.letOut(); }
    const q = this.passage;
    if (!q) return;
    this.passage = null;
    const p = this.position;
    p.x = q.spot.x; p.y = q.spot.y; p.z = q.spot.z;
  }
  private through(q: Passage, dt: number) {
    const a = this.body, p = a.position, env = this.cast.env;
    if (q.out && env.drawn && !env.drawn(a) && (q.wait += dt) < 0.5) return true;
    const cue = q.step(a, dt);
    this.turn(dt, 8);
    if (cue === 'reach') q.whole = !env.gesture?.(a, 'interact', 0.8) && (!env.clip || !!env.clip('interact'));
    else if (cue === 'open' && a.dist < 30) env.sound?.(q.door.sound, { x: p.x, y: p.y + 1, z: p.z });
    if (!q.done) return true;
    this.passage = null;
    if (q.door.sound === 'door_open' && a.dist < 30) this.cast.shutLater({ x: p.x, y: p.y + 1, z: p.z });
    if (q.out) { this.gait = a.anim; this.checkT = 0; }
    else if (this.going) this.vanish();
    else if (this.order.kind === 'walk' && this.order.door) {
      p.x = q.spot.x; p.y = q.spot.y; p.z = q.spot.z;
      this.stayIn(this.order.door);
    } else this.shutIn();
    return false;
  }
  private shutIn() {
    const s = this.path?.slip;
    if (!s || s.hop === undefined) return;
    this.veiled = this.hidden = true; this.veil = clamp((s.s - s.hop) / 12, 0.5, 1.8);
    this.cast.env.release?.(this.body);
    const a = this.body, m = this.path!.line.sample(s.hop, LOOK);
    a.position.x = m.x; a.position.z = m.z; this.s = s.hop;
    a.velocity.x = a.velocity.z = a.speed = 0;
  }

  dismiss(o: DismissOptions = {}) {
    if (!this.alive) return Promise.resolve(false);
    if (this.going) return this.going.result;
    this.handBack('replaced');
    this.comeOut(WALK);
    if (this.hidden || !this.seen()) { this.remove(); return Promise.resolve(true); }
    const { p, done } = promise();
    const g: Going = { paced: !!(o?.speed || o?.run), done, result: p, speed: num(o?.speed, o?.run ? JOG : WALK + 0.1, 0.5, 12), to: toPt(o?.to), ends: '', delay: num(o?.delay, 0, 0, 60), t: 0, unseen: 0, check: 0.25, stuck: 0 };
    this.lure = null; this.cancel();
    this.going = g; this.rescues = 0;
    this.body.npc!.opts.greet = false;
    if (this.ride) { this.release(this.ride); this.ride.after = { kind: 'go' }; this.alight(); return p; }
    this.order = { kind: 'go' };
    if (!g.delay) this.setOff();
    return p;
  }
  private setOff() { this.idleAnim = 'idle'; this.gesture = null; this.faceAt = null; }
  private seen() { const p = this.position; return this.cast.sees(p.x, p.y, p.z); }
  private vanish() { const g = this.going!; this.going = null; this.remove(); g.done(true); }

  private depart(dt: number) {
    const g = this.going!, a = this.body;
    g.t += dt;
    if ((g.check -= dt) <= 0) { g.check = 0.25; g.unseen = this.seen() ? 0 : g.unseen + 0.25; }
    if (g.unseen > 0 && (a.dist > NEAR || g.unseen >= (a.dist > 10 ? 0.5 : 1.5))) { this.vanish(); return; }
    if (g.delay > 0) {
      if ((g.delay -= dt) > 0) { this.stand(dt); return; }
      this.setOff();
    }
    if (g.stuck > 10 || g.t > 180 || (this.rescues > 2 && a.dist > 20)) { this.vanish(); return; }
    if (!this.path) {
      if (!this.job) { if (g.stuck > 0) g.stuck += dt; else this.onward(g); }
      if (!this.path) { this.stand(dt); return; }
    }
    if (this.yieldToCars(dt)) return;
    const left = this.path!.line.len - this.s;
    if (left < 0.35 && !this.inSlip()) {
      if (g.ends) {
        const p = a.position;
        if (this.atDoor && this.pass(g.door ?? doorNear(this.cast.scene, p.x, p.z), false, g.speed)) return;
        if (g.ends === 'door' && a.dist < 30) this.cast.env.sound?.('door_open', { x: a.position.x, y: a.position.y + 1, z: a.position.z });
        this.vanish();
      } else this.setPath(null);
      return;
    }
    this.go(g.ends ? Math.min(g.speed, 0.9 + left * 1.8) : g.speed, dt);
  }
  private onward(g: Going) {
    const p = this.position, router = this.cast.router;
    g.ends = ''; g.door = null;
    const fail = () => { g.stuck = 0.01; this.setPath(null); };
    if (g.to) {
      const to = g.to;
      g.to = null;
      this.ask(this.plan(to), (r) => { if (r) { g.ends = 'there'; this.setPath(r); } });
      return;
    }
    if (this.inside) {
      const way = this.cast.hideInside(p, true);
      if (way) this.ask(this.plan(way), (r) => { if (r) this.setPath(r); else fail(); }); else fail();
      return;
    }
    this.cast.around(p.x, p.z);
    const from = { x: p.x, y: p.y, z: p.z }, scene = this.cast.scene, spin = this.cast.rng() * 6.28, away = { x: this.cast.sim.focus.x, z: this.cast.sim.focus.z };
    let pick: Cover | undefined;
    const search = router.search((function* (): Job<Route | null> {
      for (const c of yield* exits(scene, from, spin)) {
        const r = yield* router.routing(from, { x: c.x, z: c.z, y: c.y });
        if (r && !r.slip && r.line.len > 3 && r.line.len < Math.hypot(c.x - from.x, c.z - from.z) * 2 + 20) { pick = c; return r; }
      }
      return yield* router.escaping(from, away, 60, spin / 6.28);
    })());
    router.cars = [];
    this.ask(search, (r) => {
      if (!r) { fail(); return; }
      if (pick?.door) { g.ends = 'door'; g.door = pick.door; }
      if (!g.paced && r.line.len > 45) g.speed = Math.max(g.speed, 2.4);
      this.setPath(r);
    });
  }


  private loan: { who: Borrower; state: ActorState } | null = null;

  borrow(who: Borrower): Loan | null {
    const a = this.body, p = a.position;
    if (!this.alive || this.loan || this.going || this.ride || this.hidden || this.passage || this.hurtKind || (this.opts.invulnerable && !who.suspend)) return null;
    if (this.inSlip() || (!this.moving && (STILL.has(this.idleAnim) || seated(this.idleAnim)))) return null;
    const keep = this.order.kind === 'follow' && !who.suspend ? this.order : null;
    if (who.suspend) {
      if (this.order.kind === 'board') return null;
      this.aside = new Suspended(this.order, this.idleAnim, this.faceAt, this.lure);
      this.order = { kind: 'idle' };
    }
    this.lure = null; this.cancel();
    this.lent = keep;
    this.faceAt = null; this.gesture = null; this.idleAnim = 'idle'; this.moving = false; this.gaze = null;
    a.velocity.x = a.velocity.z = a.speed = 0; a.anim = this.gait = 'idle'; a.npc!.opts.greet = false;
    const loan = (this.loan = { who, state: 'idle' as ActorState });
    const room = this.inside ? null : this.cast.room(p.x, p.z);
    const edge = this.inside || room ? null : this.edgeHere(), leg: Leg | null = edge ? { from: 0, to: 0, edge, s0: 0, dir: 1 } : null;
    keepPersona(a);
    const self = this;
    return sparing({
      body: a, crime: this.opts.crime !== false,
      get gender() { return self.gender; }, get role() { return self.role; }, get pronouns() { return self.pronouns; }, get voice() { return self.voice; },
      move: (vx, vz, dt) => {
        if (this.loan !== loan) return;
        a.velocity.x = vx; a.velocity.z = vz;
        this.crowd = this.cast.sim.near(p.x, p.z, 1.5).filter((b) => b !== a);
        if (room) this.inside = room;
        try { this.step(dt, leg); } finally { if (room) this.inside = null; }
      },
      report: (cause, byPlayer, speed, crime = true) => {
        if (this.loan !== loan) return;
        a.lastHit = this.cast.sim.time; this.hits++;
        if (crime && this.opts.crime !== false) this.cast.world.onHit(a, byPlayer, cause, speed);
        try { this.opts.onHit?.({ cause, byPlayer, speed, hits: this.hits }); } catch (e) { console.warn('[actors] onHit', e); }
      },
      show: (s) => { loan.state = s; },
      giveBack: () => { if (this.loan === loan) this.handBack('back'); },
    });
  }
  private lent: Order | null = null;
  private aside: Suspended<Order, Pt> | null = null;
  private handBack(why: Parameters<Borrower['ended']>[0]) {
    const loan = this.loan;
    if (!loan) return;
    const a = this.body, keep = this.lent;
    this.loan = null; this.lent = null;
    keepPersona(a);
    this.crowd = [];
    a.velocity.x = a.velocity.y = a.velocity.z = a.speed = 0; a.state = 'npc'; a.anim = this.gait = 'idle'; a.face = a.yaw; this.spin = 0;
    if (keep && why !== 'replaced' && why !== 'removed') this.begin(keep);
    const S = this.aside;
    if (S) {
      this.aside = null;
      if (why === 'replaced' || why === 'removed') S.drop();
      else {
        if (S.order) { this.begin(S.order); this.lure = S.lure as typeof this.lure; }
        else { this.idleAnim = S.idle; this.faceAt = this.faceAt ?? S.face; }
      }
    }
    try { loan.who.ended(why); } catch (e) { console.warn('[actors]', e); }
    keepPersona(a);
  }


  hit(vx: number, vz: number, byPlayer: boolean, cause: HitCause, speed: number, v?: Vehicle) {
    if (refuseBy(cause, v, 'actor')) return;
    const a = this.body, p = a.position;
    if (this.ride || !this.alive || peacefulSpares(cause)) return;
    this.abandon();
    if (this.loan) {
      if (this.loan.who.hit?.({ cause, byPlayer, speed, hits: this.hits + 1 }, vx, vz) || !this.alive) return;
      this.handBack('hit');
    }
    this.health += 1;
    const fall = cause === 'vehicle' || this.health >= 3;
    const facing = a.yaw;
    a.lastHit = this.cast.sim.time;
    a.face = a.yaw = yawFromDir(-vx, -vz);
    a.anim = 'hit';
    if (fall) {
      const sp = Math.hypot(vx, vz), k = (cause === 'vehicle' ? Math.min(sp, 14) : 2.4) / (sp || 1);
      a.velocity.x = vx * k; a.velocity.z = vz * k; a.velocity.y = cause === 'vehicle' ? clamp(speed * 0.28, 1.2, 4.5) : 0.8;
      this.hurtKind = 'air'; this.hurt = cause === 'vehicle' ? 3.2 : 2.2; this.floorY = p.y; this.health = 0;
      if (cause !== 'vehicle') this.hurt = fellActor(a, facing, vx, vz, this.inside ? (ax, az, bx, bz) => this.clearIn(ax, az, bx, bz) : this.lastEdge?.through ? null : outdoors(this.cast.sim, p.x, p.y, p.z), this.hurt);
      if (cause === 'vehicle') { this.hurt = startTumble(a, facing, vx, vz, cause, speed, v); if (this.hurt < 0) { this.hurt = -this.hurt; this.hurtKind = 'stagger'; } }
      a.state = 'hit';
    } else {
      a.velocity.x = vx * 0.6; a.velocity.z = vz * 0.6;
      this.hurtKind = 'stagger'; this.hurt = reelActor(a, facing, vx, vz, false, null) || 0.65; a.state = 'hit';
      this.cast.env.jolt?.(a, { x: p.x - vx, y: p.y + 1.3, z: p.z - vz });
    }
    this.hits++;
    if (this.opts.crime !== false) {
      this.cast.world.onHit(a, byPlayer, cause, speed, v);
      if (a.dist < 50) this.cast.sim.alarm(p.x, p.z, cause === 'vehicle' ? 24 : 12);
    }
    this.cast.sim.say(a, quip(this.cast.rng, 'hit'), 'pain');
    try { this.opts.onHit?.({ cause, byPlayer, speed, hits: this.hits }); } catch (e) { console.warn('[actors] onHit', e); }
  }
  private hits = 0;

  private reel(dt: number) {
    const a = this.body, p = a.position, v = a.velocity;
    this.hurt -= dt;
    if (this.hurtKind !== 'dodge') carryTumble(a, dt, this.hurtKind === 'stagger' ? 7 : 0);
    if (this.hurtKind === 'dodge') {
      const sp = this.hurt > 0.2 ? 5.5 : 1.5;
      v.x = this.dodX * sp; v.z = this.dodZ * sp;
      this.step(dt, null); a.face = yawFromDir(this.dodX, this.dodZ); a.anim = 'sprint';
      this.turn(dt, 12);
    } else if (this.hurtKind === 'stagger') {
      const k = Math.max(0, 1 - dt * 7); v.x *= k; v.z *= k;
      this.step(dt, null); a.anim = tumbleAnim(a, 'hit'); a.speed = 0;
      if (this.hurt <= 0) { a.state = 'npc'; }
    } else {
      const ox = p.x, oz = p.z;
      p.x += v.x * dt; p.z += v.z * dt;
      if (this.inside) { if (!this.clearIn(ox, oz, p.x, p.z)) { p.x = ox; p.z = oz; v.x = v.z = 0; } }
      else {
        const o = this.cast.sim.obs;
        if (!this.lastEdge?.through) {
          if (o.push(p, R) || o.crossesWall(ox, oz, p.x, p.z)) { v.x *= -0.2; v.z *= -0.2; }
          if (o.buildingAt(p.x, p.z) || o.inWater(p.x, p.z)) { p.x = ox; p.z = oz; v.x = v.z = 0; }
        }
        if (o.rails.hold(p, ox, oz, this.floorY)) { v.x *= 0.5; v.z *= 0.5; }
        const g = o.lift(p.x, p.z, this.cast.world.groundY(p.x, p.z, this.floorY));
        if (g < this.floorY - 1.4) { p.x = ox; p.z = oz; v.x = v.z = 0; } else this.floorY = g;
      }
      if (this.hurtKind === 'air') {
        v.y -= 9.81 * dt; p.y += v.y * dt; a.anim = tumbleAnim(a, 'hit');
        if (p.y <= this.floorY) { p.y = this.floorY; this.cast.world.onLand?.(a, -v.y); v.y = 0; this.hurtKind = 'down'; a.state = 'down'; }
      } else {
        p.y = this.floorY; const k = Math.max(0, 1 - dt * 6); v.x *= k; v.z *= k; a.anim = tumbleAnim(a, lying(a));
        if (this.hurt <= 0 && this.cast.inCar(p.x, p.z, 0) && this.hurt > -4) return;
        if (this.hurt <= 0) { this.hurt = riseFor(a); if (this.hurt > 0) return; }
        if (this.hurt <= 0 && a.dist < 20) this.cast.sim.say(a, quip(this.cast.rng, 'recover'), 'pain');
      }
      a.speed = 0;
    }
    if (this.hurt <= 0 && this.hurtKind !== 'air') {
      this.hurtKind = null; v.x = v.y = v.z = 0; a.state = 'npc'; a.anim = this.gait = 'idle';
      if (this.path) {
        const m = this.path.line.sample(this.s, HERE);
        if (!this.inSlip() && (Math.hypot(m.x - p.x, m.z - p.z) > 1.5 || !this.clear(p.x, p.z, m.x, m.z))) this.setPath(null);
      }
      if (this.order.kind === 'follow') this.order.replan = 0;
    }
  }

  private sense(dt: number) {
    const a = this.body, p = a.position;
    for (const c of this.cast.cars) {
      const sp = Math.abs(c.speed);
      if (sp < 2.2) continue;
      const ox = p.x - c.x, oz = p.z - c.z, reach = c.hl + sp * 1.5 + 2;
      if (Math.abs(ox) > reach || Math.abs(oz) > reach || Math.abs(p.y - c.y) > 2.5) continue;
      const sg = Math.sign(c.speed), mx = c.fx * sg, mz = c.fz * sg, lf = ox * mx + oz * mz, lr = oz * mx - ox * mz;
      const player = c.v.driver === 'player', safe = !mayHarm() || !!this.opts.invulnerable || !!this.going || !player;
      if (Math.abs(lr) < c.hw + R && lf < c.hl + R + sp * dt && lf > -c.hl - R) {
        if (!safe) {
          if (this.cast.sim.time - a.lastHit < 0.4) return;
          a.hits++;
          const s = Math.sign(lr) || 1;
          this.hit(mx * sp * 0.75 - mz * s * sp * 0.3, mz * sp * 0.75 + mx * s * sp * 0.3, true, 'vehicle', sp, c.v);
          return;
        }
        this.pushCar(c);
        continue;
      }
      if (calmly() || lf < 0 || sp < 4 || Math.abs(lr) > c.hw + 1 || (c.v.kind === 'bike' || c.v.kind === 'scooter') && !player) continue;
      if (!safe && (sp > 9 || Math.abs(lr) < c.hw * 0.5)) continue;
      if ((lf - c.hl) / sp > (safe ? 1.1 : 0.7) || this.hurtKind === 'dodge' || STILL.has(this.idleAnim) && !this.moving) continue;
      if (!player && !this.cast.sim.net.roadAt(p.x, p.z, 0, false)) continue;
      let s = Math.sign(lr) || 1;
      if (!this.clear(p.x, p.z, p.x - mz * s * 1.5, p.z + mx * s * 1.5)) s = -s;
      this.hurtKind = 'dodge'; this.hurt = 0.7; this.dodX = -mz * s; this.dodZ = mx * s;
      return;
    }
  }
  watched = false;
  roadside() {
    const me = this;
    return {
      get order() { return me.lent ?? me.order; },
      get open() { return me.alive && !me.ride && !me.inside && !me.hidden && !me.passage && !me.inSlip() && me.body.dist < NEAR; },
      get lent() { return !!me.loan; },
      get hurt() { return me.hurtKind; },
      get crime() { return me.opts.crime !== false; },
      get pose() { return me.moving ? 'walk' as Anim : me.idleAnim; },
      leap(x: number, z: number, t: number) {
        const p = me.position, k = me.clear(p.x, p.z, p.x + x * 1.5, p.z + z * 1.5) ? 1 : -1;
        me.hurtKind = 'dodge'; me.hurt = t; me.dodX = x * k; me.dodZ = z * k;
      },
    };
  }
  private pushCar(c: Car) {
    const p = this.position, ox = p.x - c.x, oz = p.z - c.z;
    if (Math.abs(ox) > c.hl + 2 || Math.abs(oz) > c.hl + 2 || Math.abs(p.y - c.y) > 2.5) return;
    const lf = ox * c.fx + oz * c.fz, lr = oz * c.fx - ox * c.fz, pf = c.hl + R - Math.abs(lf), pr = c.hw + R - Math.abs(lr);
    if (pf <= 0 || pr <= 0) return;
    if (pr < pf) { const s = Math.sign(lr) || 1; p.x -= c.fz * pr * s; p.z += c.fx * pr * s; }
    else { const s = Math.sign(lf) || 1; p.x += c.fx * pf * s; p.z += c.fz * pf * s; }
  }


  tick(dt: number) {
    const a = this.body, f = this.cast.sim.focus, p = a.position;
    a.dist = Math.hypot(p.x - f.x, p.z - f.z);
    if (a.look.gender !== this.persona.gender || (a.look.role || undefined) !== this.persona.role || (a.npc?.opts.role || undefined) !== this.persona.role) keepPersona(a);
    if (this.ride) { this.carry(dt); return; }
    if (this.kept) return;
    if (this.afterglow) {
      if ((this.afterglow.t -= dt) > 0 && !this.cast.env.drawn?.(a)) return;
      this.unglow();
    }
    if (this.lurk > 0) {
      if ((this.lurk -= dt) <= 0) { this.lurk = 0.25; if (!this.seen()) this.reveal(); }
      if (this.lurk > 0) return;
    }
    if (this.inside) {
      const now = this.cast.env.inside?.();
      const off = now?.key !== this.inside;
      this.hidden = off && !(a.npc!.opts.anyFloor && now);
      if (this.hidden) { this.away(dt); return; }
      if (off && this.order.kind !== 'idle') this.cancel();
      this.awayT = 0;
    }
    if (this.loan) { this.loan.who.tick(dt); return; }
    if (a.dist > 140) {
      this.acc += dt;
      if (this.acc < 0.3) return;
      dt = this.acc;
    }
    this.acc = 0;
    if (this.gesture && (this.gestureT -= dt) <= 0) this.gesture = null;
    if (this.talk > 0) this.talk -= dt;
    if (this.health > 0 && this.cast.sim.time - a.lastHit > 8) this.health = 0;

    if (this.hurtKind) { this.gaze = null; this.reel(dt); return; }
    if (this.passage) {
      this.gaze = null; this.moving = true; a.state = 'walk';
      if (this.through(this.passage, dt) || !this.alive || this.veiled) return;
    }
    if (!this.inside && a.dist < NEAR && !this.watched) { this.sense(dt); if (this.hurtKind) return; }
    if (calmly() && !this.inside && a.dist < NEAR && calmActor(this, dt)) return;

    this.moving = false;
    const o = this.order;
    switch (o.kind) {
      case 'idle': this.stand(dt); break;
      case 'walk': this.walk(o, dt); break;
      case 'lead': this.guide(o, dt); break;
      case 'follow': this.tail(o, dt); break;
      case 'flee': this.run(o, dt); break;
      case 'board': this.climb(o, dt); break;
      case 'go': this.depart(dt); break;
      default: { const never: never = o; void never; }
    }
    if (this.ride || this.hurtKind || !this.alive) { this.gaze = null; return; }
    this.guard(dt);
    this.look();
    if (a.state !== 'hit' && a.state !== 'down') {
      const leg = this.moving && this.path ? legAt(this.path, this.s) : null;
      a.state = !this.moving ? 'npc' : leg?.edge?.kind === 'crossing' || (a.dist < 60 && !this.inside && !leg?.edge && this.cast.sim.net.roadAt(p.x, p.z)) ? 'cross' : 'walk';
    }
    const n = a.npc!;
    n.opts.greet = !this.moving && this.order.kind === 'idle' && (this.opts.greet ?? !!this.opts.lines?.length);
    if (a.dist > NEAR) a.yaw = a.face; else this.turn(dt, this.moving ? (this.boarding > 0 ? 12 : 7 + a.speed * 0.6) : this.boarding > 0 ? 12 : 5);
  }

  readonly dog = new Watchdog();
  private guard(dt: number) {
    const o = this.order, p = this.position, k = o.kind;
    const far = Math.hypot(this.track.x - p.x, this.track.z - p.z);
    const wants = !this.waiting && !this.passage && !this.inSlip() && this.boarding === 0 && (k === 'walk' || k === 'board' || (k === 'lead' && this.track.seen)
      || (k === 'go' && this.going!.delay <= 0 && this.going!.stuck <= 0) || (o.kind === 'follow' && !o.rest && far > o.gap + 8));
    const fix = this.dog.watch(dt, this.body, wants);
    if (!fix) return;
    if (fix === 'ease' && this.path) { this.ghost = 2; this.stalls = 0; }
    else if (fix !== 'giveUp') { this.setPath(null); if (o.kind === 'follow') { o.replan = 0; this.blind = 3; } }
    else if (o.kind === 'follow') { this.setPath(null); this.rejoin(o, far, true); }
    else if (o.kind === 'board') this.unboard(o, Math.hypot(o.v.position.x - p.x, o.v.position.z - p.z) < 6 + (o.v.size?.z ?? 4) / 2);
    else if (k === 'go') { this.going!.stuck = 0.01; this.setPath(null); }
    else this.finish(false);
  }

  private look() {
    const a = this.body, f = this.cast.sim.focus, p = a.position;
    let at: { x: number; y?: number; z: number } | null = null;
    const k = this.order.kind;
    if (a.dist < 25 && a.anim !== 'down') {
      if (this.watcher?.on && (this.waiting || k !== 'follow')) this.watcher.drop();
      if (this.watcher?.on) at = this.watcher.at;
      else if (k === 'follow' || (k === 'lead' && (this.waiting || this.talk > 0))) at = this.track.seen && (this.talk > 0 || !this.moving || (this.cast.time + a.id) % 7 < 1.8) ? (this.order.kind === 'follow' && this.order.mark ? f : this.track) : null;
      else if (this.faceAt) at = this.faceAt;
      else if (k === 'idle' && f.onFoot && a.dist < 5 && !STILL.has(a.anim) && (this.opts.greet || this.talk > 0 || this.opts.name)) at = f;
    }
    if (!at || Math.hypot(at.x - p.x, at.z - p.z) > 20) { this.gaze = null; return; }
    this.eyes.x = at.x; this.eyes.y = (at.y ?? p.y) + 1.6; this.eyes.z = at.z; this.gaze = this.eyes;
  }

  private fidget(name: string, or: Anim, t: number) {
    const info = name === or ? null : this.cast.env.clip?.(name as Anim), anim = info ? name as Anim : or;
    if (anim === 'idle') return;
    this.gesture = anim; this.gestureT = info && !info.loop ? info.duration : t;
  }

  private away(dt: number) {
    const a = this.body;
    this.awayT += dt;
    if (a.view) this.cast.env.release?.(a);
    const o = this.order;
    if (this.going) { this.vanish(); return; }
    if (o.kind === 'follow' && this.awayT > 0.4 && (this.retry -= dt) <= 0 && !this.rejoin(o, 0)) this.retry = 0.6;
  }
  private awayT = 0;

  private spin = 0;
  private turn(dt: number, rate: number) {
    const a = this.body, d = angleDiff(a.yaw, a.face);
    const goal = clamp(d * (rate + 2), -rate, rate);
    this.spin += clamp(goal - this.spin, -dt * 70, dt * 70);
    let m = this.spin * dt;
    if (Math.sign(m) === Math.sign(d) && Math.abs(m) >= Math.abs(d)) { m = d; this.spin = 0; }
    a.yaw += m;
    if (a.yaw > Math.PI) a.yaw -= Math.PI * 2; else if (a.yaw < -Math.PI) a.yaw += Math.PI * 2;
  }

  private stand(dt: number, look?: { x: number; z: number }, anim?: Anim) {
    const a = this.body, p = a.position, f = this.cast.sim.focus;
    this.halt(dt);
    a.anim = this.gesture ?? anim ?? this.idleAnim;
    this.gait = 'idle';
    if (this.talk > 0 && a.anim === 'idle') a.anim = 'talk';
    if (STILL.has(a.anim)) return;
    const at = this.faceAt ?? look;
    if (at && Math.hypot(at.x - p.x, at.z - p.z) > 0.2) {
      const to = yawFromDir(at.x - p.x, at.z - p.z);
      if (this.faceAt || this.order.kind !== 'follow' || Math.abs(angleDiff(a.face, to)) > 0.5 || a.speed > 0.1) a.face = to;
    }
    else if (!at && this.order.kind === 'idle' && (this.opts.greet ?? !!this.opts.lines?.length) && f.onFoot && a.dist < 4.5) {
      a.face = yawFromDir(f.x - p.x, f.z - p.z);
      const n = a.npc!;
      if (this.opts.lines?.length && this.cast.sim.time - n.greeted > 45) { n.greeted = this.cast.sim.time; this.say(this.opts.lines[Math.floor(this.cast.rng() * this.opts.lines.length)]); }
    }
  }

  private halt(dt: number) {
    const a = this.body;
    if (Math.abs(a.velocity.x) + Math.abs(a.velocity.z) < 0.05) { a.velocity.x = a.velocity.z = a.speed = 0; return; }
    const v = Math.hypot(a.velocity.x, a.velocity.z), k = Math.max(0, 1 - (dt * clamp(v * 12, 3, 16)) / v);
    a.velocity.x *= k; a.velocity.z *= k;
    if (a.dist > NEAR) { a.velocity.x = a.velocity.z = a.speed = 0; return; }
    this.step(dt, this.lastEdge ? { from: 0, to: 0, edge: this.lastEdge, s0: 0, dir: 1 } : null);
  }

  private travel(to: Pt, speed: number, within: number, dt: number, bold = false): boolean | null {
    if (!this.path) {
      if (!this.job && !this.noWay) {
        const o = this.order;
        this.ask(this.plan(to, bold), (r) => {
          if (!r) { this.noWay = true; return; }
          if (o.kind === 'walk' || o.kind === 'lead') o.to = { x: r.x, z: r.z, y: o.to.y };
          this.setPath(r);
        });
      }
      if (this.noWay) { this.noWay = false; return null; }
      if (!this.path) { this.stand(dt); return false; }
    }
    const r = this.path!, p = this.position, left = r.line.len - this.s, d = Math.hypot(to.x - p.x, to.z - p.z);
    if ((!r.slip || this.s >= r.slip.s) && (left < 0.2 || (left < (this.order.kind === 'walk' && this.order.fixed ? within + 0.3 : Math.max(within, 1.5) + 1) && d <= within + 0.05))) return true;
    this.go(Math.min(speed, (this.order.kind === 'board' && this.order.hurry ? 1.8 : 0.7) + left * 1.8), dt);
    return false;
  }

  private walk(o: { to: Pt; speed: number; within: number; direct?: boolean; fixed?: boolean }, dt: number) {
    if (o.fixed && !this.path) { this.finish(false); return; }
    if (this.yieldToCars(dt)) return;
    const r = this.travel(o.to, o.speed, o.within, dt, o.direct);
    if (r === true) this.finish(true); else if (r === null) this.finish(false);
  }

  private yieldToCars(dt: number) {
    const r = this.path, p = this.position;
    if (!r || this.inside || this.body.dist > 70 || !this.cast.cars.length) return false;
    const x = legAt(r, this.s + 1.5).edge?.cross;
    if (x && x !== this.kerbAt) { this.kerbAt = x; this.held = 0; }
    if (!x || this.held > 2.5 || legAt(r, this.s).edge?.cross || this.cast.sim.net.roadAt(p.x, p.z)) return false;
    for (const c of this.cast.cars) {
      const sp = Math.abs(c.speed);
      if (sp < 2 || c.hw < 0.6 || Math.abs(c.y - p.y) > 3) continue;
      const sg = Math.sign(c.speed), mx = c.fx * sg, mz = c.fz * sg, ox = x.x - c.x, oz = x.z - c.z, ahead = ox * mx + oz * mz;
      if (ahead > -c.hl && (ahead - c.hl) / sp < 2.5 && Math.abs(oz * mx - ox * mz) < 8) { this.held += dt; this.stand(dt, x); return true; }
    }
    return false;
  }
  private held = 0; private kerbAt: Crossing | undefined;

  private watch(who: (() => ActorPoint) | undefined, dt: number): boolean | null {
    const f = this.cast.sim.focus;
    let p: Pt | null;
    try { p = who ? toPt(who()) : { x: f.x, y: f.y, z: f.z }; } catch { p = null; }
    if (!p) return null;
    if (this.order.kind === 'follow' && this.order.mark) { p.y ??= f.y; this.track.update(p, dt); return false; }
    const me = Math.hypot(p.x - f.x, p.z - f.z) < 1.5;
    if (me && p.y === undefined) p.y = f.y;
    this.track.update(p, dt, me ? f : undefined);
    if (this.track.jumped) this.lookAway();
    return me;
  }

  private riding() { const f = this.cast.sim.focus; return !f.onFoot || !!this.cast.env.vehicle?.(); }

  private guide(o: Extract<Order, { kind: 'lead' }>, dt: number) {
    const me = this.watch(o.who, dt);
    if (me === null) { this.stand(dt); return; }
    const t = this.track, p = this.position, d = Math.hypot(t.x - p.x, t.z - p.z);
    let behind = d;
    if (this.path && d > o.leash * 0.5) {
      const at = this.path.line.project(t.x, t.z, this.s, Math.min(this.path.line.len, this.s + 80)), m = this.path.line.sample(at, LOOK);
      if (at > this.s + 2 && Math.hypot(m.x - t.x, m.z - t.z) < 10) behind = 0;
    }
    const away = me && (this.riding() || !!this.cast.sim.focus.inside !== !!this.inside);
    if (o.waiting ? behind > o.leash * 0.55 || away : behind > o.leash || away) {
      if (!o.waiting) { o.waiting = true; o.nag = 2.5; this.led = 0; }
      this.waiting = true;
      if ((o.nag -= dt) <= 0 && !away) {
        o.nag = 9; if (++o.waited % 2 === 0) this.fidget('check_watch', 'wave', 1.6); else this.fidget('wave', 'wave', 1.6);
        if (o.lines.length && d < 20) this.say(o.lines[Math.floor(this.cast.rng() * o.lines.length)]);
      }
      this.stand(dt, t);
      return;
    }
    if (o.waiting) this.gesture = null;
    o.waiting = this.waiting = false;
    const gait = t.speed > 2.4 ? JOG : WALK + 0.2;
    this.pace = o.speed ?? (o.run ? JOG + 0.4 : clamp(this.pace + (gait - this.pace) * (1 - Math.exp(-dt * (gait > this.pace ? 3 : 1.2))), WALK, JOG + 0.4));
    const lead = Math.min(4, o.leash * 0.35), over = behind - lead;
    const goal = this.pace * (over < 0 ? 1.1 : clamp(1.1 - (over / Math.max(1, o.leash - lead)) * 0.55, 0.55, 1.1));
    this.led = this.led ? this.led + clamp(goal - this.led, -3 * dt, 4 * dt) : goal;
    const speed = this.led;
    if (this.yieldToCars(dt)) return;
    const r = this.travel(o.to, speed, o.within, dt);
    if (r !== false) { this.faceAt = { x: t.x, z: t.z }; this.finish(r === true); }
  }
  private pace = WALK; private led = 0;

  private tail(o: Extract<Order, { kind: 'follow' }>, dt: number) {
    const me = this.watch(o.who, dt), a = this.body, p = a.position, f = this.cast.sim.focus;
    if (me === null) { this.stand(dt); return; }
    const t = this.track, wide = (this.riding() && me) || (o.mark && drivingOff(this.cast.env.vehicle?.()));
    if (me && !wide && !this.sameSpace()) {
      o.lost += dt; this.waiting = true; this.stand(dt, t);
      if (o.lost > 0.4 && o.catchUp && (this.retry -= dt) <= 0 && !this.rejoin(o, 0)) this.retry = 0.6;
      return;
    }
    const d = Math.hypot(t.x - p.x, t.z - p.z);
    const car = me ? this.cast.env.vehicle?.() ?? null : null;
    if (car !== o.skip) o.skip = undefined;
    if (car && o.ride && !o.skip && !this.inside && d < 60) {
      o.skip = car;
      void this.enter(car, { seat: 'passenger', run: true, instant: d > 30 || Math.abs(car.speed || 0) > 3, role: o.role ?? 'companion' });
      if (this.ride) this.ride.auto = true;
      else if ((this.order as Order).kind === 'board') (this.order as Extract<Order, { kind: 'board' }>).auto = true;
      else this.begin(o);
      return;
    }
    const cycle = !!car && (car.kind === 'bike' || car.kind === 'scooter') && this.sameSpace(), pace = Math.abs(car?.speed || 0);
    this.meeting = cycle && (this.meeting ? pace < 6.5 && d < 32 : pace < 5 && d < 20);
    if ((wide && !this.meeting) || (!me && t.speed > 13 && !(o.mark && this.cast.env.brawl?.on))) {
      o.lost = 0; o.replan = 0; this.waiting = true; this.escorting = false;
      if (!this.stepAside(dt)) { this.setPath(null); this.stand(dt, t); }
      return;
    }
    this.kerb = null;
    this.waiting = false;
    o.lost = d > 45 ? o.lost + dt : 0;
    if (t.jumped && d > 30) this.hop = true;
    if ((this.retry -= dt) <= 0 && o.catchUp && (d > 90 || this.hop || o.lost > 6 || (this.fails > 3 && d > 12))) {
      if (this.rejoin(o, d)) { this.hop = false; return; }
      this.retry = 0.5;
    }

    if (this.cast.env.brawl && this.ringside(o, me, dt)) return;
    const going = t.speed > 0.8, want = this.meeting ? Math.max(o.gap, 1.5) : o.gap;
    const top = o.top ?? Math.max(7 + clamp(d - 3, 0, 1.2), Math.min(SPRINT + 1.2, t.speed * 1.2));
    if (t.turned) {
      t.turned = false;
      if (this.escorting) {
        this.formS = -this.formS; this.formB = clamp(-this.formB, -2, 2); this.formS = clamp(this.formS, -4, 4);
        this.reelect = 0; this.placed = false; this.flank = -this.flank;
      }
    }
    if (o.rest && (d > want + Math.max(1, want * 0.4) || (t.speed > 1.5 && d > want * 0.9 && ((p.x - t.x) * t.vx + (p.z - t.z) * t.vz) / (d * t.speed || 1) < -0.3) || (t.speed > 2 && d < 1.6 && !(f.courteous && this.inside) && (p.x - t.x) * t.vx + (p.z - t.z) * t.vz > 0))) { o.rest = false; o.replan = 0; this.think = 0; }
    else if (!o.rest && !going && d < want + (me && this.escorting && o.catchUp ? 2.5 : 0.8) && Math.abs((t.y ?? p.y) - p.y) < 2.5) { o.rest = true; this.setPath(null); this.rested = 0; }
    if (o.rest) {
      this.escorting = false; this.rested += dt;
      const ox = p.x - t.x, oz = p.z - t.z, k = 1 / (d || 1);
      if (me && d < (this.meeting ? 1.3 : 1) && (f.onFoot || this.meeting) && !(f.courteous && this.inside)) {
        this.steer(p.x + ox * k * 1.5, p.z + oz * k * 1.5, 1.3, dt, null);
        return;
      }
      if (me && !this.meeting && this.rested > 0.4 && !this.shuffle) { this.shuffle = this.resettle(o, t, ox, oz); this.shuffleT = 0; if (!this.shuffle) this.rested = 0; }
      if (this.shuffle) {
        const left = Math.hypot(this.shuffle.x - p.x, this.shuffle.z - p.z);
        if (left > 0.2 && (this.shuffleT += dt) < 4) {
          let gx = this.shuffle.x, gz = this.shuffle.z;
          const ux = (gx - p.x) / left, uz = (gz - p.z) / left, alongP = -(ox * ux + oz * uz);
          if (alongP > 0 && alongP < left && Math.abs(oz * ux - ox * uz) < 1) {
            const c = Math.sign(ox * uz - oz * ux) || 1, rad = Math.max(1.6, Math.min(d, 2.5)) * k;
            gx = t.x + (ox * 0.8 - oz * c * 0.6) * rad; gz = t.z + (oz * 0.8 + ox * c * 0.6) * rad;
          }
          this.steer(gx, gz, clamp(left * 1.6 + 0.5, 0.6, 2.2), dt, null);
          return;
        }
        this.shuffle = null; this.shuffleT = 0; this.rested = -2;
      }
      this.stand(dt, d < 0.1 && !o.mark ? undefined : (o.mark ? f : t));
      return;
    }
        this.shuffle = null; this.shuffleT = 0;

    let tx = t.x, tz = t.z;
    if (going && o.mark) {
      if ((this.slotT -= dt) <= 0) { this.slotT = 0.35; this.markK = reach(f, t.x, t.z, (x, z) => this.roomy(f, x, z)); }
      this.markAt += clamp(this.markK - this.markAt, -dt * 1.5, dt * 1.5);
      tx = f.x + (t.x - f.x) * this.markAt; tz = f.z + (t.z - f.z) * this.markAt;
    } else if (going) {
      this.idleT = 0;
      if (!this.escorting && t.speed > 1.2) this.joinUp();
      if (this.escorting) this.form(want, me, dt);
      const side = this.slotAt.side, back = this.slotAt.back, sgn = this.flank;
      if ((this.slotT -= dt) <= 0) {
        this.slotT = 0.35;
        const fits = (k: number, b: number) => {
          const x = t.x - t.hx * b - t.hz * k * sgn, z = t.z - t.hz * b + t.hx * k * sgn, la = Math.min(3, 1 + t.speed * 0.4);
          return this.roomy(t, x, z) && this.roomy(t, x + t.hx * la, z + t.hz * la) && (!!this.inside || !inLane(this.cast.sim.net, t, x, z));
        };
        const tries = this.inside ? [[side, back], [0, back]] : [[side, back], [side * 0.7, back + 0.6], ...(this.mates ? offLane(this.cast.sim.net, t, side * sgn, back, this.nth) : [[-side * (this.slotK === 2 ? 0.8 : 1), back]]), [0.7, Math.max(back, 0) + 1.8 + this.rank * 1.2], [0, 1.6 + this.rank * 1.3]];
        this.holdK -= 0.35;
        let pick = tries.length - 1;
        for (let i = 0; i < tries.length; i++) {
          if (i < this.slotK && this.holdK > 0) continue;
          if (i === tries.length - 1 || fits(tries[i][0], tries[i][1])) { pick = i; break; }
        }
        if (pick !== this.slotK) { this.holdK = pick > this.slotK ? 1.5 : 0; this.slotK = pick; }
        this.slotS = tries[pick][0] * sgn; this.slotB = tries[pick][1];
      }
      const ease = dt * 2.2;
      this.formS += clamp(this.slotS - this.formS, -ease, ease); this.formB += clamp(this.slotB - this.formB, -ease * 1.3, ease * 1.3);
      tx = t.x - t.hx * this.formB - t.hz * this.formS; tz = t.z - t.hz * this.formB + t.hx * this.formS;
    } else {
      if ((this.idleT += dt) > 1) this.escorting = false;
      if (d > 0.1) {
        tx = t.x + ((p.x - t.x) / d) * want * 0.9; tz = t.z + ((p.z - t.z) / d) * want * 0.9;
      }
    }
    if (this.blind > 0) { this.blind -= dt; this.sight = false; }
    else if ((this.think -= dt) <= 0) {
      this.think = 0.2;
      if (!this.lastEdge && !this.inside) this.lastEdge = this.cast.sim.obs.rails.under(p);
      const onDeck = this.lastEdge && (this.lastEdge.through || this.lastEdge.deck);
      this.sight = d < 25 && Math.abs((t.y ?? p.y) - p.y) < 1.8 + d * 0.1 && (!!onDeck && d < 8 || this.clear(p.x, p.z, tx, tz)) && !this.crossesCar(p.x, p.z, tx, tz) && !this.cast.sim.obs.rails.crosses(p.x, p.z, t.x, t.z, p.y);
    }
    if (this.sight && d < 28 && !this.inSlip()) {
      if (this.path) { this.path = null; this.checkT = 0; this.cx = p.x; this.cz = p.z; this.ghost = 0; }
      this.drop();
      this.shortOf = 0;
      this.fails = 0; o.replan = 0;
      const dist = Math.hypot(tx - p.x, tz - p.z);
      let speed: number;
      if (going) {
        const cap = o.run ? top : Math.min(top, Math.max(2.3, t.speed + 0.6 + dist * 0.5));
        let px = 0, pz = 0;
        if (this.mates) for (const c of this.cast.list) {
          if (c === this || c.order.kind !== 'follow') continue;
          const ox = p.x - c.position.x, oz = p.z - c.position.z, g = Math.hypot(ox, oz);
          if (g < 1.1 && g > 1e-3) { const k = ((1.1 - g) * 3) / g; px += ox * k; pz += oz * k; }
        }
        SELF.x = p.x; SELF.z = p.z; SELF.vx = a.velocity.x; SELF.vz = a.velocity.z;
        const v = o.mark ? holdMark(SELF, tx, tz, t.hx * t.speed, t.hz * t.speed, cap, f) : pursue(t, SELF, tx, tz, cap, t.hx, t.hz, px, pz);
        speed = Math.hypot(v.x, v.z);
        if (speed < (this.gliding ? 0.3 : 0.7)) { this.gliding = false; this.stand(dt, t); return; }
        this.gliding = true; this.glide = true;
        tx = p.x + (v.x / speed) * 3; tz = p.z + (v.z / speed) * 3;
      } else {
        this.gliding = false;
        let left = d - want;
        if (me && this.escorting && o.catchUp) left = d - want - 2.5;
        speed = left <= 0 ? 0 : clamp(0.9 + left * (o.run ? 1.3 : 0.9), 0, left > 4 ? Math.min(top, o.run ? top : 5.5 + left * 0.2) : Math.max(3.3, Math.min(this.smoothV, 5)));
      }
      if (speed < 0.35) { this.stand(dt, t); return; }
      const edge = this.lastEdge && (this.lastEdge.through || this.lastEdge.deck || this.lastEdge.clipped) ? this.edgeHere() : null;
      this.steer(tx, tz, speed, dt, edge ? { from: 0, to: 0, edge, s0: 0, dir: 1 } : null);
      this.glide = false;
      if ((this.checkT += dt) > 1.2) {
        if (Math.hypot(p.x - this.cx, p.z - this.cz) < 0.4 && dist > 2.5) { this.blind = 2.5; this.sight = false; }
        this.checkT = 0; this.cx = p.x; this.cz = p.z;
      }
      return;
    }
    o.replan -= dt;
    const drift = this.path ? Math.hypot(this.aim.x - t.x, this.aim.z - t.z) : Infinity;
    if ((!this.path || (drift > Math.max(2.5, d * 0.2) && !this.inSlip())) && o.replan <= 0 && !this.job) {
      o.replan = clamp(0.5 + d / 40, 0.6, 4);
      this.aim = { x: t.x, z: t.z };
      const crumbs = this.crumbs();
      if (crumbs) this.setPath(crumbs);
      else this.ask(this.plan({ x: t.x, y: t.y, z: t.z }, true, 35), (r) => {
        if ((me || o.mark) && !this.inside && f.onFoot) r = footsteps(t.trail, p, t, r, this.cast.sim.obs, this.cast.env.open, (q) => this.cast.router.straight(q)) ?? r;
        if (!r) { this.fails++; return; }
        const k = carried(this.path && { stalls: this.stalls, checkT: this.checkT, ghost: this.ghost, gained: this.s - this.checkS });
        this.setPath(r);
        if (k) { this.stalls = k.stalls; this.checkT = k.checkT; this.ghost = k.ghost; }
      });
    }
    if (!this.path) { if (o.replan > 1.5) o.replan = 1.5; this.stand(dt, t); return; }
    const left = this.path.line.len - this.s;
    if (left < 0.4) {
      if (this.job) { this.stand(dt, t); return; }
      if (!going && d > want + 6 && ++this.shortOf > 2 && o.catchUp && this.rejoin(o, d, true)) return;
      this.setPath(null); o.replan = going ? 0 : 1.5; this.think = 0; this.stand(dt, t); return;
    }
    this.go(clamp(Math.max(t.speed + (left - want) * 0.8, 1.6 + (left - want) * 0.6, o.run && left > want + 3 ? JOG : 0), 1, top), dt);
  }
  watcher: Watcher | null = null;
  company() { const o = this.order, f = this.cast.sim.focus, t = this.track; return o.kind === 'follow' && t.seen && company(o, Math.hypot(t.x - f.x, t.z - f.z) < 1.5, t, f); }
  private ringside(o: Extract<Order, { kind: 'follow' }>, me: boolean, dt: number) {
    if (!this.watcher?.on && !this.cast.env.brawl!.on) return false;
    const f = this.cast.sim.focus, p = this.position;
    if (this.meeting || this.inSlip() || !company(o, me, this.track, f) || (o.mark && !this.sameSpace())) { this.watcher?.drop(); return false; }
    this.watcher ??= watcherFor(this.cast, this, this.body, {
      indoors: () => !!this.inside,
      fits: (x, z) => this.roomy(f, x, z),
      open: (x, z) => this.clear(p.x, p.z, x, z) && !this.crossesCar(p.x, p.z, x, z),
      walk: (x, z, v, s) => { const e = this.lastEdge && (this.lastEdge.through || this.lastEdge.deck || this.lastEdge.clipped) ? this.edgeHere() : null; this.steer(x, z, v, s, e ? { from: 0, to: 0, edge: e, s0: 0, dir: 1 } : null); },
      stand: (at, anim, s) => { this.stand(s, at, anim); if (Math.hypot(at.x - p.x, at.z - p.z) > 0.2) this.body.face = yawFromDir(at.x - p.x, at.z - p.z); },
      act: (anim, or, s) => { if (!this.gesture || this.gesture === this.own) { this.fidget(anim, or, s); this.own = this.gesture; } },
    });
    return attend(this.watcher, o, this.track, dt, () => { this.setPath(null); this.escorting = this.gliding = false; this.shuffle = null; this.think = this.blind = 0; if (this.gesture === this.own) this.gesture = null; });
  }
  private own: Anim | null = null;
  private meeting = false;
  private flank = 1; private escorting = false; private slotT = 0; private slotS = 1.6; private slotB = 0.4; private formS = 0; private formB = 1;
  private hop = false; private retry = 0; private cx = 0; private cz = 0; private blind = 0; private aim: Pt = { x: 0, z: 0 }; private shortOf = 0;
  private rested = 0; private shuffle: Pt | null = null; private shuffleT = 0; private kerb: Pt | null = null;

  private idleT = 0; private slotK = 0; private holdK = 0; private mates = 0; private rank = 0; private nth = 0; private gliding = false; private glide = false;
  private slotAt = { side: 1.6, back: 0 };
  private reelect = 0; private placed = false;
  private joinUp() {
    const t = this.track, p = this.position, rx = p.x - t.x, rz = p.z - t.z;
    this.formS = clamp(rz * t.hx - rx * t.hz, -4, 4); this.formB = clamp(-(rx * t.hx + rz * t.hz), -2, 2);
    this.escorting = true; this.placed = false; this.slotT = 0; this.slotK = 0; this.holdK = 0; this.reelect = 0;
  }
  private form(gap: number, me: boolean, dt: number) {
    if ((this.reelect -= dt) <= 0) {
      const t = this.track, group: ActorBody[] = [];
      let fresh = false;
      for (const c of this.cast.list) {
        if (c.order.kind !== 'follow' || !c.escorting || Math.abs(c.track.x - t.x) + Math.abs(c.track.z - t.z) > 1) continue;
        group.push(c);
        if (!c.placed) fresh = true;
      }
      if (fresh || this.mates !== group.length - 1) {
        arrange(group.map((c) => ({ at: (c.position.z - t.z) * t.hx - (c.position.x - t.x) * t.hz + c.flank * 0.3 })), PLACES);
        for (let i = 0; i < group.length; i++) {
          const c = group[i], q = PLACES[i];
          if (c.flank !== q.flank || c.nth !== q.n || c.mates !== group.length - 1) { c.slotT = 0; c.slotK = 0; c.holdK = 0; }
          c.flank = q.flank; c.nth = q.n; c.rank = i; c.mates = group.length - 1; c.placed = true;
        }
      }
      for (const c of group) c.reelect = 0.5;
    }
    slot(this.nth, gap, this.track.speed, me, !!this.inside, this.slotAt);
  }

  private resettle(o: Extract<Order, { kind: 'follow' }>, t: Track, ox: number, oz: number): Pt | null {
    const f = this.cast.sim.focus, p = this.position, want = o.gap, ahead = ox * f.fx + oz * f.fz, lat = oz * f.fx - ox * f.fz;
    const crowdedBy = (x: number, z: number, all: boolean) => this.cast.list.some((c) => c !== this && !c.ride && (all || c.body.id < this.body.id) && Math.hypot((c.shuffle?.x ?? c.position.x) - x, (c.shuffle?.z ?? c.position.z) - z) < 1.1);
    const blocking = ahead < 0.3 && Math.abs(lat) < 1.1;
    const unseen = o.catchUp && ahead < -0.6 && want <= 4 && !this.inside;
    const crowded = crowdedBy(p.x, p.z, false);
    if (unseen) this.outOfView += 0.4; else this.outOfView = 0;
    if (!blocking && !crowded && this.outOfView < 3 && (!!this.inside || !leftInRoad(this.cast.sim.net, t, p))) return null;
    this.outOfView = 0;
    const s = Math.abs(lat) < 0.15 ? this.flank : Math.sign(lat), r = clamp(want, 1.7, 4);
    const base = Math.atan2(f.fz, f.fx);
    for (const [a, k] of [[1.15, 1], [0.8, 1.15], [1.4, 1], [1, 1.5], [0.55, 1.6]]) for (const sg of [s, -s]) {
      const ang = base + a * sg, x = t.x + Math.cos(ang) * r * k, z = t.z + Math.sin(ang) * r * k;
      if (this.cast.list.some((c) => { if (c === this || c.ride) return false; const u = segT(c.position.x, c.position.z, p.x, p.z, x, z); return u > 0.1 && Math.hypot(p.x + (x - p.x) * u - c.position.x, p.z + (z - p.z) * u - c.position.z) < 0.7; })) continue;
      if (this.roomy(t, x, z) && !crowdedBy(x, z, true) && this.clear(p.x, p.z, x, z) && (!!this.inside || !this.cast.sim.net.roadAt(x, z) || !!this.cast.sim.net.roadAt(t.x, t.z))) return { x, z };
    }
    return null;
  }
  private outOfView = 0;
  private markK = 1; private markAt = 1;

  private roomy(t: Pt, x: number, z: number) {
    if (this.inside) return this.clearIn(t.x, t.z, x, z);
    const y = t.y ?? this.position.y, sim = this.cast.sim;
    return sim.obs.free(x, z, 0.4) && !sim.obs.crossesWall(t.x, t.z, x, z) && !sim.obs.rails.crosses(t.x, t.z, x, z, y) && !this.cast.inCar(x, z, 0.4) && Math.abs(sim.obs.lift(x, z, this.cast.world.groundY(x, z, y)) - y) < 1.3;
  }
  private stepAside(dt: number) {
    const p = this.position, net = this.cast.sim.net;
    if (this.inside) return false;
    if (!this.kerb) {
      this.kerb = { x: p.x, z: p.z };
      if (net.roadAt(p.x, p.z, 0.5, false) || this.cast.inCar(p.x, p.z, 1.5)) {
        const h = net.nearest(p.x, p.z, 25, (e) => e.kind !== 'crossing');
        if (h && !net.roadAt(h.x, h.z, 0.3)) this.kerb = { x: h.x, z: h.z };
      }
      this.setPath(null);
    }
    if (Math.hypot(this.kerb.x - p.x, this.kerb.z - p.z) < 0.6) return false;
    if (this.travel(this.kerb, 2.6, 0.5, dt, true) === false) return true;
    this.kerb = { x: p.x, z: p.z };
    return false;
  }
  private crossesCar(ax: number, az: number, bx: number, bz: number) {
    if (!this.cast.cars.length || this.inside) return false;
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 1.2);
    for (let i = 1; i < n; i++) if (this.cast.inCar(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n, 0.2)) return true;
    return false;
  }
  private edgeHere() {
    const p = this.position, h = this.cast.sim.net.nearest(p.x, p.z, 3, (e) => e.through || !!e.deck || !!e.clipped);
    this.lastEdge = h?.edge ?? null;
    return this.lastEdge;
  }

  private crumbs(): Route | null {
    const T = this.track.trail, p = this.position;
    if (!this.inside || T.length < 4) return null;
    for (let i = T.length - 2; i >= Math.max(0, T.length - 40); i -= 2) {
      if (Math.hypot(T[i] - p.x, T[i + 1] - p.z) < 10 && this.clearIn(p.x, p.z, T[i], T[i + 1])) {
        const pts = [p.x, p.z, ...T.slice(i), this.track.x, this.track.z];
        return this.cast.router.straight(pts);
      }
    }
    return null;
  }

  private sameSpace() {
    const room = this.cast.env.inside?.()?.key ?? null;
    return room === this.inside;
  }

  private rejoin(o: Extract<Order, { kind: 'follow' }>, d: number, force = false) {
    let who: Pt | null;
    try { who = toPt(o.who()); } catch { who = null; }
    if (!who) return false;
    const f = this.cast.sim.focus, me = Math.hypot(who.x - f.x, who.z - f.z) < 1.5;
    if (me && this.riding()) return false;
    const room = me ? this.cast.env.inside?.()?.key ?? null : null;
    if (!o.catchUp) return false;
    if (room) {
      const back = Math.atan2(-f.fz, -f.fx);
      for (const [r, k] of [[1.8, 0.9], [1.8, -0.9], [1.5, 0], [1.4, 1.6], [1.4, -1.6], [2.5, 2.2]]) {
        const s = this.cast.env.freeInside?.(who.x + Math.cos(back + k) * r, who.z + Math.sin(back + k) * r) ?? null;
        if (!s) continue;
        const gap = Math.hypot(s.x - who.x, s.z - who.z);
        if (gap < 0.8 || gap > 5 || Math.abs(s.y - f.y) > 2) continue;
        if (this.cast.env.clearInside && !this.cast.env.clearInside(who.x, who.z, s.x, s.z, f.y)) continue;
        if (this.cast.list.some((c) => c !== this && Math.hypot(c.position.x - s.x, c.position.z - s.z) < 0.6)) continue;
        this.land(s.x, s.y, s.z, room, who); return true;
      }
      return false;
    }
    const p = this.position, seen = this.body.dist < 80 && ((p.x - f.x) * f.fx + (p.z - f.z) * f.fz) / (this.body.dist || 1) > 0.3 && !this.inside;
    if (seen && !this.awayT) return false;
    if (!this.awayT && !this.inside && waitsAshore(this.cast.sim.obs, this.cast.sim.net, p, who)) return false;
    const quick = force || this.hop || this.track.jumped || this.awayT > 0 || this.inside !== null || (this.fails > 3 && d < 40);
    this.cast.survey(who.x, who.z);
    this.cast.around(who.x, who.z);
    const y0 = who.y ?? (me ? f.y : LOWEST), gy = this.cast.world.groundY(who.x, who.z, y0);
    const base = me ? Math.atan2(-f.fz, -f.fx) : Math.atan2(-this.track.hz, -this.track.hx);
    const radii = quick ? [o.gap + 1, o.gap + 2.5, o.gap + 5] : [16, 12, 20, 8, 5];
    for (const r of radii) for (const k of [0.5, -0.5, 0, 1, -1]) {
      const x = who.x + Math.cos(base + k) * r, z = who.z + Math.sin(base + k) * r;
      if (!this.cast.router.free(x, z, 0.4) || this.cast.sim.net.roadAt(x, z) && k !== -1) continue;
      const g = this.cast.sim.obs.lift(x, z, this.cast.world.groundY(x, z, gy));
      if (Math.abs(g - gy) > 2.5 || !this.cast.router.clear(who.x, who.z, x, z, 0.2)) continue;
      if (this.cast.list.some((c) => c !== this && Math.hypot(c.position.x - x, c.position.z - z) < 0.8)) continue;
      this.cast.router.cars = [];
      this.land(x, g, z, null, who); return true;
    }
    this.cast.router.cars = [];
    const h = this.cast.sim.net.nearest(who.x, who.z, 40, (e) => e.kind !== 'crossing');
    if (h && (quick || this.fails > 5 || o.lost > 12) && !(d < 30 && !quick)) { this.land(h.x, this.cast.levels.on(h.edge, h.s), h.z, null, who); return true; }
    return false;
  }
  private land(x: number, y: number, z: number, room: string | null, at: Pt) {
    this.awayT = 0; this.fails = 0; this.shortOf = 0; this.kerb = null;
    this.put(x, y, z, room);
    this.track = new Track(); this.track.update(at, 0); this.lookAway();
    this.body.yaw = this.body.face = yawFromDir(at.x - x, at.z - z);
    this.body.anim = 'idle';
  }

  private run(o: Extract<Order, { kind: 'flee' }>, dt: number) {
    if (this.watch(o.who, dt) === null) { this.finish(true); return; }
    const t = this.track, p = this.position, d = Math.hypot(t.x - p.x, t.z - p.z);
    o.time -= dt; o.replan -= dt;
    if (o.time <= 0 || d >= o.dist) {
      this.finish(true);
      this.fidget('catch_breath', 'idle', 3);
      return;
    }
    let stale = !this.path || this.path.line.len - this.s < 3;
    if (!stale && o.replan <= 0) {
      o.replan = 1;
      const m = this.path!.line.sample(this.s + 8, LOOK);
      if (d > 4 && d < 30 && Math.hypot(m.x - t.x, m.z - t.z) < d - 3) stale = true;
    }
    if (stale && !this.job && !this.inSlip() && (o.replan <= 0 || (this.path !== null && this.fails === 0 && this.path.line.len - this.s < 3))) {
      o.replan = 2;
      const got = (r: Route | null) => { if (r && r.line.len > 1) { this.setPath(r); this.fails = 0; } else { this.setPath(null); this.fails++; o.replan = 2; } };
      let r: Route | null = null;
      if (this.inside) {
        const ang = Math.atan2(p.z - t.z, p.x - t.x);
        for (const k of [0, 0.6, -0.6, 1.2, -1.2]) {
          const x = p.x + Math.cos(ang + k) * 5, z = p.z + Math.sin(ang + k) * 5;
          if (this.cast.room(x, z) && this.clearIn(p.x, p.z, x, z)) { r = this.cast.router.straight([p.x, p.z, x, z]); break; }
        }
        got(r);
      } else {
        this.cast.around(p.x, p.z);
        const job = this.cast.router.escaping({ x: p.x, y: p.y, z: p.z }, { x: t.x + t.vx * 0.4, z: t.z + t.vz * 0.4 }, clamp(o.dist - d + 25, 40, 110), this.cast.rng());
        this.cast.router.cars = [];
        this.ask(job, got);
      }
    }
    if (!this.path) { this.stand(dt, t, this.job ? undefined : 'cower'); return; }
    this.go(o.speed, dt);
  }

  private climb(o: Extract<Order, { kind: 'board' }>, dt: number) {
    const v = o.v, p = this.position, a = this.body;
    if (this.boarding === 0) o.time += dt;
    if (!this.exists(v) || o.time > 60) { this.unboard(o, false); return; }
    const d = Math.hypot(v.position.x - p.x, v.position.z - p.z);
    if (o.auto) {
      if (this.cast.env.vehicle?.() !== v) { this.unboard(o, false); return; }
      if ((o.time > 5 && d < 30) || Math.abs(v.speed || 0) > 3) { this.unboard(o, d < 30); return; }
    }
    if (Math.abs(v.speed || 0) > 3 && d < 8) { this.waiting = true; this.boarding = 0; this.stand(dt, v.position); return; }
    this.waiting = false;
    if (this.boarding === 0 && (this.think -= dt) <= 0) {
      this.think = 1;
      if (Math.hypot(this.lastV.x - v.position.x, this.lastV.z - v.position.z) > (o.way ? 0.3 : 2) && !this.job) {
        this.lastV = { x: v.position.x, z: v.position.z };
        const way = this.doorway(v, o.seat, o.index), to = way ?? this.door(v, o.seat, o.index);
        o.way = !!way;
        if (to) { const far = Math.hypot(to.x - o.to.x, to.z - o.to.z) > 1.5; o.to = to; if (far) this.setPath(null); }
      }
    }
    const close = Math.hypot(o.to.x - p.x, o.to.z - p.z);
    const r = this.boarding > 0 || close < (o.hurry ? 1.6 : 1) || (this.stalls > 0 && d < (v.size?.z ?? 4) / 2 + 2) ? true : this.travel(o.to, o.speed, 0.8, dt, true);
    if (r === null) { this.unboard(o, d < 6 + (v.size?.z ?? 4) / 2); return; }
    if (!r) return;
    this.boarding += dt;
    if (o.way && this.watchable(v) && close < 2.5) {
      if (this.path) this.setPath(null);
      const hurry = o.hurry || !!o.auto, k = Math.min(1, ((hurry ? 3.2 : 2.2) * dt) / (close || 1));
      p.x += (o.to.x - p.x) * k; p.z += (o.to.z - p.z) * k;
      a.velocity.x = a.velocity.z = 0; a.speed = close > 0.15 ? 1.6 : 0;
      a.anim = close > 0.3 ? 'walk' : 'idle'; a.face = close > 0.9 && !hurry ? yawFromDir(o.to.x - p.x, o.to.z - p.z) : v.yaw;
      this.ground(null, dt);
      const by = v.cabin?.seats[o.index]?.at; if (by) nearDoor(v, p, by, close / (hurry ? 3.2 : 2.2));
      if ((close < 0.15 && Math.abs(angleDiff(a.yaw, v.yaw)) < (hurry ? 0.8 : 0.35)) || this.boarding > (hurry ? 0.8 : 1.6)) this.unboard(o, true, true);
      return;
    }
    if (this.boarding < 0.35 && a.dist < 60) this.stand(dt, v.position, 'interact');
    else this.unboard(o, true);
  }
  private boarding = 0;
  private lastV: Pt = { x: 0, z: 0 };
  private unboard(o: Extract<Order, { kind: 'board' }>, ok: boolean, shown = false) {
    this.order = { kind: 'idle' }; this.setPath(null); this.waiting = false;
    this.boarding = 0;
    if (ok) {
      this.board(o.v, o.seat, o.index, o.back, o.auto, shown ? o.done : undefined, o.hurry);
      if (!shown) { if (this.watchable(o.v)) this.quickDoor(o.v, o.index, false); o.done(true); }
    } else { this.unclaim(); if (o.back) this.begin(o.back); o.done(false); }
  }


  private go(speed: number, dt: number) {
    const r = this.path!, a = this.body, p = a.position;
    this.moving = true;
    const slip = r.slip && this.s < r.slip.s ? r.slip : null;
    if (a.dist > NEAR) {
      if (slip?.hop !== undefined && this.s >= slip.hop - 0.5) this.s = slip.s;
      if (this.veiled) this.veiled = this.hidden = false;
      this.s = Math.min(r.line.len, this.s + speed * dt);
      const m = r.line.sample(this.s, LOOK), leg = legAt(r, this.s);
      p.x = m.x; p.z = m.z;
      this.lastEdge = leg.edge;
      if (leg.edge && this.cast.levels.near(p.x, p.z)) p.y = this.cast.levels.on(leg.edge, leg.s0 + leg.dir * (this.s - leg.from));
      else if (onTerrain(this.inside)) p.y = this.cast.sim.obs.lift(p.x, p.z, this.cast.world.groundY(p.x, p.z, p.y));
      a.velocity.x = m.dx * speed; a.velocity.z = m.dz * speed; a.speed = speed;
      a.face = a.yaw = yawFromDir(m.dx, m.dz); a.anim = this.gait = speed < 2.3 ? 'walk' : speed < 5.5 ? 'run' : 'sprint';
      return;
    }
    if (slip) { this.slipOut(r, slip, speed, dt); return; }
    const s = r.line.project(p.x, p.z, Math.max(0, this.s - 1), Math.min(r.line.len, this.s + 4 + a.speed));
    this.s = Math.max(this.s, s);
    const here = r.line.sample(this.s, HERE), stray = Math.hypot(here.x - p.x, here.z - p.z);
    if (stray > 8) { this.setPath(null); return; }
    const leg = legAt(r, this.s), e = leg.edge;
    if (e !== this.lastEdge) {
      this.lastEdge = e;
      if (e) this.cast.survey(p.x, p.z, !e.bridge);
    }
    if (e) {
      this.cast.ensure(e);
      if (e.kind === 'steps') speed = Math.min(speed, Math.max(speed * 0.75, 1.2));
      else if (e.kind === 'crossing') speed = Math.max(speed, 1.9);
    }
    if (this.ghost > 0) {
      this.ghost -= dt;
      const v = clamp(speed, 1.5, 4);
      if (stray < 0.6) this.s = Math.min(r.line.len, s + v * dt);
      const m = r.line.sample(this.s, LOOK), md = Math.hypot(m.x - p.x, m.z - p.z) || 1e-6, k = Math.min(1, (v * dt * 1.2) / md);
      a.velocity.x = ((m.x - p.x) * k) / dt; a.velocity.z = ((m.z - p.z) * k) / dt;
      p.x += (m.x - p.x) * k; p.z += (m.z - p.z) * k; this.ground(leg, dt);
      a.speed = Math.min(Math.hypot(a.velocity.x, a.velocity.z), v);
      if (a.speed > 0.2) a.face = yawFromDir(a.velocity.x, a.velocity.z);
      a.anim = v < 2.4 ? 'walk' : 'run';
      if (this.ghost <= 0 && (this.inside ? false : !this.cast.sim.obs.free(p.x, p.z, 0.25) && !e?.through)) this.ghost = 0.5;
      return;
    }
    const look = this.order.kind === 'walk' && this.order.fixed ? 0.8 : clamp(0.9 + a.speed * 0.35, 0.9, 3);
    let u = Math.min(r.line.len, this.s + look), m = r.line.sample(u, LOOK);
    let l2 = legAt(r, u);
    if (stray < 1.2 && !e?.through && !l2.edge?.through && (this.bendT -= dt) <= 0) { this.bendT = 0.2; this.bend = !this.clear(p.x, p.z, m.x, m.z); }
    if ((e?.through || l2.edge?.through) && this.cast.sim.obs.rails.any && (this.bendT -= dt) <= 0) { this.bendT = 0.2; this.bend = this.cast.sim.obs.rails.crosses(p.x, p.z, m.x, m.z, p.y); }
    if (this.bend) { u = Math.min(r.line.len, this.s + 0.7); m = r.line.sample(u, LOOK); l2 = legAt(r, u); }
    let tx = m.x, tz = m.z, want = 0;
    if (l2.edge && l2.edge.corridor && !this.bend && r.line.len - this.s > 3) {
      const le = l2.edge, along = l2.s0 + l2.dir * (u - l2.from);
      const b = bandAt(le, l2.dir > 0 ? along : le.len - along, l2.dir, band);
      want = clamp((b.lo + b.hi) / 2 + Math.min(0.5, (b.hi - b.lo) * 0.2) + this.side, b.min, b.max);
    }
    this.off += clamp(want - this.off, -dt * 2.5, dt * 2.5);
    if (l2.edge) { tx -= m.dz * this.off; tz += m.dx * this.off; }
    const by = e || this.inside ? leg : ontoSpan(r, leg, this.s, p, this.cast.sim.net, this.cast.sim.obs);
    this.steer(tx, tz, speed, dt, by.edge ? by : null);

    this.checkT += dt;
    if (this.checkT >= 0.8) {
      const gained = this.s - this.checkS;
      this.checkT = 0; this.checkS = this.s;
      if (gained > Math.min(0.4, speed * 0.3)) this.stalls = Math.max(0, this.stalls - 0.5);
      else if (r.line.len - this.s < 2.5 && this.order.kind !== 'follow') this.s = r.line.len;
      else if ((this.stalls += 1) >= 1) this.unstick();
    }
  }
  private bendT = 0; private bend = false;

  private inSlip() { const s = this.path?.slip; return !!s && this.s < s.s; }
  private veil = 0; private veiled = false; private vaulted = 0;
  private slipOut(r: Route, slip: NonNullable<Route['slip']>, speed: number, dt: number) {
    const a = this.body, p = a.position, obs = this.cast.sim.obs, end = slip.hop ?? slip.s;
    if (slip.hop !== undefined && this.s >= end - 0.3) {
      if (!this.veiled && this.atDoor && this.pass(doorNear(this.cast.scene, p.x, p.z), false, speed)) return;
      a.velocity.x = a.velocity.z = a.speed = 0;
      if (!this.veiled) { this.veiled = this.hidden = true; this.veil = clamp((slip.s - end) / 12, 0.5, 1.8); this.cast.env.release?.(a); }
      if ((this.veil -= dt) > 0) return;
      this.veiled = this.hidden = false;
      p.x = slip.x; p.z = slip.z; this.s = Math.min(r.line.len, slip.s); r.slip = undefined;
      const leg = legAt(r, this.s);
      p.y = leg.edge ? this.cast.levels.on(leg.edge, leg.s0 + leg.dir * (this.s - leg.from)) : obs.lift(p.x, p.z, this.cast.world.groundY(p.x, p.z, LOWEST));
      a.dist = Math.hypot(p.x - this.cast.sim.focus.x, p.z - this.cast.sim.focus.z);
      const m = r.line.sample(this.s, LOOK);
      a.face = a.yaw = yawFromDir(m.dx, m.dz); a.anim = 'walk';
      this.checkS = this.s; this.checkT = 0;
      if (this.atDoor) this.pass(doorNear(this.cast.scene, p.x, p.z), true, speed);
      return;
    }
    const v = slip.hop === undefined ? clamp(speed, 1.6, 5) : clamp(speed, 1.6, 6);
    const on = r.line.sample(this.s, HERE), gone = Math.hypot(on.x - p.x, on.z - p.z);
    if (gone < 0.5) this.s = Math.min(end, this.s + v * dt);
    const m = r.line.sample(this.s, LOOK), md = Math.hypot(m.x - p.x, m.z - p.z);
    if (md > 1e-4) {
      const k = Math.min(1, (Math.max(v, 1.6) * dt * 1.3) / md);
      a.velocity.x = ((m.x - p.x) * k) / dt; a.velocity.z = ((m.z - p.z) * k) / dt;
      p.x += (m.x - p.x) * k; p.z += (m.z - p.z) * k;
      a.face = yawFromDir(a.velocity.x, a.velocity.z);
    }
    a.speed = v; a.anim = this.gait = v < 2.4 ? 'walk' : 'run';
    if (slip.hop === undefined) {
      this.vaulted -= dt;
      if (this.vaulted <= 0 && !r.trod && obs.crossesWall(p.x, p.z, p.x + m.dx * 0.9, p.z + m.dz * 0.9)) {
        this.vaulted = 1.2;
        this.cast.env.gesture?.(a, 'vault', 0.9, true);
      }
      if (this.s >= slip.s) r.slip = undefined;
    }
    this.ground(null, dt);
    this.checkS = this.s; this.checkT = 0; this.off = 0;
  }

  private unstick() {
    const r = this.path!, p = this.position, e = legAt(r, this.s).edge, router = this.cast.router;
    const n = Math.floor(this.stalls);
    if (this.order.kind === 'walk' && this.order.fixed) { if (n >= 2) this.setPath(null); return; }
    if (this.job) { this.stalls = Math.floor(this.stalls) - 0.5; return; }
    if (n === 1 && !this.inside && !e?.through) {
      const from = { x: p.x, z: p.z }, s = this.s;
      this.cast.around(p.x, p.z);
      const detour = function* (): Job<Route | null> {
        for (const hop of [10, 6, 4, 16]) {
          const u = Math.min(r.line.len, s + hop), m = r.line.sample(u);
          if (Math.hypot(m.x - from.x, m.z - from.z) < 1 || !router.free(m.x, m.z, 0.25)) continue;
          const pts = yield* searching(router.field(true, 0.25), from.x, from.z, m.x, m.z, { cell: 0.5, margin: 7, limit: 2000 });
          if (pts) return router.splice(r, u, pts);
        }
        return null;
      };
      const job = router.search(detour());
      router.cars = [];
      this.ask(job, (alt) => { if (alt) { this.path = alt; this.s = 0; this.checkS = 0; this.stalls = 1; } });
      return;
    }
    const ease = () => {
      this.rescues++;
      this.ghost = 1.6; this.stalls = 0; this.sideGoal = this.side = 0;
    };
    if (n === 2 && e && !this.shun.has(e) && this.shun.size < 3 && (this.order.kind === 'walk' || this.order.kind === 'lead')) {
      this.shun.add(e);
      if (++this.tries <= 2) {
        this.ask(this.plan(this.order.to), (alt) => {
          if (alt && alt.line.len < (r.line.len - this.s) * 1.5 + 40 && !alt.legs.some((l) => l.edge === e && l.from > 5)) this.setPath(alt); else ease();
        });
        return;
      }
    }
    if (n >= 2) ease();
  }
  rescues = 0;

  private steer(tx: number, tz: number, speed: number, dt: number, leg: Leg | null) {
    const a = this.body, p = a.position;
    this.moving = true;
    if (a.dist > NEAR) {
      const d = Math.hypot(tx - p.x, tz - p.z) || 1, k = Math.min(d, speed * dt);
      p.x += ((tx - p.x) / d) * k; p.z += ((tz - p.z) / d) * k; a.speed = speed;
      this.ground(leg, dt); return;
    }
    let dx = tx - p.x, dz = tz - p.z;
    const l = Math.hypot(dx, dz);
    if (l < 1e-3) { this.halt(dt); return; }
    dx /= l; dz /= l;
    if ((this.avoidT -= dt) <= 0) { this.avoidT = 0.12; this.avoid(dx, dz, speed); }
    this.sway += (this.sideGoal - this.sway) * (1 - Math.exp(-dt * (this.glide ? 5 : 10)));
    const side = this.sway * (this.glide ? 0.4 : !this.path ? 0.7 : leg?.edge?.corridor ? 0.5 : 1);
    let mx = dx - dz * side, mz = dz + dx * side;
    const ml = Math.hypot(mx, mz) || 1; mx /= ml; mz /= ml;
    const diff = Math.abs(angleDiff(a.yaw, yawFromDir(mx, mz)));
    const sp = speed * (this.glide ? Math.max(this.brake, 0.8) : this.brake) * (this.glide ? 1 : 1 - 0.55 * clamp((diff - 1.2) / 0.8, 0, 1));
    const acc = (this.glide ? (sp > a.speed + 2 || a.velocity.x * mx + a.velocity.z * mz < 0 ? 16 : 9) : sp > a.speed ? (this.order.kind === 'follow' ? 12 : sp > 3 ? 9 : 5) : 14) * dt;
    const ex = mx * sp - a.velocity.x, ez = mz * sp - a.velocity.z, el = Math.hypot(ex, ez), k = el > acc ? acc / el : 1;
    a.velocity.x += ex * k; a.velocity.z += ez * k;
    this.step(dt, leg);
    if (this.glide && a.speed > 0.5) {
      const t = this.track, w = Math.min(1, a.speed / Math.max(1, t.speed)) * 1.2;
      a.face = yawFromDir(a.velocity.x + t.hx * w, a.velocity.z + t.hz * w);
    } else if (a.speed > 0.25) a.face = yawFromDir(a.velocity.x || mx, a.velocity.z || mz);
    const v = (this.smoothV += (a.speed - this.smoothV) * Math.min(1, dt * 10));
    let g = this.gait;
    if (v < 0.2) g = 'idle'; else if (g === 'idle' && v > 0.35) g = 'walk';
    if (g === 'walk' && v > 2.5) g = 'run'; else if (g === 'run' && v < 2.1) g = 'walk';
    if (g === 'run' && v > 6) g = 'sprint'; else if (g === 'sprint' && v < 5.3) g = 'run';
    a.anim = this.gait = g;
  }
  private crowd: Agent[] = [];
  private avoidT = 0; private smoothV = 0; private sway = 0;

  private avoid(dx: number, dz: number, speed: number) {
    const a = this.body, p = a.position, rx = -dz, rz = dx, look = 2 + speed * 0.9;
    let side = 0, brake = 1;
    const one = (ox: number, oz: number, ovx: number, ovz: number, rad: number) => {
      const ahead = ox * dx + oz * dz;
      if (ahead < 0 || ahead > look) return;
      const lat = ox * rx + oz * rz, closing = speed - (ovx * dx + ovz * dz);
      if (closing < 0.2 && ahead > 1) return;
      const gap = rad + R + 0.25, pl = lat + (ovx * rx + ovz * rz) * clamp(ahead / Math.max(closing, 0.5), 0, 1.2) * 0.5;
      if (Math.abs(pl) > gap) return;
      const s = Math.abs(pl) < 0.15 ? (this.sideGoal < -0.1 ? -1 : 1) : pl > 0 ? -1 : 1;
      side += s * (1 - ahead / look) * 1.8;
      if (ahead < 1.1) brake = Math.min(brake, 0.55);
    };
    this.crowd.length = 0;
    if (a.dist < 60) {
      for (const b of this.cast.sim.near(p.x + dx * 1.5, p.z + dz * 1.5, look + 1)) {
        if (b === a || Math.abs(b.position.y - p.y) > 2) continue;
        this.crowd.push(b);
        if (this.glide && b.npc?.actor) continue;
        one(b.position.x - p.x, b.position.z - p.z, b.velocity.x, b.velocity.z, R);
      }
      const f = this.cast.sim.focus;
      if (f.onFoot && (this.order.kind !== 'follow' || a.dist < 1.6) && !this.glide) one(f.x - p.x, f.z - p.z, f.vx, f.vz, 0.4);
      if (!this.inside && !this.lastEdge?.through && speed > 0 && !(this.order.kind === 'walk' && this.order.fixed)) for (const c of this.cast.cars) {
        if (Math.abs(c.speed) > 2 || Math.abs(c.x - p.x) > c.hl + 5 || Math.abs(c.z - p.z) > c.hl + 5) continue;
        const probe = Math.min(look, 1.2 + speed * 0.4);
        for (const t of [0.6, probe]) {
          const qx = p.x + dx * t - c.x, qz = p.z + dz * t - c.z, lf = qx * c.fx + qz * c.fz, lr = qz * c.fx - qx * c.fz;
          if (Math.abs(lf) < c.hl + R && Math.abs(lr) < c.hw + R) {
            const lat = (c.x - p.x) * rx + (c.z - p.z) * rz;
            side += (this.sideGoal > 0.5 ? 1 : this.sideGoal < -0.5 ? -1 : lat > 0 ? -1 : 1) * 1.6; brake = Math.min(brake, 0.7); break;
          }
        }
      }
      if (!this.inside && !this.lastEdge?.through && !this.lastEdge?.deck && this.stalls === 0) {
        const near = this.cast.sim.obs.near(p.x + dx, p.z + dz);
        if (near) for (const b of near) {
          if (b.wall || Math.abs(b.ax - b.bx) + Math.abs(b.az - b.bz) > 1) continue;
          if (Math.abs(b.ax - p.x) < look && Math.abs(b.az - p.z) < look) one(b.ax - p.x, b.az - p.z, 0, 0, b.r);
        }
      }
    }
    this.sideGoal = clamp(side, -1.6, 1.6);
    this.side = clamp(this.sideGoal, -1, 1) * 1.2;
    this.brake = this.stalls > 0 ? 1 : brake;
    if (this.stalls > 0.5) this.sideGoal *= 0.3;
  }

  private step(dt: number, leg: Leg | null) {
    const a = this.body, p = a.position, ox = p.x, oz = p.z;
    p.x += a.velocity.x * dt; p.z += a.velocity.z * dt;
    if (a.dist < 60 && this.hurtKind === null) this.space(ox, oz, dt);
    if (this.inside) {
      const sp = Math.hypot(p.x - ox, p.z - oz);
      if (sp > 1e-4 && !this.clearIn(ox, oz, p.x + ((p.x - ox) / sp) * 0.25, p.z + ((p.z - oz) / sp) * 0.25)) { p.x = ox; p.z = oz; a.velocity.x *= 0.3; a.velocity.z *= 0.3; }
    } else {
      for (const c of this.cast.cars) if (Math.abs(c.speed) < 2.2) this.pushCar(c);
      const o = this.cast.sim.obs, e = leg?.edge ?? (this.hurtKind ? this.lastEdge : o.rails.under(p));
      const loose = !!e && (e.through || !!e.clipped || !!e.deck);
      if (!loose && (o.busy(p.x, p.z) || o.busy(ox, oz))) {
        const wasIn = !!o.buildingAt(ox, oz) || o.inWater(ox, oz);
        if (!wasIn) {
          o.push(p, 0.27);
          if (o.buildingAt(p.x, p.z) || o.inWater(p.x, p.z) || o.crossesWall(ox, oz, p.x, p.z)) {
            const nx = p.x, nz = p.z;
            if (!o.buildingAt(nx, oz) && !o.inWater(nx, oz) && !o.crossesWall(ox, oz, nx, oz)) p.z = oz;
            else if (!o.buildingAt(ox, nz) && !o.inWater(ox, nz) && !o.crossesWall(ox, oz, ox, nz)) { p.x = ox; p.z = nz; }
            else { p.x = ox; p.z = oz; }
          }
        }
      }
      o.rails.hold(p, ox, oz);
      this.ground(leg, dt, ox, oz);
    }
    a.speed = dt > 0 ? Math.hypot(p.x - ox, p.z - oz) / dt : 0;
  }

  private ground(leg: Leg | null, dt: number, ox?: number, oz?: number) {
    if (!onTerrain(this.inside)) return;
    const p = this.position, e = leg?.edge, o = this.cast.sim.obs;
    let g: number;
    if (e?.deck) g = this.cast.levels.on(e, e.line.project(p.x, p.z));
    else {
      g = o.lift(p.x, p.z, this.cast.world.groundY(p.x, p.z, e && this.cast.levels.near(p.x, p.z) ? LOWEST : p.y));
      if (!e && ox !== undefined && this.cast.levels.near(p.x, p.z) && g < p.y - 1.4) { p.x = ox; p.z = oz!; return; }
    }
    const dy = g - p.y;
    p.y = Math.abs(dy) > 1.2 || this.body.dist > 50 ? g : p.y + dy * Math.min(1, dt * 14);
  }

  private courtesy?: Courtesy;
  private space(ox: number, oz: number, dt: number) {
    const a = this.body, p = a.position, f = this.cast.sim.focus;
    const away = (x: number, z: number, m: number, k: number) => {
      const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz);
      if (d >= m) return;
      const ux = d > 1e-4 ? dx / d : Math.cos(a.id), uz = d > 1e-4 ? dz / d : Math.sin(a.id);
      p.x += ux * (m - d) * k; p.z += uz * (m - d) * k;
    };
    if (this.stalls < 2) for (const b of this.crowd) if (b.alive && Math.abs(b.position.x - p.x) < 0.7 && Math.abs(b.position.y - p.y) < 1.5) away(b.position.x, b.position.z, 0.6, b.npc && b.state !== 'walk' ? 1 : 0.5);
    if (f.courteous && this.inside) { if (f.onFoot && a.dist < 1 && Math.abs(f.y - p.y) < 1.5) (this.courtesy ??= new Courtesy()).holdOff(p, ox, oz, f.x, f.z, dt); }
    else if (f.onFoot && a.dist < 1 && Math.abs(f.y - p.y) < 1.5) away(f.x, f.z, 0.72, 1);
  }
}
guardActors(ActorBody.prototype, Cast.prototype);
