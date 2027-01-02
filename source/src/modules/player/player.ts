import { aboutPlayer, playerGender, playerPronouns, playerVoice } from './voice/gender.ts';
import { landing } from '../../cutover/build-bounds.ts';
import { mayHarm, refuse, refuseBy } from '../../core/peaceful-vehicles.ts';
import { sunk } from './sunk-floor.ts';
import { BodyLoan, type PlayerDriver } from './skate/drive.ts';
import { keepStanding } from './peaceful-theft/smash.ts';
import { eyesOf } from './firstperson/index.ts';
import { noteLens, spentUnseen } from './move-views/unseen.ts';
import { EyesWalk } from './buginwalk/eyes.ts';
import { besideRim } from './buginwalk/rim.ts';
import { fightsAllowed } from './peaceful-fight/block.ts';
import { installMelee, type Melee } from './melee/index.ts';
import { ledStep } from './njack/lead.ts';
import * as THREE from 'three/webgpu';
import { asHop, HOP } from '../../core/indoors-hop.ts';
import { settleFor } from '../../core/seamless/tripflow-land.ts';
import { Headway } from './buginwalk/headway.ts';
import { watchPatient } from './nsave/recovery.ts';
import { steerWay } from '../../core/hillclimb/walkin-way.ts';
import { PassThrough } from './gameplay/passthrough.ts';
import { inPolygon, wrapAngle, yawForward, yawFromDir } from '../../core/geo.ts';
import { SeatWalk } from './seating/approach.ts';
import { GROUP, type V3 } from '../../core/physics.ts';
import { Wading } from './water/wade.ts';
import type { Ctx } from '../../core/types.ts';
import { carriedAboard } from '../characters/animseat/handoff.ts';
import type { Anim, Character } from '../characters/api.ts';
import type { Vehicle } from '../vehicles/api.ts';
import type { PlayerMode, PlayerService } from './api.ts';
import { Crawl } from './ncarin2/crawl.ts';
import type { BusWalk } from './ncam/buswalk.ts';
import { Body, dipped, memberOf, refreshQueries } from './body.ts';
import { standsBelow } from '../interiors/hillclimb/walkin-dh-ground-body.ts';
import { CameraRig, type CamMode } from './camera.ts';
import { Slide } from './ngen/slide.ts';
import { EarlySprint } from '../characters/locoroot/latch.ts';
import { Dive } from './ncarin2/dive.ts';
import { runsOff } from './entry-stance/latched.ts';
import { underfoot } from '../../core/paved-floors.ts';
import type { CameraAccent, CameraShot, CameraShotOptions, FocusOptions, FocusTarget } from './api.ts';
import { intentOf, type Intent } from '../../core/spawn-guard.ts';
import { freeFrom } from './ntrap/wayout.ts';
import { bandTowerSpot } from './ntrap/band-tower.ts';
import { BAND_TOWER } from '../../core/band-tower-id.ts';
import { Placement } from './placement.ts';
import { brush, Bumps } from './tumble/bumps.ts';
import { harmAllowed, SPARED_HEALTH } from './peaceful-harm/block.ts';
import { Wipeouts } from './wipeout/index.ts';
import { Agility } from './agility/index.ts';
import { Falls } from './agility/falls.ts';
import type { GameEvents } from '../../core/types.ts';
import type { PerformOptions } from './api.ts';
import { turnBackSpot } from './turnback.ts';
import { Stroll } from './njack/stroll.ts';
import { Thicket } from './nfence/thicket.ts';
import { raiseHedges } from './ncol2/hedges.ts';
import { Act } from './moves/act.ts';
import { inTransit, underLock, watchLock } from '../../core/seamless/lock.ts';
import { dropIntent, standStill } from './seamless/lock-body.ts';
import { offFeet } from '../vehicles/ncarin1/downed.ts';
import { maySit } from '../vehicles/peaceful-entry/keys.ts';
import { Bailout } from './moves/boarding.ts';
import { slideAlong } from './ncarin1/flank.ts';
import { braceFor, recoverFor, rollOf } from './njump/touchdown.ts';
import { rebound } from './bugwalk/rebound.ts';
import { Breath } from './bugwalk/breath.ts';
import { Climber } from './moves/climber.ts';
import { roomSpot } from './ntrap/indoors.ts';
import { Doors } from './moves/doors.ts';
import { throughCrowd } from './move-crowd/index.ts';
import { giveWay } from './ncarin1/giveway.ts';
import { collision, type Impact } from './moves/impact.ts';
import type { Traversal } from './moves/parkour.ts';
import { Crossings } from './feel/crossing.ts';
import { atEdge } from './ntrap/edge.ts';
import { Pose } from './moves/pose.ts';
import { BrakeKey } from './ncarin2/brakekey.ts';
import { BUFFER, bufferFor, canJump, dragOf, FALL } from './jumpb/arc.ts';
import { Jumps, type Wish } from './jumpb/control.ts';
import { Feeler } from './jumpb/feel.ts';
import { WeightedDrive, WeightedFacing } from '../characters/climb/motion/drive.ts';
import { stepOff } from './njump/perch.ts';
import { INDOOR_JOG, INDOOR_SPRINT, JOG, slopePace, SPRINT, Stick, stickPace, WALK } from './feel/drive.ts';
import { notePose } from './nincam/seated.ts';
import { IndoorWalk } from './tightrooms/walk.ts';
import { StairLimit } from './nstairs/limit.ts';
import { release } from './bugwalk/release.ts';
import { carried } from '../interiors/int-interiors/seat-view.ts';
import { strolled } from './ninput/stroll.ts';
import { Buzz } from './feel/buzz.ts';
import { KeptSprint } from './ninput/sprint.ts';
import { floorSpot } from './ntrap/floors.ts';
import { Glide, Legs } from './feel/legs.ts';
import { Tap } from './bugwalk/tap.ts';
import { coverMayWalk } from '../vehicles/peaceful-cover/wheel.ts';

const SAFE_FALL = 13, LETHAL_FALL = 30;
const RESPAWN_DELAY = 4;
const HOME_TIMEOUT = 20;

const MOUNT = 0.35, ALIGHT = 0.3;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const ease = (t: number) => t * t * (3 - 2 * t);
const twoWheels = (v: Vehicle) => v.kind === 'bike' || v.kind === 'scooter';

interface Mount { from: THREE.Vector3; to: THREE.Vector3; yaw: number; t: number; entering: boolean; rider: THREE.Object3D | null }


export class Player implements PlayerService {
  readonly position = new THREE.Vector3();
  readonly velocity = new THREE.Vector3();
  readonly character: Character;
  private get self() { const S = this.ctx.services; return { characters: S.characters, homes: S.homes, player: this }; }
  get gender() { return playerGender(this.self); }
  get voice() { return playerVoice(this.self); }
  get pronouns() { return playerPronouns(this.self); }
  about(text: string) { return aboutPlayer(this.self, text); }
  yaw = 0;
  mode: PlayerMode = 'foot';
  vehicle: Vehicle | null = null;
  dead = false;

  private ctx: Ctx;
  private lent: BodyLoan | null = null;
  private body: Body;
  private cam: CameraRig;
  private where: Placement;
  private seat: 'drive' | 'ride' = 'drive';
  private locked = false;

  private placed = false;
  private settled = false;
  private moving = 0;
  private ticket = 0;
  private trip: Promise<void> = Promise.resolve();
  private buriedFor = 0;
  private safe: V3 = { x: 0, y: 0, z: 0 };
  private safeTimer = 0;
  private unsticks = 0;
  private lastUnstick = -10;

  private wishX = 0;
  private wishZ = 0;
  private wishSpeed = 0;
  private sprinting = false;
  private exhausted = false;
  private breath?: Breath;
  private rest = 0;
  private jumpBuffer = 0;
  private airTime = 0;
  private jumped = false;
  private stride = 0;
  private prev = new THREE.Vector3();
  private view = new THREE.Vector3();
  private stepOffset = 0;
  private faceYaw = 0;
  private strafe = 0;
  private sprintLatch = false; private early = new EarlySprint();
  private brakeKey = new BrakeKey();
  private turnVel = 0;
  private prevYaw = 0;
  private steppedYaw = 0;
  private drawnYaw = 0;
  private facing = new WeightedFacing();
  private stick = new Stick();
  private keptSprint = new KeptSprint();
  private legs: Legs;
  private tap = new Tap();
  private headway = new Headway();
  private buzz: Buzz;
  private wading: Wading;
  private crest = 0;
  private get pace() { return this.legs.pace; }
  private set pace(v: number) { this.legs.pace = v; }
  private set striding(v: boolean) { this.legs.striding = v; }
  private absorb = 0;
  private impact = 0;
  private stun = 0;
  private landing = -1;
  private landTime: number;
  private rising = 0;
  private mount: Mount | null = null;
  private act = new Act();
  private gait = new WeightedDrive();
  private jumps: Jumps;
  private wish: Wish = { x: 0, z: 0, speed: 0 };
  private eyes: EyesWalk;
  private steps = new Glide();
  private stairLimit?: StairLimit;
  private climber: Climber;
  private pose: Pose;
  private crossings: Crossings;
  private winded: Anim;
  private doors: Doors;
  private boarded: Vehicle | null = null;
  private bail: Bailout | null = null;
  private dive: Dive;
  private grab = 0;
  private probed = false;
  private scout = 0;
  private crawl: Crawl;
  private fitted = false;
  private carryOn = 0;
  private carryYaw = 0;
  private stagger = false;
  private spin = 0;
  private bumpedAt = -10;
  private bumps: Bumps;
  private wipes: Wipeouts;
  private agility: Agility;
  private falls: Falls;

  private swing = -1;
  readonly melee: Melee;
  private sinceSwing = 10;
  private leftCar = -10;
  private flinch = 0;
  private knocked = 0;
  private squeeze = 0;
  private slide: Slide | null = null;
  private rooms?: IndoorWalk;
  private sinceHurt = 10;
  private deadFor = 0;
  private respawning = false;
  private movedWhileDead = false;
  private homeBound = false;
  private anim: Anim | null = null;
  private hidden = false;
  private cutAt = -10;
  private through: PassThrough;

  private keyLook = 0;
  private lookX = 0;
  private lookY = 0;
  private usedMouse = false;

