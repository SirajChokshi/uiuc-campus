import { handBack, hidesBehind, keptYaw, lookBackOf } from './keys-camera/index.ts';
import { BAND_TOWER, isBandTower } from '../../core/band-tower-id.ts';
import { towerCrosses, towerView } from '../../core/band-tower-view.ts';
import { TowerBoom } from './camrig/tower-boom.ts';
import { RAIL_GUARD } from '../../core/rail-guard.ts';
import * as THREE from 'three/webgpu';
import { CabCam } from './entry-jackfeel/cabcam.ts';
import { Glide } from './ntransit/alight.ts';
import { HoodGlide } from './entry-eyes/hood.ts';
import { wrapAngle } from '../../core/geo.ts';
import { GROUP, RAPIER, type V3 } from '../../core/physics.ts';
import { Pressed } from './ncam/pressed.ts';
import type { Ctx } from '../../core/types.ts';
import { comfort } from './nsave/calm.ts';
import { CrashView } from './ncam/crashview.ts';
import type { Vehicle } from '../vehicles/api.ts';
import type { CameraShot, CameraShotOptions, FocusOptions, FocusTarget } from './api.ts';
import { Lively } from './nchase/lively.ts';
import { memberOf, type Body } from './body.ts';
import { OutdoorView } from './camrig/outdoor.ts';
import { Linger } from './nchase/linger.ts';
import { IndoorCam } from './indoorcam/index.ts';
import { Head } from './nchase/head.ts';
import { onComingIn } from '../../core/entry-ahead.ts';
import { Boom, hullHit, type Hull } from './camrig/boom.ts';
import { Embark } from './ntransit/embark.ts';
import { swingsRound } from './entry-seats/busgait.ts';
import { Chase, type Drive } from './camrig/chase.ts';
import { arcProbe } from './nchase/arc.ts';
import { CabinRide } from './ntransit/cabin.ts';
import { Accents, Director } from './camrig/direct.ts';
import { DriftView } from './ncam/driftview.ts';
import { Focus } from './camrig/focus.ts';
import { Duck } from './move-popin/duck.ts';
import { clearTail } from './move-popin/tail.ts';
import { overhead } from './ncam/roof.ts';
import { FootRig, Lift, type Walk } from './camrig/foot.ts';
import { Level } from './camrig/level.ts';
import { glideView } from './ncam/carryview.ts';
import { Around } from './nchase/around.ts';
import { HopView } from './jumpb/view.ts';
import { Early } from './nchase/early.ts';
import { Look } from './camrig/look.ts';
import { HoldKey, lookBackHint, mount } from './camrig/onboard.ts';
import { around, ComeAround } from './ninput/comearound.ts';
import { clamp, damp, ease, lerp, ramp, Spring, wander } from './camrig/math.ts';
import { SkateFrame } from './camrig/skate.ts';
import { FightFrame } from './melee/frame.ts';
import { wanted } from './move-steady/wanted.ts';
import { DOWNMOST } from './firstperson/foot.ts';
import { eyesOf } from './firstperson/index.ts';

export type CamMode = 'foot' | 'drive' | 'ride';

export interface CamInput {
  mode: CamMode;
  target: THREE.Vector3;
  yaw: number;
  speed: number;
  sprinting: boolean;
  grounded: boolean;
  indoors: boolean;
  dead: boolean;
  vehicle: Vehicle | null;
  lookX: number;
  lookY: number;
  strafe: number;
  assist: boolean;
  drift: boolean;
}

const HALL = [3.4, 5.2, 2.3];
const REST = 0.13;
const HEADROOM = 1.92;
const INDOOR = [2.3, 3.1, 1.6];
const RIDE = [1, 1.5, 0.7];
const RIDE_SIDE = [0.55, 0.35, 1.1];
const soft = (v: number, knee: number, most: number) => {
  const a = Math.abs(v) - knee, r = most - knee;
  return a <= 0 ? v : Math.sign(v) * (knee + r * Math.tanh(a / r));
};
const ONBOARD = 3;
const HINTED = 'player.lookBackHint';
const ZERO = { x: 0, y: 0, z: 0 };
const UP = { x: 0, y: 1, z: 0 }, DOWN = { x: 0, y: -1, z: 0 };

export class CameraRig {
  yaw = 0;
  pitch = REST;
  reach = 3;
  close = false;
  private indoorCam?: IndoorCam;
  private ctx: Ctx;
  private body: Body;
  private zoom: Record<CamMode, number> = { foot: 0, drive: 0, ride: 0 };
  readonly input = new Look();
  private lift = new Lift();
  private level = new Level();
  private hopView = new HopView();
  private glide = new Glide();
  private squeeze = new Spring();
  private slide = new Spring();
  private dist = new Spring();
  private fov = new Spring();
  private follow = new Spring();
  private open = new Spring();
  private chase = new Chase();
  private survey?: ReturnType<typeof arcProbe>;
  readonly cabin: CabinRide;
  private foot = new FootRig();
  private lively?: Lively;
  private boom = new Boom();
  private early = new Early();
  readonly outdoorView: OutdoorView;
  private key = new HoldKey();
  private view = 0;
  private rear = 0;
  private driftView = new DriftView();
  private driven = 0;
  private axle = -1.4;
  private head = new Head();
  private duck?: Duck;
  private tiltX = 0;
  private euler = new THREE.Euler(0, 0, 0, 'YXZ');
  private shoulder = 0;
  private lookYaw = 0;
  private lookPitch = 0;
  private idle = 10;
  private trauma = 0;
  private snapNext = true;
  private blend = 1;
  private blendTime = 0.8;
  private around = new Around();
  private cabCam: CabCam;
  private fromPos = new THREE.Vector3();
  private fromRot = new THREE.Quaternion();
  private quat = new THREE.Quaternion();
  private fromFov = 58;
  private linger?: Linger;
  private hood?: HoodGlide;
  private fromAnchor = new THREE.Vector3();
  private anchor = new THREE.Vector3();
  private grade = 0;
  private side = 0;
  private over = 0;
  private hull = new THREE.Vector3();
  private crashView?: CrashView;
  private flip = false;
  private indoors = false;
  private unflip = 0;
  private turnRate = 0;
  private pressed = new Pressed();
  private hop = false;
  private drive: Drive = { kind: 'sedan', length: 4.8, height: 1.5, yaw: 0, speed: 0, vx: 0, vy: 0, vz: 0, boosting: false };
  private walk: Walk = { zoom: 0, vy: 0, sprinting: false, grounded: true, dead: false };
  private subject: Vehicle | null = null;
  private ball = new RAPIER.Ball(0.22);
  private small = new RAPIER.Ball(0.12);
  private pin = new RAPIER.Ball(0.04);
  private line = new THREE.Vector3();
  private dir = new THREE.Vector3();
  private origin = new THREE.Vector3();
  private goal = new THREE.Vector3();
  private look = new THREE.Vector3();
  private lastTarget = new THREE.Vector3();

  private focus: Focus;
  private cutAt = -1;
  private recenter = false;
  private driving = false;
  private alighting: Vehicle | null = null;
  private crowd = 0;
  readonly comeAround = new ComeAround();
  readonly director = new Director();
  readonly fight = new FightFrame();
  readonly accents = new Accents();
  private seenShot = 0;
  private shotFrom = new THREE.Vector3();
  private shotRot = new THREE.Quaternion();
  private lastShot = new THREE.Vector3();
  private lastRot = new THREE.Quaternion();
  private fromShotFov = 0;
  private lastShotFov = 0;
  private shotFov = 0;
  private shelter = new Spring();
  private rider = new Spring();
  private embark = new Embark();
  private m4 = new THREE.Matrix4();
  private drift = 0;
  private returning = 0;
  private skate = new SkateFrame();

