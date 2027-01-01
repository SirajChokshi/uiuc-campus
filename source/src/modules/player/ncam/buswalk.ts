import * as THREE from 'three/webgpu';
import { wrapAngle, yawFromDir } from '../../../core/geo.ts';
import { GROUP, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Anim, Character } from '../../characters/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Body } from '../body.ts';
import type { CameraRig, CamInput } from '../camera.ts';
import { clamp, damp, ramp } from '../camrig/math.ts';
import { waitsAside } from '../../vehicles/entry-slide/bustheft.ts';
import { walkedAboard, walkingAboard } from '../entry-seats/boarding.ts';
import { BusGait, glide, glideOut, swingIn } from '../entry-seats/busgait.ts';
import { steadyTheft } from '../entry-seats/theftview.ts';
import { AnySide, CREEP, driverPace, HeldSeat, offBody, rounds, roundView, TREAD as STRIDE, wayIn, wayOut, type DriverWay } from '../entry-seats/driverwalk.ts';
import { BusSide, gap, lengthOf, type P2 } from './busway.ts';
import { coverMayWalk } from '../../vehicles/peaceful-cover/wheel.ts';

const TREAD = 2.4, BRISK = 2.4, JOG = 4.3, RUN = 6.5, FASTEST = 8;
const APPROACH = 1.6, PATIENCE = 7;
const HURRY = 1.8;
const DEEP_IN = 1.2, DEEP_OUT = 0.8;
const FARTHEST_OFF = 14;
const CUT = 1.2;

export interface Rider {
  ctx: Ctx; body: Body; cam: CameraRig; character: Character;
  position: THREE.Vector3; view: THREE.Vector3; velocity: THREE.Vector3;
  vehicle: Vehicle | null; yaw: number; faceYaw: number; prevYaw: number;
  dead: boolean; locked: boolean; moving: unknown; settled: boolean;
  knocked: number; carryOn: number; stun: number; jumpBuffer: number; swing: number; anim: Anim | null;
  act?: { playing: boolean }; lent?: { driver: unknown } | null; doors?: { seq: unknown }; mount?: unknown;
  sidestep(p: V3): void;
  busWalk?: BusWalk;
}

export interface Drive {
  other(): V3 | null;
  planned(side: BusSide, path: readonly P2[]): void;
}

interface Walk {
  v: Vehicle; side: BusSide; entering: boolean;
  path: P2[]; marks: number[]; total: number;
  foot: number;
  low: number; far: number;
  d: number; pace: number; top: number; t: number; yaw: number; y: number; stride: number;
  carried: boolean; hurried: boolean; swung: boolean; looked: boolean;
  end: V3;
  driver?: HeldSeat;
  held?: boolean;
  gait?: BusGait;
}

export class BusWalk {
  private p: Rider;
  private w: Walk | null = null;
  private held = false;
  private aim = new THREE.Vector3();
  private at = { x: 0, y: 0, z: 0 };

  private follow = (dt: number, s: CamInput) => this.update(dt, s);

  constructor(p: Rider) { this.p = p; }
  get on() { return !!this.w; }
  steady() { if (this.w) steadyTheft(this.p.cam, this.follow, rounds(this.w.side, this.w.path[0])); }
  uses(v: Vehicle) { return this.w?.v === v; }

  private keys() {
    const i = this.p.ctx.input;
    return !!i?.axis && Math.abs(i.axis('back', 'forward')) + Math.abs(i.axis('left', 'right')) > 0.2;
  }

  private able() {
    const p = this.p;
    return !!p.settled && !p.dead && !p.locked && !p.moving && !p.lent?.driver && !p.cam.director?.active;
  }

  defers(v: Vehicle) { return this.held && this.w?.v === v; }