  constructor(ctx: Ctx) {
    watchPatient(ctx, () => { if (this.dead && this.homeBound && this.movedWhileDead && !this.respawning) this.revive(); });
    this.ctx = ctx;
    this.body = new Body(ctx.physics);
    this.cam = new CameraRig(ctx, this.body);
    this.where = new Placement(ctx, this.body);
    this.character = ctx.services.characters.create({ outfit: 'player', seed: ctx.config.seed });
    this.character.object.rotation.order = 'YXZ';
    this.climber = new Climber(ctx, this.body);
    this.pose = new Pose(this.character);
    this.crawl = Crawl.of(ctx, this.character, this);
    this.crossings = new Crossings(this.character, this.climber, () => ctx.physics.alpha);
    this.jumps = new Jumps(this.character);
    this.jumps.feel = new Feeler(ctx.physics, this.body);
    this.bumps = new Bumps(ctx, this.body, this.character);
    keepStanding(ctx);
    this.through = new PassThrough(ctx, this);
    this.eyes = new EyesWalk(ctx);
    this.winded = ctx.services.characters.clipInfo?.('catch_breath') ? 'catch_breath' : 'idle';
    this.doors = new Doors(ctx, this.body, this.character);
    this.dive = Dive.of(ctx, this.character, this);
    ctx.events.on('vehicle:bailout', (e) => this.bailOut(e));
    ctx.scene.add(this.character.object);
    const clip = (a: Anim) => ctx.services.characters.clipInfo?.(a)?.duration;
    this.landTime = clip('jump_land') ?? 0;
    this.legs = new Legs(this.character, clip('jump') ?? 0.7);
    this.buzz = new Buzz(ctx);
    this.wading = new Wading(ctx, this.character);
    const { at, yaw } = ctx.data.manifest.spawn;
    this.put({ x: at[0], y: this.where.groundY(at[0], at[1]), z: at[1] }, yaw);

    this.wipes = Wipeouts.of(this);
    this.agility = Agility.of(this);
    this.falls = Falls.of(this);
    ctx.physics.beforeStep.add((dt) => { this.fixed(dt); this.steppedYaw = this.yaw; });
    ctx.events.on('game:ready', () => queueMicrotask(() => this.ready()));
    this.melee = installMelee(ctx, {
      player: this, body: this.body, free: () => this.active && !this.wading?.swimming,
      wish: () => this.eyes.blow(this.wishX, this.wishZ, this.wishSpeed), aimByView: () => this.usedMouse,
      hold: (on) => { if (on) { this.swing = 1; this.flinch = 0; this.faceYaw = this.yaw; this.endMount(); this.pose.cancel(); if (this.body.grounded && !this.jumps.winding) this.jumps.release(); } else if (this.swing >= 0) this.swing = -1; },
      face: (yaw) => { this.faceYaw = yaw; },
      play: (a, s) => { this.anim = a; this.character.play(a, s); },
      hurt: (n, s) => this.damage(n, s), tire: (n) => { ctx.state.stamina = Math.max(1, ctx.state.stamina - n); this.rest = 0; },
    });
    ctx.events.on('vehicle:crash', (e) => {
      if (this.vehicle && this.seat === 'ride' && (e.vehicle === this.vehicle || e.other === this.vehicle)) this.shake(clamp((e.force || 5) / 20, 0.1, 1));
    });
    const arrived = () => { if (this.dead && this.homeBound && this.movedWhileDead && !this.respawning) this.revive(); };
    ctx.events.on('home:enter', arrived);
    ctx.events.on('home:respawn', arrived);
    const arrivedIn = () => { if (!this.vehicle && ctx.time - this.cutAt < 1.5) this.cam.snap(this.yaw); };
    ctx.events.on('interior:enter', arrivedIn);
    ctx.events.on('interior:room', () => { if (ctx.time === this.cutAt && ctx.services.interiors?.floor?.rooms.length === 0) arrivedIn(); });
    ctx.events.on('home:enter', arrivedIn);
    ctx.events.on('home:sleep', () => { this.heal(100); ctx.state.stamina = 100; this.exhausted = false; });
    raiseHedges(ctx);
    watchLock(ctx, (on) => { dropIntent(this, on); this.keyLook = this.lookX = this.lookY = 0; });
  }

  get cameraYaw() { return this.cam.yaw; }
  get firstPerson() { return this.cam.firstPerson; }
  get eyeView() { return eyesOf(this.cam).view; }
  tellEyes() { noteLens(this.cam); eyesOf(this.cam).tell(); }
  get cameraBob() { return eyesOf(this.cam).bob; }
  get traversing() { return this.climber.move?.kind ?? null; }
  get floored() { return !this.vehicle && offFeet(!!this.bail || (this.carryOn > 0 && !this.stagger), this.knocked, this.rising); }
  get climbAt() { return this.doors.seq?.progress; }
  get climbLength() { return this.doors.seq?.whole; }
  get climbSide() { return this.doors.seq?.side; }
  get boarding() { const s = this.doors.seq; return s ? (s.entering ? 'enter' : 'exit') : null; }
  get grounded() { return this.body.grounded; }
  get courteous() { return !!this.rooms?.courteous && this.indoors; }
  private get indoors() { return !!this.ctx.services.interiors?.inside || !!this.ctx.services.homes?.current; }
  private get camMode(): CamMode { return this.vehicle ? this.seat : 'foot'; }
  private get active() { return this.mode === 'foot' && !this.dead && !this.moving && this.knocked <= 0 && this.rising <= 0 && this.stun <= 0 && !this.busy; }
  private get busy() { return this.act.playing || !!this.climber.move || !!this.bail || this.carryOn > 0; }
  private get builtFloor() { const f = this.ctx.services.interiors?.floor; return f?.rooms.length ? f : null; }
  get swimming() { return this.wading.swimming; }
  get waterDepth() { return this.wading.depth; }

  start() {
    if (this.placed) return;
    const { at, yaw } = this.ctx.data.manifest.spawn;
    this.put({ x: at[0], y: this.where.groundY(at[0], at[1]), z: at[1] }, yaw);
  }

  private ready() {
    this.settled = true;
    if (this.vehicle || this.moving) return;
    refreshQueries(this.ctx.physics);
    const { x, y, z } = this.position;
    if (!this.placed) { const s = this.where.outdoor(x, z); this.put(s, s.yaw ?? this.yaw); }
    else if (this.body.ghost || !this.body.free(x, y, z)) this.put(this.indoors ? this.where.atHeight(x, y, z) : this.where.guarded(x, y, z, true, 'outdoor', () => this.where.atHeight(x, y, z)), this.yaw);
  }

  get wipingOut() { return !!this.wipes?.active; }
  get sliding() { return !!this.agility?.low; }

  private put(p: V3, yaw: number, cut = true) {
    this.wipes?.cancel();
    this.stroll?.stop();
    this.body.place(p.x, p.y, p.z);
    this.position.set(p.x, p.y, p.z);
    this.prev.copy(this.position);
    this.agility?.reset();
    this.view.copy(this.position);
    this.velocity.set(0, 0, 0);
    this.safe = { x: p.x, y: p.y, z: p.z };
    this.yaw = this.faceYaw = wrapAngle(yaw);
    this.facing.vel = 0;
    this.crest = p.y;
    this.airTime = this.jumpBuffer = this.stepOffset = this.knocked = 0;
    this.jumped = false;
    this.jumps.reset();
    this.swing = -1;
    this.turnVel = this.pace = this.absorb = this.impact = this.stun = this.rising = 0;
    this.stopAct();
    this.gait.reset();
    this.steps.reset();
    this.wading.reset();
    this.climber.drop();
    this.pose.cancel();
    this.bail = null;
    this.grab = this.carryOn = this.spin = 0;
    this.landing = -1;
    this.endMount();
    this.doors.forget();
    if (cut && this.carried) {
      const c = this.carried;
      this.cutAt = -10; this.cam.carry(this.position, c.turn); c.turn = 0;
      if (this.moving) this.where.atHeight(p.x, p.y, p.z);
      const f = c.moved; c.moved = undefined; f?.();
    } else if (cut) { this.cutAt = this.ctx.time; this.cam.snap(this.yaw); this.keyLook = this.lookX = this.lookY = 0; }
  }

  private carried: { turn: number; moved?: () => void } | null = null;
  async carryView(turn: number, go: () => Promise<void>, moved?: () => void) {
    this.carried = { turn, moved };
    try { await go(); } finally { this.carried = null; }
  }

  private setMode() {
    const m: PlayerMode = this.locked || this.dead ? 'locked' : this.vehicle ? this.seat : 'foot';
    if (m === this.mode) return;
    this.mode = m;
    if (m !== 'foot') { this.wishSpeed = 0; this.sprinting = false; this.jumpBuffer = 0; this.swing = -1; }
    this.ctx.events.emit('player:mode', { mode: m });
  }