  constructor(ctx: Ctx, body: Body) {
    this.ctx = ctx; this.body = body; this.foot = new FootRig(ctx); this.outdoorView = new OutdoorView(ctx, body, this.blocks, this.ahead); this.dist.set(3.6); this.fov.set(58);
    this.focus = new Focus((x, y, z) => body.floorAt(x, y + 0.6, z, 1.2, GROUP.ground | GROUP.static)?.y
      ?? ctx.services.world?.groundY(x, z, y) ?? ctx.geo.height(x, z));
    this.cabin = new CabinRide(ctx); this.cabCam = new CabCam(ctx, (a, d, l, o) => this.clear(a, d, l, o, true));
    onComingIn(ctx, (c) => !this.indoors && (this.indoorCam ??= new IndoorCam(this.ctx, this.body)).ahead(c));
    ctx.events.on('activity:end', () => { if (this.focus.active) this.focusOn(null); if (this.director.active) this.director.end(); });
    ctx.events.on('player:respawn', () => { if (this.ctx.time - this.cutAt < 2 && !this.subject) this.snap(this.yaw); });
    ctx.events.on('player:attack', () => this.foot.brawling());
    ctx.events.on('vehicle:crash', (e) => {
      if (this.subject && this.driving && (e.vehicle === this.subject || e.other === this.subject)) this.chase.jolt(e.force || 5);
    });
  }

  focusOn(target: FocusTarget | null, opts?: FocusOptions) {
    const was = this.focus.active;
    this.focus.set(target, opts);
    if (was && !this.focus.active) this.recenter = true;
  }
  get focused() { return this.focus.active; }

  shot(s: CameraShot | null, opts?: CameraShotOptions) { this.director.set(s, opts); }
  get hides() { return this.director.weight > 0.5 ? false : hidesBehind(this, eyesOf(this).hides || (this.indoorCam?.hides ?? (this.outdoorView.on ? Math.min(this.reach, this.towerReach) < 0.4 : this.close || Math.min(this.reach, this.towerReach) < 0.8))); }

  get spacious() { return this.open.x; }

  get firstPerson() { return eyesOf(this).first; }

  cycle(mode: CamMode) {
    if (mode === 'foot' && eyesOf(this).cycle()) return;
    if (mode === 'drive') this.key.press();
    else if (mode === 'foot' && this.indoors && this.indoorCam) this.indoorCam.toggle();
    else if (mode === 'ride') this.zoom.ride = this.cabin.cycle(this.zoom.ride);
    else this.zoom[mode] = (this.zoom[mode] + 1) % 3;
  }
  shake(a: number) {
    if (!comfort.shake) return;
    if (this.driving && a < (this.chase.calmView ? 0.25 : 0.15)) return;
    this.trauma = clamp(Math.max(this.trauma, a), 0, 1);
  }
  land(strength: number) { if (strength > 2.2) this.shake(clamp((strength - 2.2) * 0.15, 0, 0.35)); }

  private reset(yaw: number) {
    this.yaw = this.follow.set(yaw);
    this.pitch = REST;
    this.lookYaw = this.lookPitch = this.turnRate = this.unflip = this.drift = this.returning = 0;
    this.chase.reset(yaw); this.key.cancel(); handBack(this, true); this.foot.reset(); this.boom.reset(); this.towerBoom.reset(); this.outdoorView.reset(); this.skate.reset(); this.fight.reset();
    this.snapNext = true;
  }

  snap(yaw: number) {
    if (!this.focus.fresh || this.ctx.time !== this.cutAt) this.focus.cut();
    if (!this.director.fresh || this.ctx.time !== this.cutAt) this.director.cut();
    this.accents.clear();
    this.cutAt = this.ctx.time;
    this.input.reset();
    this.recenter = false; this.alighting = null;
    this.reset(yaw); this.blend = 1;
  }

  carry(to: THREE.Vector3, turn: number) {
    if (this.snapNext || !this.indoors || !this.indoorCam) { this.snap(this.yaw + turn); return; }
    const d = this.line.subVectors(to, this.lastTarget).clone(), spin = this.quat.setFromAxisAngle(this.dir.set(0, 1, 0), turn), cam = this.ctx.camera;
    this.focus.cut(); this.director.cut();
    this.yaw = wrapAngle(this.yaw + turn); this.follow.set(this.yaw); this.blend = 1;
    this.lift.set(this.lift.x + d.y); this.hopView.update(this.goal.y + d.y, true, 0, true);
    this.indoorCam.carry(d, turn);
    cam.position.sub(this.lastTarget).applyQuaternion(spin).add(to); cam.quaternion.premultiply(spin);
    this.indoorCam.settle(to); cam.updateMatrixWorld();
    this.origin.add(d); this.goal.add(d); this.lastTarget.copy(to);
  }

  transition(yaw: number, seconds = 0.8) {
    yaw = keptYaw(this, yaw);
    const cam = this.ctx.camera, was = this.yaw;
    if (this.blend >= 1) this.anchor.copy(this.origin);
    this.fromPos.copy(cam.position).sub(this.anchor);
    this.fromAnchor.copy(this.anchor);
    this.fromRot.copy(cam.quaternion);
    this.fromFov = cam.fov;
    this.alighting = this.subject;
    this.focus.cut(); this.recenter = false;
    this.reset(yaw);
    this.idle = 10;
    this.blend = 0;
    this.blendTime = seconds + clamp(Math.abs(wrapAngle(yaw - was)) - 1, 0, 2) * 0.15;
  }

  private blocks = (c: RAPIER.Collider) => {
    const t = c.shapeType(), S = RAPIER.ShapeType;
    const tag = this.ctx.physics.tagOf(c), kind = tag?.kind;
    if (kind === 'vehicle') { const o = tag?.ref as Vehicle | undefined; if (o && o !== this.subject && Math.abs(o.speed) > 6 && o.size.z < 7) return false; }
    if (kind === RAIL_GUARD || isBandTower(tag?.id)) return false;
    if (kind === 'building' || kind === 'landmark' || kind === 'interior') return true;
    if (t === S.Cylinder || t === S.Capsule) return c.radius() > 0.45;
    if (t === S.Ball) return c.radius() > 0.8;
    if (t === S.Cuboid || t === S.RoundCuboid) {
      const h = c.halfExtents();
      if (h && Math.max(h.x, h.z) < 0.4) return false;
      if (h && h.y < 0.45 && Math.max(h.x, h.z) < 2) return !this.subject && overhead(h, c, this.lastTarget.y);
    }
    return true;
  };
  private riding: Vehicle | null = null;
  private blocksRide = (c: RAPIER.Collider) => {
    if (!this.blocks(c)) return false;
    const v = this.riding!, tag = this.ctx.physics.tagOf(c);
    if (tag?.ref === v || (tag?.kind === 'vehicle' && tag.id === String(v.id))) return false;
    if (memberOf(c, GROUP.vehicle)) {
      const p = c.translation();
      if (Math.hypot(p.x - v.position.x, p.z - v.position.z) < Math.max(v.size.x, v.size.z) * 0.5) return false;
    }
    return true;
  };