  board(v: Vehicle, go: () => void, drive?: Drive) {
    if (drive && !coverMayWalk(v)) return;
    const p = this.p, from = p.view.clone(), face = p.yaw, was = this.w;
    let w: Walk | null = null;
    if (!p.vehicle && this.able() && p.knocked <= 0 && p.body.grounded && !p.body.ghost) w = was && !was.entering && was.v === v && (!was.driver || coverMayWalk(v)) ? this.back(was) : drive ? this.drive(v, wayIn(p.body, v, from, drive.other(), p.ctx), face, true) : this.plan(v, from, face, true);
    if (was && w && was.v === v) { this.w = null; p.stun = 0; } else this.end();
    this.w = w; this.held = !!w;
    if (w && drive && !w.d) drive.planned(w.side, w.path);
    try { go(); } finally { this.held = false; }
    if (!w) return;
    if (p.vehicle !== v) { this.w = null; return; }
    if (w.driver && drive) {
      const other = drive.other();
      if (other && !w.d && !p.doors?.seq) w = this.w = this.drive(v, wayIn(p.body, v, from, other, p.ctx), face, true);
      if (w && (p.doors?.seq || p.locked)) w = this.w = null;
      if (!w) { p.cam.transition(v.yaw, 0.8); return; }
      p.mount = null;
      w.driver?.hide(v);
    }
    p.cam.lead = this.follow;
    walkingAboard(v, () => this.end());
    w.gait?.begin(w, p.character.object);
    this.pose(w, 0);
  }

  alight(v: Vehicle, drive?: Drive) {
    const p = this.p, was = this.w;
    this.end();
    if (p.vehicle || !this.able() || p.doors?.seq || (p.mount && !drive)) return;
    const w = drive ? this.driveOut(v, was, drive) : this.plan(v, p.position, p.yaw, false);
    if (!w) return;
    this.w = w;
    p.cam.lead = this.follow;
    p.stun = 0.1;
    if (!w.d) this.frame(w);
    if (drive) glideOut(p.cam, v);
    w.gait?.begin(w, p.character.object);
    const c = p.character, a = w.d ? this.point(w, w.d) : w.path[0], b = w.d ? this.point(w, Math.min(w.total, w.d + 0.3)) : w.path[1];
    w.yaw = w.side.yaw + yawFromDir(b.x - a.x, b.z - a.z);
    w.side.world(a, w.y, c.object.position);
    c.steer?.(null);
    c.play('walk', TREAD); c.update(CUT);
    this.pose(w, 0);
  }

  private back(w: Walk): Walk {
    const path = [...w.path].reverse(), marks = w.marks.map((m) => w.total - m).reverse();
    return { ...w, entering: !w.entering, path, marks, foot: w.total - w.foot, d: w.total - w.d, pace: 1, t: 0, carried: this.keys(), hurried: false, swung: w.entering };
  }

  private drive(v: Vehicle, way: DriverWay | null, face: number, entering: boolean): Walk | null {
    if (!way) return null;
    const { side, outside, inside, low, end, top } = way, L = lengthOf(outside);
    const path = entering ? [...outside, ...inside] : [...inside.reverse(), ...outside.reverse()], marks = [0];
    for (let i = 1; i < path.length; i++) marks.push(marks[i - 1] + gap(path[i - 1], path[i]));
    const total = marks[marks.length - 1], i = this.p.ctx.input;
    const w: Walk = {
      v, side, entering, path, marks, total, foot: entering ? L : total - L, low, far: end.y, d: 0, top, t: 0, yaw: face,
      pace: entering ? clamp(Math.hypot(this.p.velocity.x, this.p.velocity.z), 2.4, top) : STRIDE, y: entering ? end.y : side.y + side.floor,
      stride: 0.3, carried: (!entering || !!i?.usingPad) && this.keys(), hurried: false, swung: !entering, looked: false, end, driver: new HeldSeat(),
    };
    w.gait = new BusGait(side, w, true, this.p.ctx);
    return w;
  }

  private driveOut(v: Vehicle, was: Walk | null, drive: Drive): Walk | null {
    const p = this.p, stands = (q: V3) => p.body.free(q.x, q.y, q.z);
    let w: Walk | null = null;
    if (was?.driver && was.entering && was.v === v && stands(was.end)) w = this.back(was);
    w ??= this.drive(v, wayOut(p.body, v, p.position, stands, drive.other(), p.ctx), p.yaw, false);
    if (!w) return null;
    p.mount = null;
    if (gap(p.position, w.end) > 0.01) p.sidestep(w.end);
    return w;
  }