  async teleport(x: number, z: number, yaw?: number, y?: number) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return;
    const intent = intentOf(this.ctx, x, z);
    if (this.dead && !this.respawning) this.movedWhileDead = true;
    const inside = this.ctx.services.interiors?.inside;
    if (y === undefined && inside && !this.vehicle && intent !== 'outdoor' && inPolygon(inside.building.polygon, x, z)) y = this.position.y;
    return this.travel(x, z, yaw, y, intent);
  }

  private travel(x: number, z: number, yaw?: number, y?: number, intent?: Intent): Promise<void> {
    const id = ++this.ticket;
    this.trip = this.journey(id, x, z, yaw, y, intent).then(() => (id === this.ticket ? undefined : this.trip));
    return this.trip;
  }

  private async journey(id: number, x: number, z: number, yaw?: number, y?: number, intent?: Intent) {
    const F = this.ctx.chunks.focus, hop = intent === 'indoor' && Number.isFinite(y) && this.settled && !this.moving && !this.vehicle && !this.ctx.config.capture && Math.hypot(x - F.x, z - F.z) < HOP;
    this.placed = true;
    this.moving = id;
    const back = landing(x, z);
    if (back) { [x, z] = back; y = undefined; intent = 'outdoor'; }
    [x, z] = this.where.clampToWorld(x, z, 1);
    const exact = y !== undefined && y !== null && Number.isFinite(y);
    let face = yaw !== undefined && Number.isFinite(yaw) ? yaw : this.yaw, moved = false;
    const v = this.vehicle;
    if (v) {
      if (this.seat === 'drive') this.carry(v, x, exact ? y! : this.where.groundY(x, z), z, face);
      else { this.leaveVehicle(); this.put({ x, y: exact ? y! : this.where.groundY(x, z), z }, face); }
    } else {
      this.body.ghost = null;
      this.body.underground = false;
      this.put({ x, y: exact ? y! : this.where.groundY(x, z), z }, face);
    }
    const resolve = () => {
      refreshQueries(this.ctx.physics);
      if (this.vehicle) {
        if (this.seat !== 'drive') return;
        const out = moved ? null : this.where.instead(x, Math.max(exact ? y! : -Infinity, this.where.groundY(x, z)), z, exact, 'outdoor', true);
        moved = true;
        if (out) { x = out.x; z = out.z; face = out.yaw ?? face; y = out.y; }
        const g = out ? out.y : exact ? y! : this.where.groundY(x, z);
        this.carry(this.vehicle, x, (this.body.floorAt(x, g + 1, z, 3, GROUP.ground | GROUP.static)?.y ?? g) + 0.05, z, face);
      } else {
        const s = this.where.guarded(x, exact ? y! : this.where.groundY(x, z), z, exact, intent, () => {
          if (exact) return this.where.atHeight(x, y!, z);
          this.body.ghost = null; this.body.underground = false; return this.where.outdoor(x, z, 30, 'checked');
        }, this.locked || this.dead);
        this.put(s, s.yaw ?? face);
      }
    };
    try {
      await settleFor(this.ctx, x, z, intent, hop, () => (hop ? asHop(() => this.ctx.chunks.settle(x, z)) : this.ctx.chunks.settle(x, z)));
    } finally {
      if (id === this.ticket) { this.moving = 0; resolve(); }
    }
    if (id !== this.ticket) return;
    const riding = this.vehicle;
    this.ctx.events.emit('player:teleport', { x: this.position.x, y: this.position.y, z: this.position.z });
    if (id !== this.ticket) return;
    if (!exact && this.vehicle === riding) resolve();
    this.lateUpdate(0);
  }

  private carry(v: Vehicle, x: number, y: number, z: number, yaw: number) {
    this.endMount();
    v.place(x, y, z, yaw, 0);
    this.follow(v);
    this.cam.snap(yaw);
  }

  private follow(v: Vehicle) {
    this.position.copy(v.position);
    this.yaw = wrapAngle(v.yaw);
    const [fx, fz] = yawForward(v.yaw);
    if (v.body?.isValid() && v.body.isDynamic()) {
      const l = v.body.linvel();
      this.velocity.set(l.x, l.y, l.z);
    } else this.velocity.set(fx * v.speed, 0, fz * v.speed);
  }

  private back: ReturnType<typeof turnBackSpot> = null;
  turnBack(go: () => void, at?: V3 & { yaw: number }) {
    const o = this.character.object;
    if (!this.vehicle || this.locked || this.dead || !(at || this.doors.seq?.entering)) return false;
    this.back = at ? turnBackSpot(this.body, at, at.yaw, { entering: true, phase: 'walk' }) : turnBackSpot(this.body, o.position, o.rotation.y, this.doors.seq);
    if (!this.back) return false;
    try { go(); } finally { this.back = null; }
    return true;
  }

  attach(v: Vehicle | null, mode: 'drive' | 'ride' = 'drive') {
    const old = this.vehicle;
    if (v && !maySit(v, mode, this.ctx.services.vehicles)) return;
    if (v) {
      const from = this.view.clone(), face = this.yaw;
      this.climber.drop();
      this.jumps.reset();
      this.letGo();
      this.endMount();
      this.vehicle = v;
      this.seat = mode;
      this.placed = true;
      this.body.setEnabled(false);
      this.body.ghost = null;
      this.body.underground = false;
      this.follow(v);
      this.ctx.input.padLayout = mode === 'drive' ? 'drive' : 'foot';
      this.character.object.visible = false;
      if (old || from.distanceTo(v.position) > 20 + v.size.z) this.cam.snap(v.yaw);
      else {
        if (!this.busWalk?.defers(v)) this.cam.transition(v.yaw, 0.7 + clamp(Math.abs(wrapAngle(v.yaw - this.cam.yaw)) * 0.15, 0, 0.4));
        if (mode === 'drive' && !this.locked && this.settled) {
          const to = this.keyed() && this.doors.boardEither(v, from, face) ? null : this.doorway(v, from);
          if (this.doors.seq) this.startedBoarding(v, true);
          if (to) this.mount = { from: this.local(v, from), to, yaw: wrapAngle(face - v.yaw), t: 0, entering: true, rider: null };
        }
      }
    } else if (old) {
      this.endMount();
      this.vehicle = null;
      this.ctx.input.padLayout = 'foot';
      this.leftCar = this.ctx.time;
      this.body.setEnabled(true);
      refreshQueries(this.ctx.physics);
      const keep = this.cam.yaw;
      if (this.back) this.put(this.back, this.back.yaw, false);
      else this.put(this.where.exit(old, this.seat === 'ride'), old.yaw, false);
      this.cam.transition(keep, 0.65);
      this.anim = null;
      this.hidden = false;
      this.character.object.visible = true;
      const crawled = !this.back && !this.dead && !this.locked && this.seat === 'drive' && this.keyed() && this.crawl?.start(old);
      if (!crawled && !this.back && !this.dead && !this.locked && Math.abs(old.speed) < 6) {
        const keyed = this.keyed() && this.seat === 'drive' && this.doors.alight(old, this.position);
        if (keyed) this.startedBoarding(old, false);
        const door = keyed || this.doors.wadeOut?.(old, this.position) ? null : this.doorway(old, this.position);
        if (door) {
          const [fx, fz] = yawForward(old.yaw), out = yawFromDir(-fz * Math.sign(door.x), fx * Math.sign(door.x));
          const at = new THREE.Vector3(old.position.x - fz * door.x - fx * door.z, this.position.y, old.position.z + fx * door.x - fz * door.z);
          this.mount = { from: at.lerp(this.position, 0.2), to: this.position, yaw: wrapAngle(out + wrapAngle(this.yaw - out) * 0.5), t: 0, entering: false, rider: null };
        }
      }
    }
    this.setMode();
  }

  comeDown(v: Vehicle, go: () => void) {
    if (!coverMayWalk(v)) return false;
    const footing = () => (this.active ? 'free' : this.mode === 'foot' && !this.dead && !this.moving && !this.floored && !this.act.playing ? 'wait' : 'lost');
    return !this.indoors && this.body.descent.ask(v, () => this.asKeyed(go), footing, this.climber.move);
  }

  private local(v: Vehicle, p: THREE.Vector3) {
    const [fx, fz] = yawForward(v.yaw), dx = p.x - v.position.x, dz = p.z - v.position.z;
    return new THREE.Vector3(dz * fx - dx * fz, p.y - v.position.y, -(dx * fx + dz * fz));
  }

  private doorway(v: Vehicle, p: THREE.Vector3) {
    if (v.size.z > 8) return null;
    const l = this.local(v, p), side = Math.sign(l.x) || -1, half = v.size.x / 2;
    if (Math.abs(l.x) < half * 0.6) return null;
    const z = v.seat?.z ?? 0, to = new THREE.Vector3(side * (twoWheels(v) ? 0.15 : half + 0.22), 0, z);
    return Math.hypot(to.x - l.x, to.z - l.z) < 3 ? to : null;
  }

  private busWalk?: BusWalk;

  private late = false;
  asKeyed(go: () => void) { this.late = true; try { go(); } finally { this.late = false; } }

  private escorted: object | null = null;
  showExit(v: Vehicle) {
    if (!this.locked || this.dead || this.vehicle || this.moving || this.doors.seq || !this.doors.alight(v, this.position)) return false;
    this.escorted = this.doors.seq; this.escortPace = 1;
    this.startedBoarding(v, false);
    return true;
  }

  private keyed() {
    if (this.late) return true;
    const { input, interactions } = this.ctx;
    return input.pressed('vehicle') && !!interactions?.active.some((a) => a.action === 'vehicle');
  }

  private startedBoarding(v: Vehicle, entering: boolean) {
    this.boarded = v;
    this.anim = null;
    this.ctx.events.emit('player:board', { vehicle: v, entering, done: false });
  }

  private bailOut(e: GameEvents['vehicle:bailout']) {
    if (!harmAllowed()) { e.handled = true; return; }
    if (e.handled || this.vehicle || this.dead || this.moving || this.locked) return;
    if (refuse('bailout')) { e.handled = true; return; }
    const { x, z } = e.velocity;
    if (!Number.isFinite(x + z) || Math.hypot(x, z) < 1) return;
    e.handled = true;
    if (this.falls?.bail(e)) return;
    this.endMount();
    this.stopAct();
    this.pose.cancel();
    this.velocity.set(x, 0, z);
    this.carryOn = 0;
    this.gait.reset();
    const [fx, fz] = yawForward(e.vehicle.yaw), p = this.position, c = e.vehicle.position;
    const out = Math.sign((p.z - c.z) * fx - (p.x - c.x) * fz) || -1;
    const b = (this.bail = new Bailout(x, z, -fz * out, fx * out, e.damage));
    this.yaw = this.faceYaw = yawFromDir(b.vx, b.vz);
    this.body.jump(1.8);
    this.body.vel.x = b.vx; this.body.vel.z = b.vz;
    this.landing = -1;
    this.jumped = false;
    this.wishSpeed = this.stun = this.jumpBuffer = this.rising = this.knocked = 0;
    this.anim = null;
    this.leftCar = this.ctx.time + 1;
    this.dive.start(b, e.vehicle, p);
    this.ctx.events.emit('player:knocked', { kind: 'knockdown', dx: x / b.speed, dz: z / b.speed, strength: b.speed, source: 'bailout' });
  }

  private tumble(b: Bailout, dt: number) {
    const body = this.body, v = body.vel;
    if (b.lands(body.grounded, Math.hypot(this.velocity.x, this.velocity.z))) {
      b.touched = true;
      this.ctx.events.emit('player:land', { surface: this.surface(), speed: Math.min(b.speed, 12) });
      this.damage(b.damage, 'bailout');
      if (this.dead || this.bail !== b) { this.bail = null; return; }
    }
    const moved = Math.hypot(this.velocity.x, this.velocity.z), full = Math.hypot(b.vx, b.vz), next = full * b.keep();
    if (b.blocked(moved, next)) { b.t = b.total; v.x = v.z = 0; }
    else if (b.touched) { v.x = (b.vx / full) * next; v.z = (b.vz / full) * next; }
    if (b.step(dt) && !this.dive?.shows(b)) { this.play('idle'); b.rolling = this.pose.once('roll', b.lapTime + 0.05); }
    if (!b.done) return;
    this.bail = null;
    if (this.dive?.end(b)) { v.x *= 0.5; v.z *= 0.5; return; }
    this.pose.cancel();
    v.x *= 0.5; v.z *= 0.5;
    if (b.hard) { this.knocked = 1.1; this.play('down'); }
    else if (this.pose.once('stumble', 0.6)) this.stun = 0.35;
  }

  private escortPace = 1;
  lead(at?: V3 | null, yaw?: number, pace?: number): V3 | null {
    if (!this.locked || this.dead || this.vehicle || this.moving || this.knocked > 0) return null;
    if (pace !== undefined) this.escortPace = Math.max(0, pace);
    if (this.doors.seq) return this.doors.landing ?? this.position;
    const to = at && ledStep(this.body, this.position, at);
    if (to) this.sidestep(to);
    if (yaw !== undefined) this.yaw = this.prevYaw = yaw;
    return this.position;
  }

  sidestep(p: V3) {
    this.body.place(p.x, p.y, p.z);
    this.position.set(p.x, p.y, p.z);
    this.prev.copy(this.position);
    this.view.copy(this.position);
    this.velocity.set(0, 0, 0);
  }

  toSeat(seat: V3, yaw: number) {
    const me = this;
    return new SeatWalk({
      body: this.body, position: this.position, get yaw() { return me.yaw; },
      move: (p, to) => { this.yaw = this.faceYaw = wrapAngle(to); this.gait.reset(); this.sidestep(p); },
      stride: (pace) => this.character.play('walk', pace),
    }, seat, yaw);
  }

  wayTo() { return this.active && !inTransit(this.ctx) && this.settled && !this.doors.seq && !this.mount ? this.doors : null; }

  private alighting(dt: number) {
    if (!this.doors.seq || this.doors.seq.entering) return false;
    if (this.escorted === this.doors.seq) dt *= this.escortPace;
    const walking = this.wishSpeed > 0, cut = (!this.active && (this.escorted !== this.doors.seq || this.dead || this.moving)) || this.jumpBuffer > 0 || (walking && this.doors.seq.phase === 'settle' && !this.doors.holds?.());
    const more = !cut && this.doors.update(dt, walking), face = this.active && !cut ? this.doors.heading(!more, walking, this.yaw, this.gait) : this.yaw;
    if (face !== this.yaw) { this.yaw = this.drawnYaw = face; this.facing.vel = 0; }
    if (more) return true;
    if (cut && this.active) this.doors.release(this.view);
    this.endMount();
    return false;
  }

  private endMount() {
    const seq = this.doors.seq;
    if (seq) {
      this.doors.end();
      this.anim = null;
      if (this.boarded) this.ctx.events.emit('player:board', { vehicle: this.boarded, entering: seq.entering, done: true });
      this.boarded = null;
    }
    if (!this.mount) return;
    if (this.mount.entering) this.character.object.visible = false;
    if (this.mount.rider) this.mount.rider.visible = true;
    this.mount = null;
  }

  private stepping(m: Mount, dt: number) {
    const o = this.character.object, v = this.vehicle;
    m.t += dt;
    if (m.entering && v) {
      if (carriedAboard(this.character, v)) { this.mount = null; return false; }
      const k = m.t / MOUNT;
      m.rider ??= v.object.children.find((c) => c.name === 'character') ?? null;
      if (k >= 1 || Math.abs(v.speed) > 4) { this.endMount(); return false; }
      if (m.rider) m.rider.visible = false;
      const [fx, fz] = yawForward(v.yaw), small = twoWheels(v), e = 1 - (1 - k) * (1 - k);
      const lx = m.from.x + (m.to.x - m.from.x) * e, lz = m.from.z + (m.to.z - m.from.z) * e;
      const d = Math.hypot(m.to.x - m.from.x, m.to.z - m.from.z);
      const hop = small ? 0.1 * Math.sin(k * Math.PI) : 0;
      o.position.set(v.position.x - fz * lx - fx * lz, v.position.y + m.from.y * (1 - e) + hop, v.position.z + fx * lx - fz * lz);
      const inward = yawFromDir(v.position.x - o.position.x, v.position.z - o.position.z);
      const aim = small ? v.yaw : k < 0.6 && d > 0.8 ? yawFromDir(-fz * (m.to.x - m.from.x) - fx * (m.to.z - m.from.z), fx * (m.to.x - m.from.x) - fz * (m.to.z - m.from.z)) : inward;
      const start = v.yaw + m.yaw;
      o.rotation.set(-0.08 * ease(k), start + wrapAngle(aim - start) * ease(Math.min(1, k * 2.5)), 0);
      o.visible = true;
      this.play('walk', clamp(d / MOUNT, 1.3, 3));
      this.character.update(dt);
      return true;
    }
    const k = m.t / ALIGHT;
    if (k >= 1 || this.wishSpeed > 0 || this.swing >= 0 || !this.body.grounded) { this.endMount(); return false; }
    o.position.lerpVectors(m.from, this.view, ease(k));
    o.rotation.set(0, m.yaw + wrapAngle(this.yaw - m.yaw) * ease(k), 0);
    if (k < 0.7) this.play('walk', 1.5); else this.play('idle');
    return true;
  }

  get performing() { return this.act.anim; }

  private stroll = new Stroll();
  get arriving() { return this.stroll.going; }
  arrive(start: { x: number; z: number }, speed = WALK) {
    if (this.mode !== 'foot' || this.moving || this.indoors) return 0;
    const to = { x: this.position.x, y: this.position.y, z: this.position.z }, from = Stroll.start(this.body, to, start);
    if (!from) return 0;
    this.put(from, this.yaw);
    this.stroll.begin(from, to, speed);
    return Math.hypot(to.x - from.x, to.z - from.z);
  }

  perform(anim: Anim, seconds?: number, opts?: PerformOptions): Promise<boolean> {
    this.stopAct();
    if (seconds !== undefined && !(seconds > 0)) return Promise.resolve(false);
    if (this.vehicle || this.dead || this.moving || this.knocked > 0 || this.busy || !this.body.grounded) return Promise.resolve(false);
    this.pose.cancel();
    const clip = this.ctx.services.characters.clipInfo?.(anim);
    const length = Math.min(seconds ?? (clip && !clip.loop ? clip.duration : 2), 600);
    this.endMount();
    this.gait.reset();
    this.landing = -1;
    this.jumpBuffer = this.wishSpeed = 0;
    this.play(anim);
    return this.act.begin(anim, length, opts);
  }

  private stopAct() {
    if (!this.act.playing) return;
    this.act.end(false);
    this.afterAct();
  }

  private afterAct() {
    if (this.locked && !this.dead) this.play('idle');
    else this.anim = null;
  }

  private tendMoves(dt: number) {
    const input = this.ctx.input;
    if (this.dead && this.busy) this.letGo();
    if (this.act.playing) {
      if (this.act.tick(dt)) this.afterAct();
      else if ((input.axis('back', 'forward') || input.axis('left', 'right') || input.pressed('jump')) && !this.act.resists()) this.afterAct();
    }
    if (this.act.playing || this.climber.move || this.bail || this.carryOn > 0) this.stun = Math.max(this.stun, 0.01);
  }

  private letGo() {
    this.wipes?.cancel();
    this.agility?.reset(0.2);
    this.stopAct();
    if (this.bail) this.body.vel.x = this.body.vel.z = 0;
    this.bail = null;
    this.endClimb();
    this.pose.cancel();
    if (this.stagger && this.carryOn > 0 && !this.dead) this.knocked = 0;
    this.carryOn = this.grab = 0;
  }

  setLocked(locked: boolean) {
    this.stopAct();
    if (locked) { this.wipes?.cancel(0.3); this.letGo(); }
    this.endMount();
    this.landing = -1;
    if (locked && !this.locked && !this.vehicle && !this.dead) this.play('idle');
    this.locked = locked;
    this.anim = null;
    this.setMode();
  }

  damage(amount: number, source?: string) {
    if (refuseBy(source, undefined, 'player')) return;
    if (this.dead || !(amount > 0) || inTransit(this.ctx)) return;
    const st = this.ctx.state;
    if (!harmAllowed()) return;
    st.health = Math.max(0, st.health - amount);
    this.sinceHurt = 0;
    if (amount >= 5) this.stopAct();
    if (!this.melee.striking) this.shake(clamp(amount / 40, 0.15, 0.8));
    if (amount >= 5 && !this.vehicle && this.body.grounded && !this.character.brawl) this.flinch = source === 'fall' ? 0 : amount > 20 ? 0.5 : 0.35;
    this.ctx.events.emit('player:damaged', { amount, source });
    if (st.health <= 0) this.die();
  }

  heal(amount: number) {
    if (this.dead || !(amount > 0)) return;
    this.ctx.state.health = Math.min(100, this.ctx.state.health + amount);
  }

  lendBody(d: PlayerDriver | null) { if (d) this.agility?.reset(); return d ? (this.lent ??= BodyLoan.of(this)).lend(d) : this.lent?.giveBack() ?? null; }

  shake(amount: number) {
    if (!(amount > 0)) return;
    this.cam.shake(amount);
    this.ctx.input.rumble(Math.min(1, amount * 1.3), 100 + amount * 300);
  }

  focusCamera(target: FocusTarget | null, opts?: FocusOptions) { this.cam.focusOn(this.dead ? null : target, opts); }
  get cameraFocused() { return this.cam.focused; }
  cameraShot(shot: CameraShot | null, opts?: CameraShotOptions) { this.cam.shot(this.dead ? null : shot, opts); }
  get cameraShotActive() { return this.cam.director.active; }
  cameraAccent(a: CameraAccent) { this.cam.accents.add(a); }

  private die() {
    if (this.dead) return;
    if (!harmAllowed()) { this.ctx.state.health = SPARED_HEALTH; return; }
    this.dead = true;
    this.deadFor = 0;
    this.movedWhileDead = false;
    this.ctx.state.health = 0;
    const homes = this.ctx.services.homes;
    this.homeBound = !!homes?.last || (!!homes?.respawn && homes.homes.length > 0);
    this.ctx.events.emit('player:died', {});
    if (this.vehicle) this.leaveVehicle();
    this.setMode();
    if (this.dead && !this.wipes?.died() && !this.falls?.died()) this.play('down');
  }

  private leaveVehicle() {
    const v = this.vehicle!;
    if (v.driver === 'player') this.ctx.services.vehicles?.exit();
    if (this.vehicle) this.attach(null);
  }

  private async respawn() {
    this.respawning = true;
    const { hud, interiors } = this.ctx.services;
    let name: string | undefined;
    try {
      if (!this.movedWhileDead) {
        const to = this.where.respawn(this.position.x, this.position.z);
        name = to.name;
        if (interiors?.inside) await interiors.exit();
        await this.travel(to.x, to.z, to.yaw, undefined, 'outdoor');
      }
    } finally {
      void hud?.fade(0, 0.8);
      if (name) hud?.toast(name, 3);
      this.revive();
    }
  }

  private revive() {
    this.wipes?.cancel(0.3);
    this.dead = this.respawning = this.homeBound = false;
    this.ctx.state.health = 100;
    this.ctx.state.stamina = 100;
    this.exhausted = false;
    this.flinch = 0;
    this.sinceHurt = 0;
    this.anim = null;
    this.setMode();
    this.ctx.events.emit('player:respawn', { x: this.position.x, y: this.position.y, z: this.position.z });
  }

  unstick() {
    if (this.dead || this.moving || this.locked) return;
    if (this.vehicle) return;
    const { x, y, z } = this.position, t = this.ctx.time;
    this.unsticks = t - this.lastUnstick < 4 ? this.unsticks + 1 : 0;
    this.lastUnstick = t;
    refreshQueries(this.ctx.physics);
    const min = 1 + this.unsticks * 1.5;
    const level = this.ctx.services.homes?.current ? null : this.builtFloor;
    const home = bandTowerSpot(this.ctx.geo.buildings?.get(BAND_TOWER), this.ctx.physics, this.body, this.position, min)
      ?? this.inHome(this.position, Math.min(1 + this.unsticks, 4)) ?? freeFrom(this.ctx, this.body, this.where, this.position);
    let spot = home;
    if (home) this.body.ghost = null;
    else if (level && this.unsticks >= 1) {
      spot = floorSpot(this.ctx, this.body, this.position, this.unsticks, this.cam.yaw);
    } else if (this.indoors || (this.body.underground && !this.where.enclosure(x, y, z))) {
      const base = level ? level.floorY : y;
      spot = roomSpot(this.ctx, this.body, this.position, this.unsticks, this.cam.yaw) ?? this.body.findSpot(x, base, z, { min: Math.min(min, 2.5), max: 8, up: level ? 0.3 : 0.8, down: 1.5, line: this.unsticks < 2 && this.body.free(x, y, z), allowGhost: true, start: this.cam.yaw });
    } else {
      const shell = this.where.enclosure(x, y, z);
      if (shell) spot = this.where.outside(shell, x, z);
      else if (this.unsticks >= 2 || this.where.trapped(x, y, z)) spot = this.where.findClear(x, this.where.groundY(x, z), z, { min, max: 40, up: 2, down: 4, start: this.cam.yaw });
      else spot = this.where.findClear(x, y, z, { min, max: 20, up: 1.5, down: 6, start: this.cam.yaw }, this.unsticks === 0)
        ?? this.where.outdoor(x, z);
    }
    spot ??= { ...this.safe };
    const keep = this.cam.yaw, near = Math.hypot(spot.x - x, spot.z - z) < 8 && !this.indoors;
    this.put(spot, this.yaw, false);
    if (near) this.cam.transition(keep, 0.5);
    this.ctx.services.hud?.toast('Moved to a clear spot', 1.5);
  }

  private inHome(near: V3, away: number): V3 | null {
    const homes = this.ctx.services.homes;
    if (!homes?.freeSpot) return null;
    const onto = (p: V3) => {
      const f = this.body.floorAt(p.x, p.y + 0.4, p.z, 0.8, GROUP.static | GROUP.ground);
      return f && Math.abs(f.y - p.y) < 0.25 && this.body.free(p.x, f.y, p.z) ? { x: p.x, y: f.y, z: p.z } : null;
    };
    const p = homes.freeSpot({ x: near.x, y: near.y, z: near.z }, away, (q) => !!onto(q));
    return p && (onto(p) ?? { ...p });
  }


  update(dt: number) {
    const { input, state } = this.ctx;
    keepStanding(this.ctx);
    this.readLook(dt);
    if (input.pressed('camera') && !spentUnseen(this.cam, this.camMode)) this.cam.cycle(this.camMode);
    if (state.health <= 0 && !this.dead) this.die();

    if (this.vehicle) {
      if (!this.ctx.services.vehicles.all.includes(this.vehicle) && this.vehicle.object && !this.vehicle.object.parent) this.attach(null);
      else this.follow(this.vehicle);
    }

    this.sinceHurt += dt;
    this.sinceSwing += dt;
    this.flinch = Math.max(0, this.flinch - dt);
    if (this.dead) {
      const before = this.deadFor, due = this.homeBound ? HOME_TIMEOUT : RESPAWN_DELAY;
      this.deadFor += dt;
      if (before <= due - 0.7 && this.deadFor > due - 0.7) void this.ctx.services.hud?.fade(1, 0.6);
      if (this.deadFor > due && !this.respawning) underLock(this.ctx, 'respawn', () => this.respawn()).catch((e) => console.error('[player] respawn', e));
    } else if (this.sinceHurt > 8 && state.health < 50) {
      state.health = Math.min(50, state.health + 2.5 * dt);
    }
    if (this.lent?.frame(input.pressed('unstick'))) { this.melee.away(dt); return; }

    if (dt > 0) {
      this.absorb = Math.max(0, this.absorb - dt);
      this.stun = Math.max(0, this.stun - dt);
      if (this.rising > 0) this.rising = this.rising < 0.6 && (input.held('forward') || input.held('back') || input.held('left') || input.held('right')) ? 0 : this.rising - dt;
    }
    this.tendMoves(dt);
    this.keptSprint.before(this.sprintLatch);
    if (this.body.descent.active) { this.jumpBuffer = this.grab = 0; this.body.descent.tick(dt, this.mode === 'foot' && !this.dead && !this.moving && this.knocked <= 0 && !this.busy); }
    this.wishSpeed = this.strafe = 0;
    let sprint = false;
    const away = inTransit(this.ctx);
    if (away) this.cam.outdoorView.step.reset();
    const r = away ? 0 : strolled(input, input.axis('left', 'right'), 'x'), f = away ? 0 : strolled(input, this.brakeKey.filter(input.axis('back', 'forward'), r, this.vehicle, input.usingPad, dt), 'y');
    this.agility?.read();
    this.sprintLatch = this.early.step(this.sprintLatch, input, !!(f || r), this.active, this.exhausted || !!input.tuning?.toggleSprint, dt);
    if (this.active) {
      if (input.pressed('unstick')) this.unstick();
      if (f || r) {
        let sf = f, sr = r, tilt = Math.min(1, Math.hypot(f, r));
        if (input.usingPad) { this.stick.read(r, f, dt); sf = this.stick.y; sr = this.stick.x; tilt = this.stick.tilt; }
        const [fx, fz] = yawForward(input.usingPad ? this.cam.comeAround.frame(this.cam.yaw, sr, sf, dt) : this.cam.yaw), n = Math.hypot(sf, sr);
        if (tilt > 0 && n > 0) {
          this.wishX = (fx * sf - fz * sr) / n;
          this.wishZ = (fz * sf + fx * sr) / n;
          this.strafe = this.cam.comeAround.owns ? 0 : sr / Math.max(1, n);
          const inside = this.indoors && this.cam.spacious < 0.6, jog = inside ? INDOOR_JOG : JOG;
          sprint = (input.held('sprint') || this.sprintLatch) && !input.held('walk') && !this.exhausted && state.stamina > 0 && !this.breath?.holds();
          this.wishSpeed = input.held('walk') ? WALK : sprint && !(input.usingPad && tilt < 0.35) ? (inside ? INDOOR_SPRINT : SPRINT) : stickPace(tilt, jog);
          if (input.blocked) this.wishSpeed = Math.min(this.wishSpeed, WALK);
          if (this.exhausted && input.pressed('sprint') && !input.held('walk')) this.buzz.refuse();
          if (this.wading.deep && !this.wading.swimming) sprint = false;
        }
      } else { this.stick.reset(); const out = this.cam.outdoorView.step; if (out.going && this.swing < 0) { this.wishX = out.x; this.wishZ = out.z; this.wishSpeed = out.speed; } }
      if (!away) {
      if (this.stroll.going && this.stroll.step(this.position, dt, !f && !r && this.swing < 0 && !input.pressed('jump') && (!input.pressed('attack') || !fightsAllowed()))) { this.wishX = this.stroll.x; this.wishZ = this.stroll.z; this.wishSpeed = this.stroll.speed; }
      }
      if (input.pressed('jump')) this.jumpBuffer = BUFFER;
      if (!this.wading.swimming && (input.pressed('attack') || (input.held('attack') && this.swing < 0))) this.attack();
    } else if (input.pressed('jump') && this.mode === 'foot' && !this.act.playing && !this.bail && !this.climber.move && this.knocked <= 0 && this.rising <= 0 && this.stun < 0.25) {
      this.jumpBuffer = BUFFER + 0.1;
      this.probed = true;
    }
    if (!this.active && this.stroll.going) this.stroll.stop();
    this.sprinting = sprint && Math.hypot(this.velocity.x, this.velocity.z) > (this.wading.swimming ? 1.8 : 2.5);
    if (this.sprinting) {
      state.stamina = Math.max(0, state.stamina - 9 * dt);
      this.rest = 0;
      this.wishSpeed = (this.breath ??= new Breath(this.ctx, this)).pace(this.wishSpeed);
      if (state.stamina <= 0) { this.exhausted = true; this.breath.empty(); }
    } else {
      this.rest += dt;
      if (this.rest > 1 && !(this.vehicle?.kind === 'bike' && this.ctx.services.vehicles?.ride)) state.stamina = Math.min(100, state.stamina + (this.wishSpeed > WALK ? 12 : 18) * dt);
      if (this.exhausted && state.stamina >= 30) this.exhausted = false;
      this.breath?.holds(); this.breath?.note();
    }
    this.sprintLatch = this.keptSprint.after(this.sprintLatch, input, this.active && !this.exhausted);
    this.updateSwing(dt);
    this.agility?.frame(dt);
    this.through.steer(dt);
    if (this.active) steerWay(this.ctx, dt);
  }

  private readLook(dt: number) {
    const i = this.ctx.input;
    const off = i.blocked || inTransit(this.ctx), mx = off ? 0 : i.lookX, my = off ? 0 : i.lookY;
    if (mx || my) this.usedMouse = true;
    const key = i.axis('lookLeft', 'lookRight');
    if (key) this.usedMouse = false;
    const look = this.cam.input.read(dt, i, mx, my, key);
    this.lookX += look.x; this.lookY += look.y;
  }

  private attack() { if (fightsAllowed()) this.melee.press(); }

  private updateSwing(dt: number) {
    if (this.active && this.ctx.input.pressed('jump') && !runsOff(this, this.wishSpeed, this.melee) && this.melee.jump()) this.jumpBuffer = 0;
    this.melee.update(dt, this.swing >= 0);
    if (this.swing >= 0 || this.melee.target) this.sinceSwing = 0;
    if (this.jumpBuffer > 0 && !runsOff(this, this.wishSpeed, this.melee) && this.melee.jump()) this.jumpBuffer = 0;
  }

  private surface() {
    const { x, y, z } = this.position, inside = this.ctx.services.interiors?.inside;
    if (inside?.room?.floorMaterial) return inside.room.floorMaterial;
    if (this.ctx.services.homes?.current) return 'floor_wood';
    if (inside) return 'floor_tile';
    const c = this.body.floor;
    if (c?.isValid() && c !== this.ctx.physics.ground && y > this.where.groundY(x, z, y) + 0.5) {
      const kind = this.ctx.physics.tagOf(c)?.kind;
      if (kind === 'vehicle' || memberOf(c, GROUP.vehicle)) return 'steel';
      if (kind === 'building') return 'concrete';
    }
    return underfoot(this.ctx.services, this.ctx.services.world?.surfaceAt(x, z, y) || 'concrete', x, y, z);
  }

  private fixed(dt: number) {
    if (this.vehicle || this.moving || !this.settled) return;
    if (this.lent?.fixed(dt)) return;
    const b = this.body, v = b.vel;
    this.prev.set(b.feet.x, b.feet.y, b.feet.z);
    if (this.wipes?.active) { this.prevYaw = this.yaw; if (this.wipes?.step(dt)) return; }
    if (this.knocked > 0 && (this.knocked -= dt) <= 0 && !this.dead) this.rising = 1.2;
    if (!this.dead && this.knocked <= 0) this.checkTraffic();
    this.prevYaw = this.yaw;
    if (this.climber.move) { if (!this.dead) return this.climb(dt); this.letGo(); }
    if (inTransit(this.ctx) && !this.wishSpeed) standStill(this);
    const sp = Math.hypot(v.x, v.z), J = this.jumps, W = this.wish;
    ({ x: this.wishX, z: this.wishZ } = release(this.ctx.input, this.gait, this.wishX, this.wishZ, this.active ? this.wishSpeed : 0, dt));
    W.x = this.wishX; W.z = this.wishZ; W.speed = this.wishSpeed;
    if (this.swing >= 0 && J.winding) { J.release(); this.melee.jump(); }
    let pace = this.wishSpeed * (b.grounded ? slopePace(this.steps.grade) : 1);
    pace = (this.stairLimit ??= new StairLimit(this.ctx, b)).pace(pace, W.x, W.z, this.indoors, Math.min(this.sinceSwing, this.sinceHurt) < 4, dt);
    if (this.indoors || this.rooms?.busy) pace = (this.rooms ??= new IndoorWalk(this.ctx, b, this.gait)).step(this.indoors, this.active && this.swing < 0, pace, this.cam.spacious < 0.6, Math.min(this.sinceSwing, this.sinceHurt) < 4, dt);
    if (this.rooms?.busy) W.speed = this.rooms.legs(W.speed);
    pace = this.eyes.pace(this.cam.firstPerson && this.active && !this.cam.director.active, this.cam.yaw, W, pace, this.gait);
    pace = J.pace(pace);
    if (this.absorb > 0) pace *= 1 - this.impact * Math.min(1, this.absorb / 0.3);
    this.wading.sense(b.feet, b.grounded, this.knocked <= 0 && this.carryOn <= 0 && !this.bail && !this.dead && !this.locked, Math.hypot(v.x, v.z), dt);
    this.gait.afloat = this.wading.swimming;
    pace = this.wading.pace(pace, this.wishSpeed > JOG);
    let tx = this.wishX * pace, tz = this.wishZ * pace;
    if (this.swing >= 0) {
      if (this.melee.drive(dt)) { tx = v.x; tz = v.z; } else { tx = tz = 0; }
    }
    const want = Math.hypot(tx, tz);
    if (this.carryOn > 0 || this.bail) { this.gait.reset(); this.tumbleOn(dt); }
    else if (this.agility?.drive(dt)) this.gait.reset();
    else if (b.grounded && this.swing < 0 && this.knocked <= 0) {
      this.gait.weigh(this.active && !this.mount && !this.doors.seq);
      if (this.gait.step(v, this.wishX, this.wishZ, pace, this.eyes.bearing(this.yaw, pace > 0), this.indoors, dt)) this.plant();
    } else if (!b.grounded && this.knocked <= 0 && this.swing < 0) {
      this.gait.reset(); this.gait.style = 'air';
      J.fly(b, W, dt);
    } else {
      this.gait.reset();
      const accel = this.swing >= 0 ? 80 : !b.grounded ? (want ? 9 : 1) : 14;
      const dx = tx - v.x, dz = tz - v.z, d = Math.hypot(dx, dz), rate = accel * dt;
      if (d <= rate) { v.x = tx; v.z = tz; } else { v.x += (dx / d) * rate; v.z += (dz / d) * rate; }
    }
    b.assist = want > 0 && this.swing < 0;
    if (b.assist && !this.rooms?.guiding && !this.rooms?.pass(dt)) this.avoidPeople(dt);
    if (b.assist && b.grounded && this.active && !this.indoors) throughCrowd(b, this.ctx.services.pedestrians, this.character, this.melee, dt, this.agility?.low);
    b.glide = b.assist;
    b.brush = b.assist && this.active && !this.indoors && !this.agility?.low;
    b.soak = this.knocked > 0;
    giveWay(this.ctx, b, this.mode === 'foot' && !this.dead && !inTransit(this.ctx) && this.knocked <= 0 && !this.bail && !this.act.playing && !this.indoors, dt);

    if (!this.agility?.low && this.tryTraverse(this.gait.reach(sp), dt)) return this.climb(dt);
    this.jumpBuffer -= dt;
    if (this.wading.deep) { this.jumpBuffer = 0; if (J.winding) J.release(); }
    let go = false;
    if (J.winding && !this.active) J.release();
    if (J.winding) { this.jumpBuffer = 0; go = J.due(b, dt); }
    else if (this.active && canJump(this.jumpBuffer, b.grounded, this.jumped, this.airTime)) {
      this.jumpBuffer = this.absorb = 0;
      this.swing = -1;
      go = J.press(b, W, this.gait.reach(sp), this.yaw, this.surface(), (dx, dz, far) => this.climber.awaits(b, dx, dz, far));
      if (!go && J.rooted) { this.gait.reset(); v.x = v.z = 0; }
    }
    if (go) {
      this.prepareJump();
      const surface = J.launch(b, W);
      this.buzz.pulse(0.06, 50);
      this.jumped = true;
      this.ctx.events.emit('player:jump', { surface });
    }

    rebound(this.ctx, b, this.character, this.gait, W, this.active && !this.indoors && this.swing < 0 && !J.winding && !this.agility?.driving, this, dt);
    const was = b.grounded;
    b.gravity = this.bail || this.knocked > 0 ? null : J.gravity(b, this.jumped);
    if (was) this.crest = b.feet.y;
    stepOff(this.ctx.physics, b, this.active && !this.indoors && !J.winding);
    if (!b.underground && standsBelow(this.ctx.physics, b)) b.underground = true;
    b.step(dt);
    if (!was && b.grounded && J.flying) J.touchDown(b);
    if (was && !go && b.glide && !this.indoors) slideAlong(this.ctx.physics, b, this.prev, v.x, v.z, dt);
    this.crest = was ? b.feet.y : Math.max(this.crest, b.feet.y);
    if (was && b.grounded) this.headway.moved(this.gait, v, b.feet.x - this.prev.x, b.feet.z - this.prev.z, dt, this.indoors && this.active && this.wishSpeed > 0);
    const [cx, cz] = this.where.clampToWorld(b.feet.x, b.feet.z, 1);
    if (cx !== b.feet.x || cz !== b.feet.z) { b.feet.x = cx; b.feet.z = cz; atEdge(this.ctx, this.active && want > 0.5); }

    const moved = Math.hypot(b.feet.x - this.prev.x, b.feet.z - this.prev.z);
    this.position.set(b.feet.x, b.feet.y, b.feet.z);
    this.velocity.set((b.feet.x - this.prev.x) / dt, (b.feet.y - this.prev.y) / dt, (b.feet.z - this.prev.z) / dt);

    const led = this.agility?.face() ?? null;
    const aimed = this.swing < 0 && this.active && led === null ? this.eyes.face(J, this.yaw, b, W, this.gait.aim, dt) : null;
    if (this.swing >= 0) this.turn(this.faceYaw, 0.08, 30, dt);
    else if (led !== null) this.turn(led, 0.1, 14, dt);
    else if (aimed !== null) { this.yaw = aimed; this.turnVel = this.facing.vel = J.facingRate; }
    else { this.face(sp, dt); J.carrySpin(this.facing.vel); }
    if (b.grounded) {
      const rise = b.feet.y - this.prev.y;
      if (was) this.steps.absorb(rise, moved, dt);
      if (!was && this.airTime > 0.1) this.steps.release();
      if (b.landed && this.airTime > 0.2 && !this.bail) this.land(b.landed, this.crest - b.feet.y);
      this.airTime = 0;
      this.jumped = false;
      const hs = this.headway.speed(moved / dt);
      this.legs.measure(hs, dt);
      if (hs > 0.4 && !this.bail && !this.wading.swimming && !this.agility?.quiet) {
        const len = (this.pace >= 2.4 ? 0.9 + 0.46 * this.pace : 0.55 + 0.6 * this.pace) / 2;
        this.stride += (hs * dt) / len;
        if (this.stride >= 1 && hs > 0.6) {
          this.stride = 0;
          this.ctx.events.emit('player:step', { surface: this.surface(), speed: hs });
        }
      } else this.stride = 0.4;
      this.safeTimer += dt;
      if (this.safeTimer > 0.5 && !b.floor?.parent()) {
        this.safeTimer = 0;
        this.safe = { x: b.feet.x, y: b.feet.y, z: b.feet.z };
      }
    } else this.airTime += dt;
    J.after(b, W, !this.dead && !this.busy && this.knocked <= 0 && !this.locked && (b.grounded || this.swing < 0), dt);
    this.agility?.after(dt);
    this.falls?.after(dt);
    this.recover();
  }

  private plant() {
    this.ctx.events.emit('player:step', { surface: this.surface(), speed: this.gait.entry });
    this.buzz.pulse(0.1, 60);
  }

  private beginClimb(m: Traversal) {
    this.climber.shape(this.body, m);
    this.jumpBuffer = this.absorb = this.grab = this.airTime = 0;
    this.jumps.release();
    this.landing = -1;
    this.jumped = this.probed = false;
    this.gait.reset();
    this.steps.release();
    this.facing.vel = 0;
    this.wading.sense(m.from, true, false, 0, 0);
    this.buzz.pulse(0.12, 70, true);
    this.anim = null;
    this.fitted = this.pose.once(m.kind, m.duration + (this.wishSpeed ? -0.03 : m.kind === 'mantle' ? 0.06 : 0.03));
    this.ctx.events.emit('player:traverse', { kind: m.kind, height: m.top - m.from.y, surface: this.surface() });
    if (this.fitted) this.crossings.begin(m, this.wishSpeed > 0);
  }

  private climb(dt: number) {
    const b = this.body, done = this.climber.step(b, dt), m = done ?? this.climber.move!;
    this.position.set(b.feet.x, b.feet.y, b.feet.z);
    this.velocity.set((b.feet.x - this.prev.x) / dt, (b.feet.y - this.prev.y) / dt, (b.feet.z - this.prev.z) / dt);
    this.turn(yawFromDir(m.dx, m.dz), 0.07, 24, dt);
    if (!done) return;
    if (!b.grounded) { this.pose.cancel(); this.crest = m.from.y; this.airTime = 0.2; return; }
    const i = this.ctx.input;
    if (i.axis('back', 'forward') || i.axis('left', 'right')) {
      this.wishX = m.dx; this.wishZ = m.dz; this.wishSpeed = m.exit;
    } else { b.vel.x *= 0.4; b.vel.z *= 0.4; }
    this.pace = Math.hypot(b.vel.x, b.vel.z);
    const speed = m.kind === 'vault' ? 4.5 : 2.5;
    this.ctx.events.emit('player:land', { surface: this.surface(), speed });
    this.cam.land(m.kind === 'vault' ? 0.8 : 0.4);
  }

  private endClimb() {
    if (!this.climber.move) return;
    this.climber.cancel(this.body);
    this.pose.cancel();
    const f = this.body.feet;
    this.position.set(f.x, f.y, f.z);
    this.prev.copy(this.position);
    this.velocity.set(0, 0, 0);
  }

  private checkTraffic() {
    if (!mayHarm()) return;
    if (this.indoors || this.ctx.time - this.leftCar < 1.5 || inTransit(this.ctx)) return;
    const b = this.body, f = b.feet;
    if (!harmAllowed()) return;
    for (const car of this.ctx.services.vehicles?.near(f.x, f.z, 14) ?? []) {
      const hit = this.bumps.pass(car, collision(car, f) ?? brush(car, f));
      if (!hit || (!hit.knock && this.ctx.time - this.bumpedAt < 1)) continue;
      this.endClimb();
      this.bumpedAt = this.ctx.time;
      b.vel.x = hit.vx; b.vel.z = hit.vz;
      this.swing = -1;
      this.jumped = false;
      this.wishSpeed = 0;
      this.knocked = hit.down;
      this.tumbleFrom(hit, car);
      this.damage(hit.damage, 'vehicle');
      return;
    }
  }

  private avoidPeople(dt: number) {
    const f = this.body.feet, v = this.body.vel;
    if (this.active && !this.indoors && this.ctx.services.nature?.shrubsAround) (this.body.thicket ??= new Thicket((x, z) => this.ctx.services.nature!.shrubsAround!(x, z))).arm();
    if (this.indoors) { (this.slide ??= new Slide(this.ctx.physics, this.body.collider)).step(f, v, this.wishX, this.wishZ, this.ctx.services.pedestrians?.near(f.x, f.z, 0.9), dt); return; }
    let pressed = false;
    for (const p of this.ctx.services.pedestrians?.near(f.x, f.z, 0.9) ?? []) {
      if ((p.state !== 'npc' && p.state !== 'sit') || Math.abs(p.position.y - f.y) > 1.5) continue;
      const dx = p.position.x - f.x, dz = p.position.z - f.z, d = Math.hypot(dx, dz);
      if (d < 1e-3 || d > 0.7) continue;
      const nx = dx / d, nz = dz / d, into = v.x * nx + v.z * nz;
      if (into <= 0) continue;
      pressed = true;
      if (this.squeeze > 0.3) continue;
      let tx = -nz, tz = nx;
      if ((v.x * tx + v.z * tz) < 0) { tx = -tx; tz = -tz; }
      v.x += tx * into * 0.8 - nx * into;
      v.z += tz * into * 0.8 - nz * into;
    }
    this.squeeze = pressed ? Math.min(this.squeeze + dt, 0.6) : Math.max(0, this.squeeze - dt);
  }

  private tryTraverse(sp: number, dt: number) {
    const b = this.body;
    this.grab -= dt;
    if (this.jumpBuffer <= dt) this.probed = false;
    else if (!this.probed && this.active) {
      this.probed = true;
      const [dx, dz] = this.wishSpeed ? [this.wishX, this.wishZ] : yawForward(this.yaw);
      const m = this.climber.start(b, dx, dz, this.wishSpeed ? Math.max(sp, 1.6) : 0, !b.grounded);
      if (m) { this.beginClimb(m); return true; }
      this.jumpBuffer = BUFFER + dt;
      const g = !b.grounded && b.vel.y <= 2 ? b.floorAt(b.feet.x, b.feet.y + 0.1, b.feet.z, 4) : null;
      if (g) this.jumpBuffer = bufferFor(b.vel.y, this.jumps.until(b, Math.max(0, b.feet.y - g.y))) + dt;
    }
    if (!this.wishSpeed || !this.active || b.vel.y < -11) return false;
    const air = !b.grounded && this.jumped && (this.grab > 0 || this.jumps.holds(this.airTime)) && this.airTime > 0.08;
    if (!air && !(b.grounded && this.sprinting && sp > 6)) return false;
    const wait = air && (this.scout -= dt) <= 0;
    if (wait) this.scout = 0.08;
    const high = wait ? this.jumps.reachFrom(b) : null;
    const m = (air && this.grab <= 0 ? null : this.climber.scan(b, this.wishX, this.wishZ, sp, air, dt)) ?? (high && this.grab > 0 ? this.climber.scanFrom(b, high, this.wishX, this.wishZ, sp) : null) ?? (wait ? this.climber.follow(b, this.jumps.leftFrom, this.wishX, this.wishZ, sp, this.jumps.aimedFrom !== null) : null);
    if (m) this.beginClimb(m);
    return !!m;
  }

  private prepareJump() {
    this.grab = 0.65;
    this.gait.reset();
    this.landing = -1;
    this.steps.release();
    this.pose.cancel();
  }

  private tumbleFrom(hit: Impact, car: Vehicle) {
    if (refuse('player')) return;
    const k = Math.hypot(hit.vx, hit.vz) || 1;
    this.stopAct();
    if (!harmAllowed()) return;
    this.endMount();
    this.gait.reset();
    this.pose.cancel();
    this.carryOn = this.jumpBuffer = 0;
    this.landing = -1;
    if (this.falls?.struck(hit, car)) return;
    this.bumps.start(car, hit.knock, k, this.yaw);
    this.stagger = true; this.carryOn = this.stun = 0.1; this.rising = this.turnVel = this.pace = 0;
    this.striding = false;
    if (!hit.knock) this.cam.land(2);
    this.ctx.events.emit('player:knocked', { kind: hit.knock ? 'knockdown' : 'stagger', dx: this.bumps.dx, dz: this.bumps.dz, strength: k, source: 'vehicle' });
  }

  private reel(dt: number) {
    const on = this.bumps.step(dt);
    this.carryOn = this.stun = on ? 0.1 : 0;
    this.knocked = on && this.bumps.knocked ? 1 : 0;
    this.flinch = this.turnVel = 0;
    if (this.knocked > 0) this.stride = 0;
    this.yaw = this.carryYaw = this.bumps.yaw;
    if (!on) { this.pace = Math.hypot(this.body.vel.x, this.body.vel.z); if (this.locked) this.play('idle'); }
  }

  private tumbleOn(dt: number) {
    if (this.bail) return this.tumble(this.bail, dt);
    const v = this.body.vel;
    this.carryOn -= dt;
    if (this.stagger) {
      return this.reel(dt);
    } else {
      const [fx, fz] = yawForward(this.carryYaw);
      this.carryOn = rollOf(this).drive(v, fx, fz, Math.hypot(this.velocity.x, this.velocity.z), this.body.grounded, dt);
      if (rollOf(this).cut) this.pose.cancel();
    }
  }

  private face(sp: number, dt: number) {
    const d = this.gait;
    if (this.carryOn > 0) this.turn(this.carryYaw, 0.15, 12, dt);
    else if (this.knocked > 0 && !this.body.grounded) { this.yaw = wrapAngle(this.yaw + this.spin * dt); this.spin *= Math.exp(-2.5 * dt); }
    else if (this.knocked > 0) this.spin = this.turnVel = 0;
    else if (this.act.playing && this.act.face !== undefined) this.turn(this.act.face, 0.25, 8, dt);
    else if (d.aim !== null && this.active && !this.bail) { this.turnVel = 0; this.yaw = this.facing.step(this.yaw, d.bend(this.yaw, d.aim), d.style, sp, dt, d.rate); }
    else this.turnVel = this.facing.vel = 0;
  }

  private turn(to: number, time: number, max: number, dt: number) {
    const w = 2 / time;
    this.turnVel = clamp(this.turnVel + (w * w * wrapAngle(to - this.yaw) - 2 * w * this.turnVel) * dt, -max, max);
    this.yaw = wrapAngle(this.yaw + this.turnVel * dt);
  }

  private land(speed: number, drop: number) {
    const free = !this.bail && this.knocked <= 0;
    if (free) speed = Math.max(0.01, this.jumps.impact(drop));
    const surface = this.surface();
    this.stride = 0;
    this.steps.release();
    this.pace = Math.hypot(this.velocity.x, this.velocity.z);
    this.wading.sense(this.body.feet, true, this.knocked <= 0 && !this.bail && !this.dead && !this.locked, 0, 1);
    if (this.wading.depth > 0.6) {
      this.ctx.events.emit('player:land', { surface: 'water', speed: Math.min(speed, 7) });
      this.cam.land(1.2);
      this.buzz.pulse(0.2, 120, true);
      this.jumps.release();
      return;
    }
    this.ctx.events.emit('player:land', { surface, speed });
    const { hard } = dragOf(drop);
    this.cam.land(clamp(speed * 0.14 + hard * 2.5, 0, 4.5));
    if (speed > 4) this.buzz.pulse(clamp((speed - 4) * 0.03 + hard * 0.35, 0.06, 0.7), 60 + hard * 100, true);
    if (free && (this.falls?.landed(speed, drop) || this.agility?.land(speed, drop))) return;
    if (this.active && speed > SAFE_FALL && speed <= SAFE_FALL + 5 && this.wishSpeed && this.pace > 3 && !this.indoors && this.pose.once('roll', rollOf(this).start(Math.max(this.pace, Math.hypot(this.body.vel.x, this.body.vel.z)), speed - SAFE_FALL) + 0.05)) {
      this.fitted = true;
      this.carryOn = 0.1; this.stagger = false;
      this.carryYaw = yawFromDir(this.velocity.x, this.velocity.z);
      this.absorb = this.jumpBuffer = this.wishSpeed = 0;
      this.striding = false;
      this.damage(((speed - SAFE_FALL) / (LETHAL_FALL - SAFE_FALL)) * 60, 'fall');
      return;
    }
    if (speed > SAFE_FALL && this.knocked <= 0) {
      this.damage(((speed - SAFE_FALL) / (LETHAL_FALL - SAFE_FALL)) * 100, 'fall');
      if (this.dead) return;
      this.striding = false;
      if (speed > SAFE_FALL + 5 && harmAllowed()) this.knocked = 1.3;
      else if (this.pose.once('land_hard', braceFor(speed - SAFE_FALL))) { this.stun = recoverFor(speed - SAFE_FALL); this.wishSpeed = 0; }
      else {
        this.stun = recoverFor(speed - SAFE_FALL); this.wishSpeed = 0;
        if (this.landTime) this.landing = 0;
      }
    }
  }

  private recover() {
    const b = this.body, { x, y, z } = b.feet;
    const finite = Number.isFinite(x + y + z);
    const terrain = finite ? this.ctx.geo.height(x, z) : 0;
    const level = this.builtFloor;
    if (finite) {
      const inside = this.ctx.services.interiors?.inside;
      const cellar = !!inside && !level && y < terrain + 0.5
        && (!!dipped.get(this.ctx.physics)?.(x, y, z) || inside.interior.floors?.some((f) => inside.building.baseY + f.y < terrain - 0.05))
        && !!b.floorAt(x, Math.min(y + 0.4, terrain - 0.05), z, 8, GROUP.static);
      const seated = !!level && sunk(this.ctx.physics);
      if (seated) b.underground = true;
      else if (cellar || (!!inside && !level && standsBelow(this.ctx.physics, b)) || (inside && !level && y < terrain + 3 && besideRim(this.ctx.physics, b, inside, this.ctx.geo))) b.underground = true;
      else if (b.underground && y > terrain + 0.05) b.underground = false;
    }
    this.buriedFor = b.buried ? this.buriedFor + 1 / 60 : 0;
    const lost = !finite
      || this.buriedFor > 0.5
      || (!!level && y < level.floorY - (level.sunk ?? 0) - 1)
      || (!b.underground && y < terrain - 1.5)
      || (!b.grounded && (this.airTime > 8 || (y < this.safe.y - 6 && (b.underground || this.indoors) && !b.floorAt(x, y, z, 80))));
    if (!lost) return;
    this.buriedFor = 0;
    refreshQueries(this.ctx.physics);
    const home = this.inHome(this.safe, 0);
    const f = !home && level && !this.ctx.services.homes?.current ? this.ctx.services.interiors.freeSpot([this.safe.x, this.safe.z]) : null;
    const s = f ? { x: f.at[0], y: f.y, z: f.at[1] } : this.safe;
    const byHeight = this.indoors || b.underground || s.y > this.where.groundY(s.x, s.z) + 1;
    const spot = home ?? (this.indoors ? this.where.atHeight(s.x, s.y, s.z) : byHeight ? this.where.guarded(s.x, s.y, s.z, true, 'outdoor', () => this.where.atHeight(s.x, s.y, s.z)) : this.where.outdoor(s.x, s.z));
    this.put(spot, this.yaw);
  }

  private play(a: Anim, speed?: number) {
    if (speed === undefined && a === this.anim) return;
    this.anim = a;
    this.character.play(a, speed);
  }

  private animate(dt: number) {
    if (this.wipes?.active) return;
    if (this.carryOn > 0 && this.stagger && !this.dead && this.bumps.show()) { this.anim = null; return; }
    if (this.dive?.show(dt)) { this.anim = null; this.landing = -1; return; }
    if (this.dead || this.knocked > 0) { this.landing = -1; return this.play('down'); }
    if (this.locked || this.act.playing) return;
    if (this.crawl?.show(dt)) { this.anim = null; return; }
    if (this.showMove()) return;
    if (this.agility?.show(dt)) { this.anim = null; this.landing = -1; return; }
    if (this.swing >= 0 || this.flinch > 0) this.landing = -1;
    if (this.swing >= 0) return;
    if (this.flinch > 0) return this.play('hit');
    if (this.wading?.depth > 0 && (this.body.grounded || (!this.jumped && this.airTime <= 0.22))) {
      const swim = this.wading.pose(this.legs.pace, this.active && this.wishSpeed > 0, this.body.feet, dt);
      if (swim) { this.landing = -1; return this.play(swim, this.legs.pace); }
    }
    if (this.landing >= 0) {
      this.landing += dt;
      if (this.landing < this.landTime && !(this.wishSpeed && this.landing > 0.06) && this.body.grounded) return this.play('jump_land');
      this.landing = -1;
    } else if (this.stun > 0 && !this.landTime) return this.play('hit');
    const b = this.body, L = this.legs;
    if (this.jumps.poses && this.jumps.flying) { this.anim = this.jumped ? 'jump' : 'fall'; return this.character.play(this.anim); }
    if (!this.jumps.poses && !b.grounded && (this.jumped || this.airTime > 0.22)) {
      L.striding = false;
      return this.play(L.air(this.jumped, this.airTime, b.vel.y, 0.6, FALL));
    }
    if (this.jumps.rooted && this.jumps.poses) return;
    if (!L.ground(!this.active ? 0 : Math.min(this.tap?.legs(Infinity) ?? Infinity, this.stairLimit?.cap ?? Infinity, this.rooms?.busy ? this.rooms.legs(this.wishSpeed) : this.wishSpeed), dt, this.gait.quick)) return this.play(this.exhausted ? this.winded : 'idle');
    this.play(L.name, L.speed);
  }

  private showMove() {
    if (this.bail) return this.bail.rolling;
    if (this.carryOn > 0) return this.fitted;
    const m = this.climber.move;
    if (!m) return false;
    this.striding = false;
    if (this.fitted) return true;
    this.play(m.kind === 'vault' || this.climber.k < 0.55 ? 'jump' : this.landTime ? 'jump_land' : 'idle');
    return true;
  }

  lateUpdate(dt: number) {
    const v = this.vehicle;
    let target = this.view;
    if (v) {
      this.follow(v);
      this.view.copy(this.position);
      if (this.doors.seq) {
        if (!this.doors.update(dt, Math.abs(this.ctx.input.axis('back', 'forward')) > 0.1)) this.endMount();
      } else if (this.busWalk?.on) this.busWalk.aboard(dt);
      else if (this.mount) this.stepping(this.mount, dt);
      else if (this.seat === 'drive') this.doors.watch(v);
    } else {
      const a = this.moving ? 1 : clamp(this.ctx.physics.alpha, 0, 1);
      this.view.lerpVectors(this.prev, this.position, a);
      this.drawnYaw = this.steppedYaw === this.yaw ? this.prevYaw + wrapAngle(this.yaw - this.prevYaw) * a : this.yaw;
      this.stepOffset = this.steps.update(this.view.y, Math.hypot(this.velocity.x, this.velocity.z), this.body.grounded, dt) - this.wading.draw(this.view.y, dt);
      const o = this.character.object;
      if (this.locked) notePose(o);
      const alighting = (!!this.doors.seq && this.alighting(dt)) || (!!this.busWalk?.on && this.busWalk.off(dt));
      if (!alighting && (!this.mount || !this.stepping(this.mount, dt))) {
        this.jumps.show(this.view, (1 - a) / 60);
        this.tap.step(this.wishSpeed, Math.hypot(this.velocity.x, this.velocity.z), this.active && !this.ctx.input.usingPad && this.body.grounded && this.swing < 0 && !this.cam.outdoorView.step.going, dt, this.character);
        this.animate(dt);
        this.agility?.late(dt);
        o.position.set(this.view.x, this.view.y + this.stepOffset, this.view.z);
        o.rotation.set(0, this.drawnYaw, 0);
        this.dive?.place();
        this.doors.catchUp(dt);
        this.crawl?.place();
      }
      const wish = !alighting && !this.mount && this.active && !this.lent?.driver && !this.wading.under ? this.wishSpeed : null;
      this.character.steer?.(wish, wish ? this.gait.ahead(this.drawnYaw, this.wishX, this.wishZ) : 0);
      if (!alighting) { target = carried(this, dt, this.view); this.character.update(dt); }
    }

    let heading = this.yaw;
    if (v && this.seat === 'drive' && v.speed > 6) heading += clamp(wrapAngle(yawFromDir(this.velocity.x, this.velocity.z) - this.yaw), -0.8, 0.8) * 0.4;
    this.cam.update(dt, {
      mode: this.camMode, target: this.wipes?.view(dt) ?? target, yaw: v ? heading : this.drawnYaw,
      speed: Math.hypot(this.velocity.x, this.velocity.z), sprinting: this.sprinting,
      grounded: this.body.grounded || !!this.climber.move || this.wipes?.active, indoors: this.indoors, dead: this.dead, vehicle: v,
      lookX: this.lookX, lookY: this.lookY, strafe: this.strafe, assist: !this.usedMouse, drift: this.ctx.input.usingPad,
    });
    this.lookX = this.lookY = 0;
    const hide = !v && this.cam.hides;
    if (!v && hide !== this.hidden) { this.hidden = hide; this.character.object.visible = !hide; }
  }
}