  private clear(from: V3, dir: V3, dist: number, v: Vehicle | null, thin = false) {
    if (this.indoors) return this.body.sweep(from, dir, dist, this.small, GROUP.ground | GROUP.static | GROUP.prop);
    this.riding = v;
    const ex = v?.body?.isValid() ? v.body : undefined;
    const room = this.body.sweep(from, dir, dist, thin ? this.small : this.ball, GROUP.ground | GROUP.static | GROUP.vehicle, ex, v ? this.blocksRide : this.blocks);
    return v ? this.towerRoom(from, dir, room) : room;
  }

  private towerAt: number[] | null | undefined;
  private towerBoom = new TowerBoom();
  private towerReach = Infinity;
  private tower() {
    if (this.towerAt === undefined) {
      const b = this.ctx.geo.buildings?.get(BAND_TOWER), ring = b?.polygon[0];
      this.towerAt = b && ring?.length ? [(Math.min(...ring.map((p) => p[0])) + Math.max(...ring.map((p) => p[0]))) / 2, b.baseY, (Math.min(...ring.map((p) => p[1])) + Math.max(...ring.map((p) => p[1]))) / 2] : null;
    }
    return this.towerAt;
  }
  private towerRoom(from: V3, dir: V3, dist: number) {
    const o = this.tower();
    return o ? towerView([from.x - o[0], from.y - o[1], from.z - o[2]], [dir.x, dir.y, dir.z], dist) : dist;
  }

  private towerSight(cam: THREE.Vector3, feet: V3) {
    const x = feet.x, y = feet.y + 1.5, z = feet.z, d = this.line.set(cam.x - x, cam.y - y, cam.z - z).length();
    if (d <= 0.05) return false;
    this.line.divideScalar(d);
    const room = this.towerRoom({ x, y, z }, this.line, d);
    if (room >= d - 1e-3) return false;
    cam.set(x, y, z).addScaledVector(this.line, room);
    return true;
  }

  private free = (from: V3, dir: V3, dist: number) => this.clear(from, dir, dist, this.subject);
  private still = (from: V3, dir: V3, dist: number) => this.body.sweep(from, dir, dist, this.ball, GROUP.ground | GROUP.static | GROUP.vehicle, this.subject?.body?.isValid() ? this.subject.body : undefined, this.stands);
  private stands = (c: RAPIER.Collider) => { const o = this.ctx.physics.tagOf(c)?.ref as Vehicle | undefined; this.riding = this.subject; return this.blocksRide(c) && !(o?.size && Math.abs(o.speed) > 1); };
  private ahead = (from: V3, dir: V3, dist: number) => this.clear(from, dir, dist, this.subject, true);

  private hulls: Hull[] = [];
  private hullCount = 0;
  private seen = (from: V3, dir: V3, dist: number) => {
    let d = this.free(from, dir, dist);
    for (let i = 0; i < this.hullCount; i++) d = hullHit(this.hulls[i], from, dir, d);
    return d;
  };
  private gather(at: V3) {
    this.hullCount = 0;
    const near = this.ctx.services.vehicles?.near(at.x, at.z, 8);
    if (!near) return;
    for (const o of near) {
      if (o.size.y < 1.6 || o.size.z < 2.8 || o.size.z > 7 || Math.abs(o.speed) > 3 || Math.abs(o.position.y - at.y) > 1.5) continue;
      const b = (this.hulls[this.hullCount++] ??= { x: 0, y: 0, z: 0, yaw: 0, hw: 0, hl: 0, h: 0 });
      b.x = o.position.x; b.y = o.position.y; b.z = o.position.z; b.yaw = o.yaw;
      b.hw = o.size.x * 0.45; b.hl = o.size.z * 0.36; b.h = o.size.y;
    }
  }

  private openView(at: V3, from: Vehicle) {
    this.line.set(at.x, at.y + 1.5, at.z);
    const room = (yaw: number) => this.free(this.line, this.boom.aim(this.dir, yaw, REST), 3);
    if (room(this.yaw) > 1.6) return this.yaw;
    let best = this.yaw, score = -Infinity;
    for (const to of [from.yaw, from.yaw + Math.PI]) {
      for (let i = 1; i <= 6; i++) {
        const turn = wrapAngle(to - this.yaw) * (i / 6), yaw = wrapAngle(this.yaw + turn), r = room(yaw), sc = r - Math.abs(turn) * 0.5;
        if (sc > score) { score = sc; best = yaw; }
        if (r > 2.6) break;
      }
    }
    return best;
  }

  private clearance(v: Vehicle, p: THREE.Vector3) {
    if (v.size.z < 7) return 0;
    const rear = v.articulated ? v.object.children.find((o) => o.name === 'body_rear') : undefined;
    const a = this.overSection(v, v.object, p, -v.size.z / 2, rear ? 1 : v.size.z / 2);
    return rear ? Math.max(a, this.overSection(v, rear, p, -1, v.size.z / 2)) : a;
  }
  private overSection(v: Vehicle, o: THREE.Object3D, p: THREE.Vector3, lo: number, hi: number) {
    const l = o.worldToLocal(this.hull.copy(p));
    const gap = Math.max(Math.abs(l.x) - v.size.x / 2, lo - l.z, l.z - hi) - 0.4;
    const k = clamp(1 - gap / 4, 0, 1);
    return Math.max(0, v.size.y + 1 - l.y) * k * k * (3 - 2 * k);
  }

  private cornered(room: number) {
    if (room < 1) return false;
    const a = this.look.set(this.goal.x, this.origin.y, this.goal.z);
    const line = this.line.copy(this.dir).multiplyScalar(room).add(this.origin).sub(a), l = line.length();
    return this.body.sweep(a, line.divideScalar(l), l, this.pin, this.indoors ? GROUP.static | GROUP.prop : GROUP.static, undefined, this.indoors ? undefined : this.blocks) < l;
  }

  private roomier(at: THREE.Vector3, yaw: number) {
    this.origin.set(at.x, at.y + 1.5, at.z);
    let best = yaw, score = -Infinity;
    for (const o of [0, 0.3, -0.3, 0.6, -0.6]) {
      this.dir.set(Math.sin(yaw + o), 0, Math.cos(yaw + o));
      const room = this.clear(this.origin, this.dir, INDOOR[this.zoom.foot], null);
      if (o === 0 && room > 1.6) return yaw;
      if (room - Math.abs(o) > score) { score = room - Math.abs(o); best = wrapAngle(yaw + o); }
    }
    return best;
  }

  private openness() {
    const { interiors, homes } = this.ctx.services, inside = interiors?.inside, floor = interiors?.floor;
    if (!inside || !floor || homes?.current) return 0;
    const r = inside.room && interiors.room(inside.room.id);
    const span = r ? Math.min(r.box.width, r.box.depth) : 0;
    return r ? clamp((span - 4) / 7, 0, 1) * clamp((r.height - 2.4) / 1.2, 0.5, 1) : 0.3;
  }