  private plan(v: Vehicle, spot: V3, face: number, entering: boolean): Walk | null {
    if (v.kind !== 'bus' || Math.abs(v.speed) > 1) return null;
    const side = new AnySide(this.p.body, v, this.p.ctx), here = side.local(spot);
    if (side.off(here) < 0.1 || Math.abs(spot.y - side.y) > 1.5) return null;
    const step = side.step();
    if (!step) return null;
    const out = side.way(here, spot.y, step.at, step.y);
    if (!out) return null;
    if (!entering && lengthOf(out) > FARTHEST_OFF) return null;
    const outside = side.rounded(out, step.y), inside = side.aisle(entering ? DEEP_IN : DEEP_OUT);
    const path = entering ? [...outside, ...inside] : [...inside.reverse(), ...outside.reverse()];
    const marks = [0];
    for (let i = 1; i < path.length; i++) marks.push(marks[i - 1] + gap(path[i - 1], path[i]));
    const L = lengthOf(outside);
    const top = L < 2 ? BRISK : clamp(L / APPROACH, JOG, L > 10 ? FASTEST : RUN);
    const w: Walk = {
      v, side, entering, path, marks, total: marks[marks.length - 1], foot: entering ? L : marks[marks.length - 1] - L,
      low: step.y, far: spot.y, d: 0, pace: entering ? clamp(Math.hypot(this.p.velocity.x, this.p.velocity.z), 1.6, top) : TREAD, top,
      t: 0, yaw: face, y: entering ? spot.y : side.y + side.floor, stride: 0.3, carried: this.keys(), hurried: false, swung: !entering, looked: false,
      end: { x: spot.x, y: spot.y, z: spot.z },
    };
    w.gait = new BusGait(side, w, false, this.p.ctx);
    return w;
  }

  private frame(w: Walk) {
    const cam = this.p.cam, s = w.side, e = s.local(w.end), door = { x: s.hw, z: s.door };
    const [fx, fz] = [-Math.sin(cam.yaw - s.yaw), -Math.cos(cam.yaw - s.yaw)];
    const dx = door.x - e.x, dz = door.z - e.z, l = Math.hypot(dx, dz) || 1;
    if ((dx * fx + dz * fz) / l > 0.55 && fx < 0.3) return;
    for (const turn of [0.75, 1.05, -0.75, 0.4]) {
      const yaw = wrapAngle(s.yaw + Math.PI / 2 - turn), o = { x: w.end.x, y: w.end.y + 1.5, z: w.end.z };
      const tip = { x: o.x + Math.sin(yaw) * 2.8, y: o.y + 0.4, z: o.z + Math.cos(yaw) * 2.8 };
      if (this.p.body.clearLine(o, tip, GROUP.static | GROUP.vehicle)) { cam.yaw = yaw; return; }
    }
  }

  private point(w: Walk, d: number): P2 {
    let i = 1;
    while (i < w.path.length - 1 && w.marks[i] < d) i++;
    const a = w.path[i - 1], b = w.path[i], l = w.marks[i] - w.marks[i - 1], t = l > 1e-6 ? clamp((d - w.marks[i - 1]) / l, 0, 1) : 1;
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
  }

  aboard(dt: number) {
    const w = this.w, p = this.p;
    if (!w) return;
    if (!w.entering || p.vehicle !== w.v || p.dead || p.locked || this.gone(w)) return this.end();
    this.advance(w, dt);
  }

  off(dt: number): boolean {
    const w = this.w, p = this.p;
    if (!w) return false;
    if (w.held) {
      if (p.vehicle || p.dead || !p.locked || p.moving || gap(p.position, w.end) > 0.6 || this.gone(w)) { this.end(); return false; }
      this.advance(w, dt);
      return !!this.w;
    }
    if (w.entering || p.vehicle || p.dead || p.locked || p.moving || p.knocked > 0 || p.carryOn > 0 || p.act?.playing || p.lent?.driver || p.swing >= 0
      || gap(p.position, w.end) > 0.6 || this.gone(w)) { this.end(); return false; }
    p.stun = Math.max(p.stun, 0.1);
    p.jumpBuffer = 0;
    this.advance(w, dt);
    return !!this.w;
  }

  private gone(w: Walk) {
    const v = w.v, s = w.side;
    return Math.abs(v.speed) > (w.driver ? CREEP + 0.5 : 1.5) || Math.hypot(v.position.x - s.x, v.position.z - s.z) > 1 || w.t > PATIENCE;
  }