  private onboard(v: Vehicle, dt: number, back: boolean, cut: boolean) {
    const cam = this.ctx.camera, two = v.kind === 'bike' || v.kind === 'scooter';
    const tx = clamp(this.euler.setFromQuaternion(v.object.quaternion, 'YXZ').x, -0.35, 0.35) * (two ? 0.3 : 0.6);
    this.tiltX += (tx - this.tiltX) * (cut ? 1 : damp(6, dt));
    const p = this.head.seat(clearTail(mount(this.line, v.kind, v.size, v.seat, this.axle, !back), v, back), v, this.drive, this.chase, this.lookYaw, dt, back, cut);
    if (two) p.set(p.x, p.y + (this.origin.y - this.goal.y) * 0.8, p.z).applyAxisAngle(THREE.Object3D.DEFAULT_UP, v.yaw).add(v.position);
    else v.object.localToWorld(p);
    this.origin.set(v.position.x, p.y, v.position.z);
    this.dir.subVectors(p, this.origin);
    const l = this.dir.length();
    cam.position.copy(this.origin).addScaledVector(this.dir.divideScalar(l || 1), l > 0.01 ? this.clear(this.origin, this.dir, l, v, true) : 0);
    this.yaw = wrapAngle(v.yaw + (back ? Math.PI : this.lookYaw));
    cam.quaternion.setFromEuler(this.euler.set(back ? -this.tiltX - 0.06 : this.tiltX - (two ? 0.14 : 0.06) - this.lookPitch * 0.6, this.yaw, 0));
    this.reach = 0;
    return this.head.finish(cam, (two ? 68 : 64) + this.chase.pace * 6);
  }

  private behind(v: Vehicle, dist: number, dt: number, cut: boolean) {
    const cam = this.ctx.camera, yaw = wrapAngle(v.yaw + Math.PI);
    const free = this.clear(this.origin, this.boom.aim(this.dir, yaw, Math.max(0.08, this.chase.pitch + this.grade)), dist, v);
    const l = (this.rear = cut || free < this.rear ? free : Math.min(free, this.rear + 5 * dt));
    cam.position.copy(this.origin).addScaledVector(this.dir, l);
    const up = v.size.z >= 7 ? this.clearance(v, cam.position) : v.size.z > 2.8 ? v.size.y * 0.8 * (1 - ramp(v.size.z / 2 + 0.3, v.size.z / 2 + 1.5, l)) : 0;
    if (up > 0.01) cam.position.y += this.body.sweep(cam.position, this.line.set(0, 1, 0), up, this.small, GROUP.static, undefined, this.blocks);
    const far = 2 + up * 2;
    cam.lookAt(this.look.set(this.origin.x - Math.sin(yaw) * far, this.origin.y, this.origin.z - Math.cos(yaw) * far));
    this.yaw = yaw;
  }

  private sense(v: Vehicle, vel: V3) {
    const d = this.drive, h = v.handling, inp = this.ctx.input;
    d.kind = v.kind; d.length = v.size.z; d.height = v.size.y; d.yaw = v.yaw; d.speed = v.speed;
    d.vx = vel.x; d.vy = vel.y; d.vz = vel.z;
    const live = h && !v.kinematic ? h : undefined;
    const r = this.ctx.services.vehicles?.ride, ride = r && r.vehicle === v ? r : null, two = !!ride || v.kind === 'bike' || v.kind === 'scooter';
    d.drift = two ? undefined : live?.drift;
    d.backing = (v.throttle ?? 0) < -0.1 || inp.axis('back', 'forward') < -0.1;
    d.airborne = !!live?.airborne && !ride?.hopping && live.airTime > (two ? 0.6 : 0.3);
    this.hop = !!ride?.hopping;
    d.fallen = !!ride?.fallen;
    d.full = ride?.kind === 'moped' ? 18 : 0;
    d.boosting = live?.boosting || (two ? (ride?.effort ?? 0) > 0.6 : v.health > 0 && (v.throttle ?? 0) > 0.5 && inp.held('sprint') && !inp.held('jump') && !live);
  }

  private rise(s: CamInput, vy: number, dt: number, snap: boolean) {
    if (!s.indoors && !s.dead) glideView(this.ctx, this.goal, s.target, dt, snap);
    const y = this.goal.y;
    const hop = this.hopView.update(y, s.grounded, dt, snap);
    if (snap) return this.lift.set(y);
    const up = y - s.target.y;
    const floor = !s.grounded && vy < -3 ? this.body.floorAt(s.target.x, s.target.y + 0.3, s.target.z, 6) : null;
    this.lift.close = this.skate.weight;
    const eased = this.lift.update(y, s.grounded, dt, floor ? floor.y + up : -Infinity);
    let off = soft(eased + hop * (1 - this.skate.weight) - y, 1.1, 1.5);
    const tower = this.tower(), near = tower ? TowerBoom.weight(s.target, tower) : 0;
    if (near > 0) off = lerp(off, soft(off, 0.1, 0.2), near);
    if (off > 0) off = soft(off, 0.8, 1.1);
    const inner = clamp(off, -0.6, 0.2);
    if (off !== inner) {
      this.line.set(this.goal.x, y + inner, this.goal.z);
      off = inner + Math.sign(off) * this.clear(this.line, off > 0 ? UP : DOWN, Math.abs(off - inner), null, true);
    }
    this.outdoorView.fallen.frame(this.goal, s.target, this.pitch, dt, !s.indoors && !s.dead && !this.skate.weight && !this.focus.active && !this.director.active, snap);
    return y + off;
  }

  private direct(fov: number, looked: number, dead: boolean, dt: number) {
    fov = eyesOf(this).end(fov);
    const D = this.director, cam = this.ctx.camera;
    if (!D.showing) return fov;
    D.update(dt, looked, dead);
    if (!D.showing) return fov;
    if (this.seenShot !== D.serial) { this.seenShot = D.serial; this.shotFrom.copy(this.lastShot); this.shotRot.copy(this.lastRot); this.fromShotFov = this.lastShotFov; }
    const at = this.line.copy(D.at), eye = this.dir.copy(D.eye).sub(at), l = Math.max(1e-3, eye.length());
    eye.divideScalar(l);
    const reach = D.collide ? this.towerRoom(at, eye, this.clear(at, eye, l, this.subject, true)) : l;
    this.quat.setFromRotationMatrix(this.m4.lookAt(eye.multiplyScalar(reach).add(at), at, THREE.Object3D.DEFAULT_UP));
    this.shotFov = D.fov || fov;
    if (D.cross < 1) {
      const e = ease(D.cross);
      eye.lerpVectors(this.shotFrom, eye, e); this.quat.slerpQuaternions(this.shotRot, this.quat, e); this.shotFov = lerp(this.fromShotFov, this.shotFov, e);
    }
    this.lastShot.copy(eye); this.lastRot.copy(this.quat); this.lastShotFov = this.shotFov;
    cam.position.lerp(eye, D.weight);
    cam.quaternion.slerp(this.quat, D.weight);
    return lerp(fov, this.shotFov, D.weight);
  }

  lead?: ((dt: number, s: CamInput) => void) | null;