  private advance(w: Walk, dt: number) {
    if (waitsAside(w, dt)) return;
    w.t += dt;
    const keys = this.keys();
    if (!keys) w.carried = false; else if (!w.carried) w.hurried = true;
    const out = w.entering ? w.foot - w.d : w.d - w.foot;
    if (!w.entering && w.hurried && out > 0.1 && this.handOver(w)) return;
    let want = TREAD + (w.top - TREAD) * ramp(0, 1.1, out);
    if (!w.entering) want = Math.min(want, 1.3 + (w.total - w.d) * 3);
    if (w.hurried) want = Math.min(FASTEST, want * HURRY);
    if (w.driver) want = driverPace(w.top, ramp(0, 1.1, out), w.hurried);
    if (w.gait) want = w.gait.pace(w, this.point(w, w.d), out, want, dt);
    w.pace += clamp(want - w.pace, -18 * dt, (w.driver ? 24 : 14) * dt);
    const by = w.gait ? w.gait.reach(w, w.pace * dt) : w.pace * dt;
    w.d = Math.min(w.total, w.d + by);
    if (w.entering && !w.swung && w.d > w.foot + (w.gait?.swingAt(this.point(w, w.foot)) ?? 0.7)) this.swing(w);
    if (w.driver && w.entering && w.swung && (this.p.cam as unknown as { zoom?: { drive: number } }).zoom?.drive === 3) return this.end();
    if (w.d >= w.total) {
      if (!w.entering) this.p.yaw = this.p.faceYaw = this.p.prevYaw = wrapAngle(w.yaw);
      return this.end();
    }
    if (out > 0 && (w.stride += by / (w.pace >= 2.4 ? 0.45 + 0.23 * w.pace : 0.3 + 0.3 * w.pace)) >= 1) {
      w.stride = 0;
      const o = this.p.character.object.position;
      this.p.ctx.events?.emit('player:step', { surface: this.p.ctx.services.world?.surfaceAt(o.x, o.z, o.y) || 'concrete', speed: w.pace });
    }
    this.pose(w, dt);
  }

  callOff(v: Vehicle, leave: (at: V3 & { yaw: number }) => boolean) {
    const w = this.w, p = this.p;
    if (!w?.driver || !w.entering || w.v !== v) return false;
    const inside = w.d > w.foot + 0.1, q = this.point(w, Math.min(w.d, w.foot)), y = w.side.ground(q, inside ? w.low : w.y) ?? w.low;
    if (!leave({ ...w.side.world(q, y), yaw: inside ? w.side.yaw - Math.PI / 2 : w.yaw })) return false;
    this.end();
    if (!inside) return true;
    const b = this.back(w), end = { x: p.position.x, y: p.position.y, z: p.position.z };
    this.w = { ...b, total: b.foot, end, far: end.y, held: true };
    this.w.gait?.begin(this.w, p.character.object);
    return true;
  }
  get escorted() { return !!this.w?.held; }

  private handOver(w: Walk) {
    const q = this.point(w, w.d), y = w.side.ground(q, w.y);
    if (y === null) return false;
    const at = w.side.world(q, y), p = this.p;
    if (!p.body.free(at.x, y, at.z)) return false;
    p.sidestep(at);
    p.yaw = p.faceYaw = p.prevYaw = wrapAngle(w.yaw);
    this.end();
    return true;
  }

  private pose(w: Walk, dt: number) {
    const c = this.p.character, o = c.object, s = w.side, q = this.point(w, w.d);
    const out = w.entering ? w.foot - w.d : w.d - w.foot, L = w.entering ? w.foot : w.total - w.foot;
    const guess = w.low + (w.far - w.low) * (L > 0 ? clamp(out / L, 0, 1) : 0);
    const g = out > 0 ? s.ground(q, guess) ?? guess : w.low;
    const y = w.gait ? w.gait.height(q, out, g) : g;
    const steps = !!w.gait?.stepping(q, out);
    w.y = dt > 0 ? w.y + (y - w.y) * damp(steps ? 40 : 18, dt) : y;
    w.gait?.pose(q, out, dt);
    s.world(q, w.y, o.position);
    const ahead = this.point(w, Math.min(w.total, w.d + 0.5)), back = this.point(w, Math.max(0, w.d - 0.15));
    if (gap(ahead, back) > 0.05) {
      const turn = wrapAngle(s.yaw + yawFromDir(ahead.x - back.x, ahead.z - back.z) - w.yaw);
      w.yaw = wrapAngle(w.yaw + clamp(turn, -9 * dt, 9 * dt));
    }
    o.rotation.set(0, w.yaw, 0);
    if (w.entering) { o.visible = w.swung || !this.p.cam.hides; w.driver?.hide(w.v); }
    c.steer?.(null);
    if (w.gait && w.pace < 0.2 && w.t > 0) c.play('idle');
    else if (steps) c.play('walk', clamp(w.pace, 1.2, 2.2));
    else c.play(w.pace > 5.8 ? 'sprint' : w.pace > 2.8 ? 'run' : 'walk', Math.max(1, w.pace));
    c.update(dt);
  }