  update(dt: number, s: CamInput) {
    handBack(this);
    this.lead?.(dt, s);
    if (this.cabin.follow(s.mode === 'ride' ? s.vehicle : null, dt)) {
      const cam = this.ctx.camera;
      if (this.ctx.input.controls) lookBackOf(this).read(s, false);
      let fov = this.cabin.frame(cam, s.lookX, s.lookY);
      if (this.ctx.input.controls) lookBackOf(this).cabin(s);
      this.yaw = this.cabin.heading; this.subject = s.vehicle; this.driving = this.snapNext = false; this.blend = 1; this.alighting = null; this.trauma = 0;
      this.lastTarget.copy(s.target); this.origin.copy(cam.position); this.anchor.copy(cam.position);
      fov = this.direct(fov, Math.abs(s.lookX) + Math.abs(s.lookY), s.dead, dt);
      if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
      cam.updateMatrixWorld();
      return;
    }
    if (this.cabin.left) this.snap(s.vehicle ? s.yaw : this.yaw);
    if (s.vehicle && !this.snapNext && this.lastTarget.distanceToSquared(s.target) > 400) this.snap(s.yaw);
    const cam = this.ctx.camera, snap = this.snapNext, v = s.vehicle;
    this.snapNext = false;
    if (snap) this.lastTarget.copy(s.target);
    else if (this.blend < 1) this.fromAnchor.add(this.line.subVectors(s.target, this.lastTarget));
    const k = (rate: number) => (snap ? 1 : damp(rate, dt));
    const go = (sp: Spring, x: number, time: number) => (snap ? sp.set(x) : sp.to(x, time, dt));
    const looking = Math.abs(s.lookX) + Math.abs(s.lookY) > 1e-5;
    this.idle = looking ? 0 : this.idle + dt;
    if (s.indoors && !v && !this.indoors) (this.indoorCam ??= new IndoorCam(this.ctx, this.body)).watch(this.lastTarget, this.yaw);
    this.indoors = s.indoors && !v;
    const focus = this.focus;
    if (focus.update(dt, Math.abs(s.lookX) + Math.abs(s.lookY), s.dead)) this.recenter = !looking;
    if (focus.active) this.idle = 0;

    this.subject = v;
    if (this.alighting && !v && this.blend === 0 && this.glide.begin(this.alighting, this.fromAnchor, cam)) this.blend = 1;
    if (this.alighting) { if (!v && !s.indoors && !s.dead) this.yaw = this.openView(s.target, this.alighting); this.alighting = null; }
    if (this.cabCam.due && !v && this.blend === 0 && !s.indoors && !s.dead) this.yaw = this.cabCam.heading(this.yaw, s.target);
    const driving = (this.driving = !!v && s.mode === 'drive'), outdoor = !v && !s.indoors;
    const inp = this.ctx.input;
    if (inp.controls ? lookBackOf(this).read(s, driving) : this.key.update(dt, inp.held('camera'), !driving || inp.blocked)) this.zoom.drive = eyesOf(this).nextDrive(this.zoom.drive);
    if (driving && v) {
      if (snap) this.axle = (v.object.getObjectByName('wheel_fl') ?? v.object.getObjectByName('wheel_fr'))?.position.z ?? -v.size.z * 0.3;
      const flags = this.ctx.state.flags;
      if (!flags[HINTED]) {
        if (this.key.looking) flags[HINTED] = true;
        else if (this.ctx.services.player?.mode === 'drive' && (this.driven += dt) > 7) {
          flags[HINTED] = true;
          this.ctx.services.hud?.toast(lookBackHint(inp.usingPad), 6);
        }
      }
    }
    const vel = this.ctx.services.player?.velocity ?? ZERO, chase = this.chase, foot = this.foot;
    if (dt > 0) this.turnRate += (clamp(-s.lookX / dt, -8, 8) - this.turnRate) * damp(15, dt);

    let want: number, fov: number, pitch: number, height: number, shoulder = 0, lead = 0;
    if (s.mode === 'foot' || !v) {
      const eyes = eyesOf(this).begin(s, this.indoors && this.indoorCam!.arrive(s.target, eyesOf(this).choice));
      if (snap && s.indoors && !eyes && this.blend >= 1) this.yaw = this.roomier(s.target, this.yaw);
      this.yaw = wrapAngle(this.yaw - s.lookX);
      const lo = eyes ? -1.1 : s.indoors ? -0.45 : -0.6, hi = eyes ? DOWNMOST : s.indoors ? 0.35 : 1.25;
      if (!snap && (s.indoors || this.indoorCam?.busy) && (this.pitch < lo || this.pitch > hi)) {
        this.pitch += clamp(s.lookY, Math.min(0, lo - this.pitch), Math.max(0, hi - this.pitch));
        this.pitch += (clamp(this.pitch, lo, hi) - this.pitch) * damp(10, dt);
      } else this.pitch = clamp(this.pitch + s.lookY, lo, hi);
      if (s.dead) { this.yaw = wrapAngle(this.yaw + dt * 0.25); this.pitch += ((s.indoors ? 0.3 : 0.55) - this.pitch) * k(1.5); }
      else {
        const drift = s.drift && !eyesOf(this).out && this.idle > 0.6 && s.speed > 1.2 ? -s.strafe * Math.min(s.speed / 5, 1.3) * ramp(0.6, 1.6, this.idle) * (s.indoors ? 0.5 : 1) * (1 - this.fight.weight) : 0;
        this.drift = s.drift && !looking ? this.drift + (drift - this.drift) * damp(drift ? 5 : 10, dt) : 0;
        this.yaw = wrapAngle(this.yaw + this.drift * dt);
        if ((s.assist || s.drift) && this.idle > 2.5 && s.speed > 2) this.pitch += (REST - this.pitch) * damp(0.8, dt);
      }
      this.recenter = false;
      const board = outdoor && !s.dead ? this.ctx.services.skate : undefined, skating = !!board?.riding;
      this.fight.clear = outdoor ? this.free : null;
      this.fight.update(dt, s.target, this.yaw, this.idle, s.assist || s.drift, !v && s.mode === 'foot' && !s.dead && !skating && !focus.active && !wanted(this.ctx), this.ctx.services.player?.melee, looking || this.director.active);
      if (this.fight.turn) this.yaw = wrapAngle(this.yaw + this.fight.turn);
      if (skating || this.skate.weight > 0) {
        if (outdoor) {
          this.skate.update(dt, board, this.yaw, s.yaw, this.idle, !looking && !this.director.active && !focus.active, snap);
          if (this.skate.grip > 0) this.pitch += (REST - this.pitch) * damp(1.5, dt) * this.skate.grip;
          this.yaw = wrapAngle(this.yaw + this.skate.turn);
        } else this.skate.reset();
      }
      const i = this.zoom.foot, open = go(this.open, s.indoors ? this.openness() : 0, 0.8), w = this.walk;
      const shelter = go(this.shelter, s.indoors ? 1 : 0, 0.35);
      w.zoom = i; w.sprinting = s.sprinting && !skating; w.grounded = s.grounded; w.dead = s.dead;
      w.vy = vel.y;
      foot.update(dt, w);
      want = lerp(foot.dist, INDOOR[i] + open * (HALL[i] - INDOOR[i]) * 0.8, shelter) + this.fight.dist;
      if (this.skate.weight > 0) want += i === 2 ? Math.max(0, this.skate.dist) : this.skate.dist;
      if (focus.distance && focus.showing) want += (clamp(focus.distance, 1.6, s.indoors ? 6 : 12) - want) * focus.weight;
      const near = focus.showing && !s.indoors ? (1 - ramp(10, 25, Math.hypot(focus.at.x - s.target.x, focus.at.z - s.target.z))) * focus.weight : 0;
      if (focus.active) {
        const aim = this.goal.set(s.target.x, s.target.y + 1.45, s.target.z), to = focus.bearing(aim), span = Math.hypot(focus.at.x - aim.x, focus.at.z - aim.z);
        const shift = s.indoors ? 0 : (this.side < 0 ? -0.16 : 0.16) * (1 - ramp(10, 25, span));
        if (to !== null) this.yaw = focus.steer(this.yaw, to + Math.atan2(this.side, span + this.reach) + shift, dt);
        this.pitch = focus.lean(this.pitch, clamp(focus.slope(aim, Math.min(want, 4)) + 0.06, s.indoors ? -0.3 : -0.4, s.indoors ? 0.35 : 0.7), dt);
      }
      pitch = this.pitch + ((foot.tilt + this.fight.tilt) * (1 - shelter) + this.skate.tilt) * (1 - focus.weight);
      const squeeze = go(this.squeeze, snap ? 0 : clamp(2 - Math.min(this.reach, this.towerReach), 0, 1), 0.4);
      fov = lerp(foot.fov + this.skate.fov, 64 - open * 4, shelter) + squeeze * 5;
      shoulder = s.dead ? 0 : lerp((i === 2 ? foot.shoulder : foot.shoulder + squeeze * 0.15) + near * 0.45, 0.5 - open * 0.1, shelter) * (1 - this.skate.weight);
      this.goal.set(s.target.x, s.target.y + (s.dead ? 0.7 : foot.pivot - this.skate.drop - this.fight.drop), s.target.z);
      height = this.rise(s, vel.y, dt, snap);
      if (outdoor) want += this.outdoorView.fallen.back(want);
    } else {
      const ride = s.mode === 'ride', len = v.size.z, hgt = v.size.y, sp = Math.abs(v.speed);
      const i = this.zoom[s.mode];
      let follow: number;
      if (ride) {
        this.follow.x = wrapAngle(go(this.follow, this.follow.x + wrapAngle(s.yaw - this.follow.x), 0.8));
        follow = this.follow.x;
      } else {
        this.sense(v, vel);
        if (chase.calmView) (this.survey ??= arcProbe(this.ctx, this.body, chase.arc, this.blocks))(v, s.target, chase.pivot || 1.4, chase.pitch, chase.dist || 6, vel);
        chase.update(dt, this.drive, i === ONBOARD ? 0 : i);
        this.driftView.update(dt, this.drive, chase, focus.showing ? 1 : this.lookYaw, snap);
        follow = chase.heading;
      }
      this.lookYaw = wrapAngle(this.lookYaw - s.lookX);
      if (driving && (this.crashView ??= new CrashView(this.ctx)).live) follow = this.crashView.steer(dt, follow, v, this.drive, chase, this.lookYaw, this.accents, snap, focus.showing || this.director.showing);
      if (looking && !focus.active) this.recenter = false;
      this.lookPitch = clamp(this.lookPitch + s.lookY, this.recenter || focus.active ? -0.3 : -0.12, 0.9);
      const patience = ride ? 4 : 1.5 - ramp(5, 25, sp) * 0.5;
      const back = !focus.active && !this.recenter && this.idle > patience && sp > (ride ? 1 : 2.5);
      this.returning = back ? Math.min(1.5, this.returning + dt) : looking ? 0 : Math.max(0, this.returning - dt * 3);
      if (focus.active) {
        this.recenter = false; chase.home.stop();
        const to = focus.bearing(s.target), aim = this.goal.set(s.target.x, this.origin.y, s.target.z);
        if (to !== null) this.lookYaw = focus.steer(this.lookYaw, to - follow - (ride ? RIDE_SIDE[i] : 0), dt);
        this.lookPitch = focus.lean(this.lookPitch, clamp(focus.slope(aim, this.reach) - (ride ? 0.2 : 0.08), -0.3, 0.8), dt);
      } else if (this.recenter) {
        const r = damp(3, dt);
        this.lookYaw -= this.lookYaw * r; this.lookPitch -= this.lookPitch * r;
        if (Math.abs(this.lookYaw) + Math.abs(this.lookPitch) < 0.01) { this.lookYaw = this.lookPitch = 0; this.recenter = false; }
      } else if (!ride && chase.calmView) {
        const H = chase.home;
        if (looking) H.stop();
        else if (back && !H.going && (this.lookYaw || this.lookPitch)) H.start(this.lookYaw, this.lookPitch);
        if (H.going) { H.step(dt); this.lookYaw = H.outYaw; this.lookPitch = H.outPitch; }
      } else if (this.returning > 0) {
        const r = k(this.returning * (ride ? 1 : 2.8));
        this.lookYaw -= this.lookYaw * r;
        this.lookPitch -= this.lookPitch * r;
      }
      const grade = Math.asin(clamp(this.dir.set(0, 0, -1).applyQuaternion(v.object.getWorldQuaternion(this.quat)).y, -1, 1));
      if (!driving || (chase.air < 0.3 && !this.hop)) this.grade += (clamp(grade, -0.3, 0.3) - this.grade) * k(2);
      if (ride) {
        this.yaw = wrapAngle(follow + this.lookYaw + go(this.rider, RIDE_SIDE[i], 0.4));
        pitch = 0.24 + this.lookPitch;
        want = (3.5 + len * 0.85) * RIDE[i];
        fov = 60 + clamp(sp / (len < 2.8 ? 14 : 36), 0, 1) * 6;
        lead = len * 0.05 * Math.max(0, Math.cos(this.yaw - v.yaw));
        this.goal.set(s.target.x, s.target.y + hgt * 0.7 + 0.4, s.target.z);
      } else {
        this.yaw = wrapAngle(follow + this.lookYaw);
        pitch = chase.pitch + this.lookPitch - this.grade * Math.cos(this.yaw - v.yaw);
        want = chase.dist;
        fov = chase.fov;
        lead = chase.lead * Math.max(0, Math.cos(this.lookYaw));
        this.goal.set(s.target.x, s.target.y + chase.pivot, s.target.z);
        pitch += (this.lively ??= new Lively(this.ctx)).update(dt, v, this.drive, chase, this.lookYaw, 1 - focus.weight, snap);
      }
      if (focus.distance && focus.showing) { want += (clamp(focus.distance, len * 0.5 + 1.5, 30) - want) * focus.weight; }
      height = snap ? this.level.set(this.goal.y) : this.goal.y + clamp(this.level.update(this.goal.y, driving ? chase.air : 0, driving && this.hop, dt) - this.goal.y, -0.8, 0.6);
    }
    if (focus.showing) fov += focus.zoom(s.target);

    const L = driving ? this.lively : undefined, dist = go(this.dist, want, driving ? 0.4 : v ? 0.5 : 0.35) + (L?.reach ?? 0);
    let viewFov = go(this.fov, fov, driving ? 0.4 : 0.5) + (L?.fov ?? 0);

    if (s.drift || this.comeAround.holding) this.yaw = around(this.comeAround, this.ctx, dt, this.yaw, s, this.idle, looking, !snap && !focus.active && !this.director.showing);
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    this.origin.set(this.goal.x, height, this.goal.z);
    const walls = outdoor && !s.dead;
    if (walls && shoulder > 0) shoulder *= this.outdoorView.centre(this.origin, this.yaw, this.pitch, want, dt, snap);
    const towerAt = outdoor ? this.tower() : null;
    if (towerAt) shoulder *= 1 - TowerBoom.weight(s.target, towerAt);
    this.shoulder += ((this.close ? 0 : shoulder) - this.shoulder) * k(6);
    if (this.shoulder > 0.01 || (s.dead && !snap && Math.abs(this.side) > 0.005)) {
      this.dir.set(-fz, 0, fx);
      const span = Math.max(this.shoulder, Math.abs(this.fight.side)) + 0.15;
      const right = this.clear(this.origin, this.dir, span, null, true);
      const left = this.clear(this.origin, this.dir.negate(), span, null, true);
      if (snap) this.flip = false;
      const mine = this.flip ? left : right, other = this.flip ? right : left;
      if (mine < 0.3 && other > mine + 0.2) { this.flip = !this.flip; this.unflip = 0; }
      if (this.flip && outdoor && !s.dead) {
        this.unflip = right >= span - 0.01 && s.speed > 1 ? this.unflip + dt : 0;
        if (this.unflip > 2.5) { this.flip = false; this.unflip = 0; }
      }
      const pad = walls ? 0.15 : 0, side = clamp((this.flip ? -this.shoulder : this.shoulder) * (1 - this.fight.weight) + this.fight.side, Math.min(0, pad - left), Math.max(0, right - pad));
      this.slide.x = this.side;
      const slid = go(this.slide, side, 0.3);
      this.side = clamp(slid, -left, right);
      if (this.side !== slid) this.slide.set(this.side);
      this.origin.addScaledVector(this.dir, -this.side);
    } else { this.side = 0; this.flip = false; }

    let boom = Math.max(pitch, v ? -0.1 : -0.12);
    if (v && driving) boom = (this.duck ??= new Duck()).pitch(dt, this.origin, this.yaw, boom, dist, vel, v.size, this.still, snap);
    if (this.indoors) {
      const floor = this.ctx.services.interiors?.floor?.floorY ?? s.target.y;
      const top = Math.max(floor, s.target.y) + HEADROOM - this.origin.y;
      boom = Math.min(boom, Math.asin(clamp(top / Math.max(dist, 0.5), 0, 1)));
    }
    const tilt = Math.max(0, boom - pitch), len = dist * (1 - tilt * 0.6);
    let room = this.clear(this.origin, this.boom.aim(this.dir, this.yaw, boom), len, v);
    let lift = 0;
    if (outdoor && !s.dead) {
      if (snap || this.boom.due(dt)) this.gather(s.target);
      lift = this.boom.climb(this.line.set(s.target.x, this.goal.y, s.target.z), this.yaw, boom, len, this.hullCount ? this.seen : this.free, dt, snap);
      if (lift > 0) room = this.clear(this.origin, this.boom.aim(this.dir, this.yaw, boom + lift), len, v);
    }
    if (this.side !== 0 && this.cornered(room)) {
      this.side = this.slide.set(this.side * (snap ? 0.5 : Math.exp(-14 * dt)));
      this.origin.x = this.goal.x - fz * this.side;
      this.origin.z = this.goal.z + fx * this.side;
      room = this.clear(this.origin, this.dir, len, v);
    }
    const W = this.outdoorView;
    W.orbit.climb = lift;
    if (walls) this.reach = this.boom.reach = W.place(dt, s, this.goal, height, this.yaw, this.side, boom + lift, len, room, this.reach, this.close, this.turnRate, vel, viewFov, focus.showing || this.director.showing, snap);
    else W.leave();
    const close = walls ? W.closed : !v && !s.dead && room < (this.close ? 1.45 : 1.2);
    const left = this.close && !close;
    this.close = close;
    if (!walls) {
      if (close) room = 0;
      if (left) this.boom.reach = Math.min(room, 1.3);
      this.reach = v ? this.early.follow(this.boom, dt, this.origin, this.yaw, boom, len, room, vel, v.size, this.still, snap, driving && !looking ? chase.left : Infinity) : this.boom.follow(room, room, dt, snap || close, len);
      cam.position.copy(this.origin).addScaledVector(this.dir, this.reach);
    }
    if (!this.body.underground && !s.indoors) {
      cam.position.y = Math.max(cam.position.y, this.ctx.geo.height(cam.position.x, cam.position.z) + 0.25);
    }
    const dodge = W.over(dt, this.reach, v, vel, s.indoors, snap);
    let crowd = 0;
    if (v && driving && v.size.z < 7 && v.size.z > 2.8) {
      const half = v.size.z / 2, flat = Math.hypot(cam.position.x - s.target.x, cam.position.z - s.target.z);
      crowd = (1 - ramp(half + 0.3, half + 2.2, flat)) * ramp(0.2, 1.2, len - this.reach);
    }
    this.crowd = snap || !driving ? crowd : this.crowd + (crowd - this.crowd) * damp(crowd > this.crowd ? 8 : 4, dt);
    if (!crowd && this.crowd < 0.005) this.crowd = 0;
    if (v && this.crowd > 0) {
      const up = Math.max(0, s.target.y + v.size.y + 1.6 - cam.position.y) * this.crowd;
      cam.position.y += this.body.sweep(cam.position, this.line.set(0, 1, 0), up, this.small, GROUP.static, undefined, this.blocks);
    }
    const clear = v ? this.clearance(v, cam.position) : 0;
    this.over = snap || !v ? clear : Math.max(clear, this.over - dt * 4);
    if (this.over > 0.01) cam.position.y += this.body.sweep(cam.position, this.line.set(0, 1, 0), this.over, this.small, GROUP.static, undefined, this.blocks);
    const tower = !this.indoors && !v ? this.tower() : null;
    if (tower) {
      const eased = this.towerBoom.place(cam.position, s.target, vel, tower, dt, snap, this.ahead);
      if (eased >= 0) {
        this.towerReach = eased;
      } else this.towerReach = Infinity;
    } else { this.towerBoom.reset(); this.towerReach = Infinity; }
    this.look.copy(this.origin);
    if (this.towerReach < 1) {
      const k = 1 - this.towerReach;
      this.look.set(lerp(this.look.x, cam.position.x + fx, k), lerp(this.look.y, cam.position.y - boom, k), lerp(this.look.z, cam.position.z + fz, k));
    }
    if (lift > 0 && !close) this.look.y += (cam.position.y - dodge - this.origin.y) * 0.45 * (lift / Math.max(0.05, boom + lift));
    if (v) {
      if (driving) {
        const on = lead + this.crowd * 3;
        this.look.x += fx * on; this.look.z += fz * on;
        this.driftView.aim(this.look, cam.position, ramp(0.6, 0.95, this.reach / Math.max(0.1, len)));
      } else {
        this.look.x -= Math.sin(v.yaw) * lead; this.look.z -= Math.cos(v.yaw) * lead;
      }
      const short = this.over > 0 ? Math.max(0, 6 - Math.hypot(cam.position.x - this.look.x, cam.position.z - this.look.z)) * Math.min(1, this.over) : 0;
      this.look.x += fx * short; this.look.z += fz * short;
    }
    if (this.reach < 0.05 && this.over <= 0) {
      if (lift > 0) this.boom.aim(this.dir, this.yaw, boom);
      this.look.addScaledVector(this.dir, -1);
    } else if (focus.showing && this.over <= 0) {
      const reachAhead = Math.hypot(this.look.x - cam.position.x, this.look.z - cam.position.z);
      const span = Math.max(1, Math.hypot(focus.at.x - cam.position.x, focus.at.z - cam.position.z));
      const y = cam.position.y + clamp((focus.at.y - cam.position.y) / span, -0.8, 0.5) * reachAhead;
      this.look.y += (y - this.look.y) * focus.weight * 0.85;
    }
    cam.lookAt(this.look);
    L?.apply(cam, ramp(0.6, 0.95, this.reach / Math.max(0.1, len)) * (1 - this.crowd), dt);
    viewFov = W.aim(this.yaw, boom, this.reach, focus, viewFov);
    if (tilt > 0) cam.rotateX(close || this.reach < 0.05 ? tilt : tilt * (1 - focus.weight * 0.85));
    if (v && driving) viewFov = this.pressed.frame(cam, s.target, v.size, this.reach, len, viewFov, this.ahead, dt, snap, this.lookPitch, focus.weight);

    let view = 0;
    if (v && driving) {
      const on = this.zoom.drive === ONBOARD && !focus.showing && !this.drive.fallen, back = this.key.looking;
      view = (on ? 1 : 0) + (back ? 2 : 0);
      if (back && inp.controls) lookBackOf(this).note();
      if (on) viewFov = this.onboard(v, dt, back, !(this.view & 1) || snap);
      else if (back) this.behind(v, dist, dt, this.view !== 2 || snap);
      if (back) this.blend = 1;
    }
    this.view = view;
    if (this.crashView?.live) viewFov += this.crashView.apply(cam, dt, driving ? v : null, !!(view & 1), ramp(0.6, 0.95, this.reach / Math.max(0.1, len)));

    if (this.indoors || this.indoorCam?.busy) viewFov = this.indoorCam!.frame(dt, s, this, this.zoom.foot, snap, focus, viewFov);
    if (v && (s.mode === 'ride' || (v.kind === 'bus' && this.blend === 0 && swingsRound(v))) && v.size.z > 7 && this.blend === 0 && this.embark.begin(v, cam, this.fromAnchor, this.fromPos, this.fromRot, this.fromFov, this.blendTime, (a, d, l) => this.body.sweep(a, d, l, this.small, GROUP.ground | GROUP.static, undefined, this.blocks))) this.blend = 1;
    if (this.embark.on) viewFov = this.embark.frame(dt, v, cam, this.origin, viewFov, snap, this.blend < 1);
    if (this.blend === 0 || this.cabCam.on) { viewFov = this.cabCam.frame({ dt, v, driving, cut: snap, gliding: this.blend === 0, look: Math.abs(s.lookX) + Math.abs(s.lookY), taken: view !== 0 || this.indoors || s.dead || this.director.showing, focused: focus.active }, cam, viewFov, this.line.addVectors(this.fromAnchor, this.fromPos), this.fromRot, this.fromFov); if (this.cabCam.on) this.blend = 1; }
    if ((this.hood || this.view === 1) && (this.hood ??= new HoodGlide(this.ctx, this.body, this.blocks)).take(v, this.view, this.blend === 0, snap, s.dead || s.indoors, this.fromAnchor, this.fromPos, this.fromRot, this.fromFov)) this.blend = 1;
    if (this.hood?.on) viewFov = this.hood.frame(dt, cam, v, this.view, viewFov, looking, focus.showing);
    if (tower && this.blend < 1) {
      const eye = [s.target.x - tower[0], s.target.y + 1.5 - tower[1], s.target.z - tower[2]], o = [this.fromAnchor.x - tower[0], this.fromAnchor.y - tower[1], this.fromAnchor.z - tower[2]];
      if (towerCrosses(o, eye) || towerCrosses([o[0] + this.fromPos.x, o[1] + this.fromPos.y, o[2] + this.fromPos.z], eye)) this.blend = 1;
    }
    if (this.blend < 1) {
      this.blend = Math.min(1, this.blend + (this.linger ??= new Linger(this.ctx)).pace(dt, this.blendTime, this.yaw, v, snap, looking, this.fromAnchor, this.fromPos, this.fromRot) / this.blendTime);
      const e = ease(this.blend);
      viewFov = this.fromFov + (viewFov - this.fromFov) * e;
      this.line.subVectors(cam.position, this.origin);
      this.anchor.lerpVectors(this.fromAnchor, this.origin, e);
      const f = this.fromPos, t = this.line, r0 = Math.hypot(f.x, f.z), r1 = Math.hypot(t.x, t.z);
      if (r0 > 0.5 && r1 > 0.5) {
        const a0 = Math.atan2(f.x, f.z), turn = wrapAngle(Math.atan2(t.x, t.z) - a0), a = a0 + turn * e;
        const r = r0 + (r1 - r0) * e + Math.sin(e * Math.PI) * Math.min(1, Math.abs(turn)) * 0.8;
        t.set(Math.sin(a) * r, f.y + (t.y - f.y) * e, Math.cos(a) * r);
      } else t.lerp(f, 1 - e);
      if (v) this.around.steer(v, snap, this.anchor, this.fromAnchor, f, this.origin, this.hull.subVectors(cam.position, this.origin), t, e);
      const l = t.length();
      if (l > 0.05) {
        t.divideScalar(l);
        cam.position.copy(this.anchor).addScaledVector(t, this.indoors ? this.clear(this.anchor, t, l, null) : this.body.sweep(this.anchor, t, l, this.small, GROUP.ground | GROUP.static, undefined, this.blocks));
      } else cam.position.copy(this.anchor);
      this.linger!.swing(cam.quaternion, this.fromRot, e, cam.position);
      if (r0 > 0.8 && r1 > 0.8 && l > 0.8) {
        this.quat.copy(cam.quaternion);
        cam.lookAt(this.anchor);
        cam.quaternion.slerp(this.quat, 1 - Math.sin(e * Math.PI) * 0.6);
      }
    }
    if (this.glide.on) viewFov = this.glide.frame(dt, cam, this.origin, viewFov, this.ahead, snap, !!v || this.blend < 1);
    viewFov = eyesOf(this).frame(dt, s, viewFov, snap);
    if (inp.controls) viewFov = lookBackOf(this).frame(dt, s, viewFov);
    this.lastTarget.copy(s.target);
    viewFov = this.direct(viewFov, Math.abs(s.lookX) + Math.abs(s.lookY), s.dead, dt);
    const A = this.accents;
    if (A.showing) {
      A.update(dt);
      viewFov += A.fov;
      cam.translateX(A.side); cam.translateY(A.up); cam.translateZ(-A.push);
      if (A.nod) cam.rotateX(A.nod);
    }
    if (this.indoors && !v && s.mode === 'foot' && !this.director.showing) this.indoorCam?.keep();

    if (this.trauma > 0) {
      const a = this.trauma * Math.min(1, this.trauma * 2) * (driving ? 0.4 : 1), t = this.ctx.time * 11;
      cam.rotateX(wander(t, 0.4) * 0.02 * a);
      cam.rotateY(wander(t * 1.13, 7) * 0.01 * a);
      this.trauma = Math.max(0, this.trauma - dt * 2.4);
    }
    if (!this.indoors && !v && !this.director.showing) {
      const cut = this.towerSight(cam.position, s.target);
      if ((tower && this.towerBoom.settle(cam.position, s.target, tower)) || cut) cam.lookAt(s.target.x, s.target.y + 1.5, s.target.z);
    }
    if (Math.abs(cam.fov - viewFov) > 0.01) { cam.fov = viewFov; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld();
  }
}