  private swing(w: Walk) {
    if (w.swung) return;
    w.swung = true;
    const cam = this.p.cam;
    const t = 0.8 + clamp(Math.abs(wrapAngle(w.v.yaw - cam.yaw)) * 0.15, 0, 0.4);
    if (w.driver) swingIn(this.p.ctx, w.v);
    cam.transition(w.v.yaw, w.driver ? glide(w.v, t) : t);
  }

  update(dt: number, s: CamInput) {
    const w = this.w;
    if (w && !w.entering) {
      const q = this.point(w, Math.max(w.d, w.foot));
      w.side.world(q, w.d < w.foot ? w.low : w.y, this.aim);
      s.target = this.aim;
    } else if (w && !w.swung) {
      const q = this.point(w, Math.min(w.d, w.foot));
      w.side.world(rounds(w.side, w.path[0]) ? offBody(w.side, q) : q, w.y, this.at);
      if (w.d > w.foot) this.at.y = w.low;
      this.aim.set(this.at.x, this.at.y, this.at.z);
      this.steer(w, s, dt);
      s.mode = 'foot'; s.vehicle = null; s.target = this.aim; s.yaw = w.yaw; s.speed = w.pace; s.grounded = true; s.sprinting = false; s.strafe = 0;
    }
  }

  private steer(w: Walk, s: CamInput, dt: number) {
    if (Math.abs(s.lookX) + Math.abs(s.lookY) > 1e-3) w.looked = true;
    if (w.looked) return;
    const cam = this.p.cam, q = this.point(w, w.d), dx = w.side.hw - q.x, dz = w.side.door - q.z;
    if (rounds(w.side, w.path[0])) {
      const turn = wrapAngle(w.side.yaw + roundView(w.side, this.point(w, Math.min(w.foot, w.d + 1.5)), w.gait?.tail) - cam.yaw);
      cam.yaw = wrapAngle(cam.yaw + clamp(turn * 5, -3.2, 3.2) * dt);
      return;
    }
    const want = w.side.yaw + (Math.hypot(dx, dz) > 2.5 ? yawFromDir(dx, dz) : Math.PI / 2 - 0.7);
    cam.yaw = wrapAngle(cam.yaw + clamp(wrapAngle(want - cam.yaw) * 2.5, -1.6, 1.6) * dt);
  }

  end() {
    const w = this.w, p = this.p;
    if (!w) return;
    this.w = null;
    p.cam.lead = null;
    walkedAboard(w.v);
    w.driver?.show();
    w.gait?.end(w.entering && w.d >= w.total && p.vehicle === w.v);
    p.anim = null;
    if (w.entering) {
      if (p.vehicle) { p.character.object.visible = false; if (p.vehicle === w.v) this.swing(w); }
    } else {
      if (p.stun <= 0.1) p.stun = 0;
      p.character.play('idle');
      if (w.d < w.total && gap(p.character.object.position, p.position) > 0.5) p.character.update(CUT);
    }
  }
}

const walkOf = (p: object) => {
  const r = p as Rider;
  if (!r.busWalk && r.cam && r.body && r.character) r.busWalk = new BusWalk(r);
  return r.busWalk;
};

export function walkAboard(player: object, v: Vehicle, go: () => void) {
  const w = walkOf(player);
  if (w) w.board(v, go); else go();
}
export function walkOff(player: object, v: Vehicle) { walkOf(player)?.alight(v); }
export const inDoorway = (player: object, v: Vehicle) => !!(player as Rider).busWalk?.uses(v);
export function driveAboard(player: object, v: Vehicle, go: () => void, drive: Drive) {
  if (!coverMayWalk(v)) return;
  const w = walkOf(player);
  if (w) w.board(v, go, drive); else go();
}
export function driveOff(player: object, v: Vehicle, drive: Drive) { walkOf(player)?.alight(v, drive); }
export const callOffAboard = (player: object, v: Vehicle, leave: (at: V3 & { yaw: number }) => boolean) => !!(player as Rider).busWalk?.callOff(v, leave);
export const heldAboard = (player: object) => !!(player as Rider).busWalk?.escorted;
export const steadyAboard = (player: object) => (player as Rider).busWalk?.steady();
