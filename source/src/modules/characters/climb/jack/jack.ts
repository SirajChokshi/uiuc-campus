import type { JackView, Style } from '../../../vehicles/carin/api.ts';
import { alsoHauls, haulReach, haulSpeed, stumbles } from '../../../vehicles/carin/cover.ts';
import type { Posed } from '../../../vehicles/carin/pose.ts';
import { jacking, keepPlan, keptPlan, showJack } from '../../../vehicles/carin/state.ts';
import { steppingRound } from '../../../vehicles/entry-hands/clearway.ts';
import { slid, stagesThrough } from '../../../vehicles/entry-hands/slider.ts';
import { strain } from '../../../vehicles/carin/strain.ts';
import { truckPose } from '../../../vehicles/entry-strain/pose.ts';
import { canPush, cue, lend, lends, pushDoor, yieldpush, takeYaw, settle } from '../../../vehicles/carin/yieldpush.ts';
import { OwnDoor, begun, comesUp, coming, fitting, flank, pullAway, squeeze, strayed, waits, walksUp } from '../../../vehicles/entry-cover/reach.ts';
import { Quaternion, Vector3, type Object3D } from 'three/webgpu';
import { GROUP } from '../../../../core/physics.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { PlayerService } from '../../../player/api.ts';
import type { DoorGrip } from '../../../vehicles/dooranim/api.ts';
import type { DoorPlan } from '../../../vehicles/dooranim/layout.ts';
import { besideDriver } from '../../../vehicles/bugseat/passengers.ts';
import { idleArms } from '../../entry-cover/arms.ts';
import { frontTorn } from '../../../vehicles/entry-cover/torn.ts';
import { hurry } from '../../../vehicles/njack/hurry.ts';
import { frame, spot } from '../../../vehicles/roadlife/state.ts';
import type { Car } from '../../../vehicles/vehicle.ts';
import { SEATS, type Baked } from '../../anims.ts';
import type { Character } from '../../api.ts';
import { depth, reflect, restore, type Seated } from '../../cabinfit/fit.ts';
import type { Occupant } from '../../cabinfit/occupant.ts';
import type { CabinHold, CabinSpace } from '../../cabinfit/types.ts';
import { cuesOf } from '../../express/driver.ts';
import type { Animator } from '../../motion.ts';
import { CHEST, HEAD, HIPS, NECK, Rig, SPINE, clav, foot, fore, sx, thigh, upper } from '../../rig.ts';
import { brokenOff } from '../../../vehicles/entry-riders/provoke.ts';
import { noteThief } from '../../../vehicles/entry-seats/letgo.ts';
import { forcePose } from '../../../vehicles/entry-lock/pose.ts';
import { forcing } from '../../../vehicles/entry-lock/show.ts';
import { alarmInto, alarming, alarmPose } from '../../../vehicles/entry-alarm/pose.ts';
import { acting, actPose } from './acts.ts';
import { cabPose } from '../../../vehicles/entry-yieldpush/pose.ts';
import { Stage, W, arm, bend, bump, clamp, ease, facing, hipsAt, keys, look, mix, place, rigs, spin, step, swing, torso, toward, turned, wrap } from './stage.ts';
import { coverTheftOff } from '../../../vehicles/peaceful-cover/off.ts';

type V3 = { x: number; y: number; z: number };
type Thief = PlayerService & { boarding?: 'enter' | 'exit' | null };
type Leaf = NonNullable<ReturnType<Car['doors']['of']>>;
type Peek = { fit: Seated | null; hold: CabinHold | null };
interface Door { at: V3; side: 'left' | 'right'; lx: number; lz: number }
interface Climb { c: Character; t: number; dur: number; door: Door; clip: string | null; rate: number; sx: number; sy: number; sz: number; back?: unknown }
interface Driver { of: Car; a: { position: V3; state?: string } | null; climb: Climb | null; rattled: boolean; yaw: number }

const CARS = new Set(['sedan', 'hatchback', 'suv', 'sports', 'taxi']);
const T = { grab: 0.42, haul: 0.52, out: 0.95, enter: 1.3, seated: 2.4, done: 2.1 };
const X2 = { across: 0.55, out: 1.0, done: 1.9 };
const PACE = 1.12;
const REACT = 2.8;

interface Jack {
  ctx: Ctx; v: Car; d: Driver; k: Climb; leaf: Leaf; plan: DoorPlan; side: number;
  haul: boolean;
  t0: number; angry: boolean;
  seat: V3; from0: { x: number; z: number }; land: { x: number; z: number }; ground: number;
  grip: DoorGrip | null; door: () => number;
  pt: number; last: number; going: boolean;
  shoulder: Vector3; chest: Vector3; held: boolean;
  fit: Seated | null; space: CabinSpace | null; thiefFit: Seated | null;
  from: { x: number; z: number; yaw: number } | null;
  actor: Object3D | null; free: number; over: boolean;
  rest: { x: number; y: number; z: number; yaw: number } | null;
  walked: number;
  trip: { x: number; z: number; yaw: number } | null;
  call: number;
  view: JackView;
  wait: boolean; roll: number; out: number; own?: OwnDoor<Leaf['grips'][number]>;
}
let now: Jack | null = null;

function leafOf(v: Car, i = 0): Leaf | null {
  const s = v.cabin?.seats[i];
  if (!s || s.yaw || s.rear || Math.abs(s.at.x) < 0.2 || s.at.y > (alsoHauls(v) ? 1.15 : 1.1)) return null;
  const l = v.doors.of(s.at);
  return l && stagesThrough(v, l.plan) && l.plan.side === Math.sign(s.at.x) && Math.abs(l.plan.seat[2] - s.at.z) < 0.6 ? l : null;
}

function eligible(ctx: Ctx, v: Car, taken?: string) {
  if (coverTheftOff()) return null;
  const P = ctx.services.player as Thief | undefined;
  if (!taken || !P?.character || P.boarding === undefined || !(CARS.has(v.kind) || alsoHauls(v)) || Math.abs(v.speed) > haulSpeed(v) || !(v.rider || walksUp(ctx))) return null;
  const l = leafOf(v);
  return l && (l.side === taken || keptPlan(v)?.style === 'pushed') ? l : null;
}

export function jackSide(ctx: Ctx, v: Car, by: V3, side: number, taken?: string) {
  if (coverTheftOff()) return side;
  const l = eligible(ctx, v, taken);
  if (!l || l.side !== taken || keptPlan(v)?.style === 'scramble') return side;
  const [x, z] = frame(v, by.x, by.z), p = l.plan;
  if (x * p.side < p.x - 0.2 || Math.hypot(x - p.side * (p.x + 0.6), z - (p.z0 + p.z1) / 2) > haulReach(v)) { if (!comesUp(ctx, v, by, p.side)) return side; }
  else if (!v.rider && !comesUp(ctx, v, by, p.side)) return side;
  return hemmed(ctx, v, p) ? side : p.side;
}

const HAUL = [0, 0.3, 0.5, 0.8], AWAY = [0.9, 0.7, 1.1, 0.5];
const doorway = (v: Car, p: DoorPlan) => ({ x: p.side * (p.x + 0.5), z: v.cabin!.seats[0].at.z + 0.2 });
const groundAt = (ctx: Ctx, v: Car, q: { x: number; z: number }) => { const w = spot(v, q.x, 0, q.z); return ctx.physics.raycast({ x: w.x, y: v.position.y + 1, z: w.z }, { x: 0, y: -1, z: 0 }, 2.5, GROUP.ground | GROUP.static)?.point.y ?? v.position.y; };
const roomAt = (ctx: Ctx, v: Car, q: DoorPlan, y: number, haul: boolean) => !!landing(ctx, v, q, { door: { at: { x: 0, y, z: 0 } } }, doorway(v, q), haul ? HAUL : AWAY);
function hemmed(ctx: Ctx, v: Car, p: DoorPlan) {
  return walksUp(ctx) && !roomAt(ctx, v, p, groundAt(ctx, v, doorway(v, p)), true) && roomAcross(ctx, v, p.side);
}
function roomAcross(ctx: Ctx, v: Car, own: number) {
  if (besideDriver(v)) return false;
  const i = v.cabin!.seats.findIndex((q) => !q.rear && !q.yaw && q.at.x * own < -0.2), far = i > 0 ? leafOf(v, i) : null;
  return !!far && roomAt(ctx, v, far.plan, groundAt(ctx, v, doorway(v, far.plan)), false);
}

let due: { v: Car; side: number } | null = null;
export function jackPlan(ctx: Ctx, v: Car, by: V3, side: number, taken?: string) {
  if (coverTheftOff()) { due = null; return side; }
  const plan = keptPlan(v);
  if (plan?.style === 'scramble' && walksUp(ctx) && eligible(ctx, v, taken) && !roomAcross(ctx, v, -side)) plan.style = 'yield';
  const out = jackSide(ctx, v, by, side, taken), l = eligible(ctx, v, taken);
  due = l && walksUp(ctx) && (l.side === taken || canPush(v, by)) && (v.rider || comesUp(ctx, v, by, l.side === taken ? l.plan.side : -l.plan.side)) ? { v, side: out } : null;
  return out;
}
export function jackRoom(ctx: Ctx, v: Car, side: number) {
  if (coverTheftOff()) return null;
  if (due?.v !== v || due.side !== side) return null;
  const i = v.cabin!.seats.findIndex((q) => !q.rear && !q.yaw && q.at.x * side > 0.2), l = i >= 0 ? leafOf(v, i) : null;
  if (!l) return null;
  const f = doorway(v, l.plan), y = groundAt(ctx, v, f);
  return Math.abs(y - v.position.y) < 0.6 && roomAt(ctx, v, l.plan, y, i === 0) ? y : null;
}

export function jackPace(d: Driver, speed: number) {
  const j = now;
  if (!j || j.d !== d || j.over) return speed;
  if (j.k.t <= 0 && strayed(j.view)) { end(); return speed; }
  if (j.wait) { if (steppingRound(j.view, j.ctx, j.ctx.time - j.t0) ?? coming(j.ctx, j.v, j.ctx.time - j.t0, j.plan)) return NaN; j.wait = false; }
  return pullAway(speed, j.roll, j.ctx.time - j.t0);
}

function landing(ctx: Ctx, v: Car, p: DoorPlan, k: { door: { at: V3 } }, from: { x: number; z: number }, angles: readonly number[]) {
  for (const far of stumbles(v)) for (const a of angles) {
    const at = { x: from.x + p.side * Math.cos(a) * far, z: from.z + Math.sin(a) * far }, w = spot(v, at.x, 0, at.z);
    if (ctx.geo.buildingAt(w.x, w.z)) continue;
    const hit = ctx.physics.raycast({ x: w.x, y: k.door.at.y + 1, z: w.z }, { x: 0, y: -1, z: 0 }, 2, GROUP.ground | GROUP.static);
    const fy = hit?.point.y ?? k.door.at.y;
    if (Math.abs(fy - k.door.at.y) > 0.35) continue;
    const f0 = spot(v, p.side * (p.x + 0.15), 0, from.z), dx = w.x - f0.x, dz = w.z - f0.z, n = Math.hypot(dx, dz);
    if (ctx.physics.raycast({ x: f0.x, y: fy + 1, z: f0.z }, { x: dx / n, y: 0, z: dz / n }, n + 0.4, GROUP.static | GROUP.prop | GROUP.vehicle, alsoHauls(v) ? v.body ?? undefined : undefined)) continue;
    return { at, y: fy };
  }
  return squeeze(ctx, v, p, from, k.door.at.y, angles === HAUL);
}

export function canShove(ctx: Ctx, v: Car, by: V3, leaves: (side: number) => number | null) {
  if (coverTheftOff()) return false;
  if (acting() || !canPush(v, by)) return false;
  const was = keptPlan(v), held = due;
  keepPlan(v, { temper: 'wary', style: 'pushed', struggle: 0, angry: false });
  try {
    const own = eligible(ctx, v, v.seat.x > 0 ? 'left' : 'right'), C = ctx.services.characters;
    if (!own || !C?.clipInfo?.('car_enter')?.door || !C.clipInfo('car_exit')) return false;
    due = walksUp(ctx) ? { v, side: own.plan.side } : null;
    const y = leaves(own.plan.side);
    return y !== null && roomAt(ctx, v, own.plan, y, true);
  } finally { keepPlan(v, was); due = held; }
}

export function jackUp(ctx: Ctx, d: Driver, by: V3, side: number, taken: string | undefined, angry: boolean) {
  if (coverTheftOff()) { due = null; return; }
  const v = d.of, k = d.climb;
  due = null;
  if (!k?.clip || k.t < 0 || k.back) return;
  const own = eligible(ctx, v, taken);
  if (!own) return;
  const haul = jackSide(ctx, v, by, side, taken) !== side;
  const out = Math.sign(k.door.lx);
  let leaf: Leaf | null = own;
  const pushed = own.side !== taken, timed = haul || pushed;
  if (pushed && !canPush(v, by)) return;
  if (timed) { if (out !== own.plan.side) return; }
  else {
    if (out === own.plan.side) return;
    const i = v.cabin!.seats.findIndex((q) => !q.rear && !q.yaw && q.at.x * out > 0.2);
    leaf = i > 0 ? leafOf(v, i) : null;
    if (!leaf) return;
  }
  const p = leaf.plan, s = v.cabin!.seats[0].at;
  const C = ctx.services.characters, enter = C?.clipInfo?.('car_enter')?.door, exit = C?.clipInfo?.(k.clip as 'car_exit');
  if (!enter || !exit) return;
  const from0 = { x: p.side * (p.x + 0.5), z: s.z + 0.2 };
  const L = landing(ctx, v, p, k, from0, timed ? HAUL : AWAY);
  if (!L) return;
  end();
  k.door.lx = L.at.x; k.door.lz = L.at.z; k.door.at = { ...spot(v, L.at.x, 0, L.at.z), y: L.y };
  k.dur = (timed ? T.done : X2.done) / PACE; k.rate = exit.duration / k.dur;
  const j: Jack = {
    ctx, v, d, k, leaf, plan: p, side: p.side, haul, t0: ctx.time, angry,
    seat: { x: s.x, y: s.y, z: s.z }, from0, land: L.at, ground: L.y - v.position.y,
    grip: null, door: () => doorAt(j), pt: 0, last: ctx.time, going: false, shoulder: new Vector3(), chest: new Vector3(), held: false,
    fit: null, space: null, thiefFit: null, from: null, actor: null, free: -1, over: false, rest: null, walked: 0, trip: null, call: -1, view: null!, wait: haul && waits(ctx, v, p, by), roll: v.speed, out: alsoHauls(v) ? flank(v, p) : 0,
  };
  const asked = keptPlan(v) ?? { temper: angry ? 'bold' as const : 'timid' as const, style: 'haul' as Style, struggle: 0, angry };
  const style: Style = pushed ? 'pushed' : !haul ? 'scramble' : asked.style === 'yield' ? fitting(ctx, v, 'yield', p, L.at, L.y) : 'haul';
  j.view = { ctx, v, plan: { ...asked, style, struggle: style === 'haul' || style === 'pushed' ? asked.struggle : 0 }, side: p.side, haul, get t() { return j.pt; }, driver: k.door.at, rate: 1, struggle: 0, sway: 0, held: 0 };
  for (const g of leaf.grips) if (g.body === k.c.object) g.over = true;
  j.grip = v.doors.use(leaf.seat, { entering: true, seconds: 1, clip: false, sound: false, progress: j.door }); j.own = new OwnDoor(leaf, j.door);
  now = j; showJack(j.view); lend(j, by); begun(ctx);
}
function end() { if (now) { if (jacking() === now.view) showJack(null); now.over = true; now.grip?.release(); now = null; } }

function doorAt(j: Jack) {
  if (j.over) return 2;
  const t = j.haul ? j.pt : clock(j), a = j.haul ? 0 : 0.3, b = j.haul ? T.seated + 0.2 : X2.out + 0.5;
  if (!j.going) return -1;
  const shove = pushDoor(j.view, t);
  if (shove !== null) return shove;
  if (t >= b) return 2;
  if (t < a) return -1;
  if (j.haul && t < 0.5) return 0.25 * clamp((t - 0.06) / 0.44);
  if (t < a + 0.18) return 0.25 * ((t - a) / 0.18);
  if (t < b - 0.32) return 0.5;
  return 0.7 + 0.29 * ((t - (b - 0.32)) / 0.32);
}
const timed = (j: Jack) => j.view.plan.style !== 'scramble';
const clock = (j: Jack) => clamp(j.k.t / j.k.dur) * (timed(j) ? T.done : X2.done);

const S = new Stage();
let R: Rig, A: Rig, B: Rig, C: Rig, D: Rig;
const V = () => new Vector3();
const p0 = V(), p1 = V(), p2 = V(), feet = [V(), V()];
const soles = [new Quaternion(), new Quaternion()];

function tick(j: Jack) {
  const t = j.ctx.time, dt = Math.max(0, t - j.last);
  j.last = t;
  const v = j.v, P = j.ctx.services.player as Thief;
  if (!v.alive || t - j.t0 > 20 || (j.d.climb !== j.k && !j.d.a)) { end(); return; }
  if (!j.going && (j.k.t > 0 || j.d.a || t - j.t0 > 2.2)) { j.going = true; j.wait = false; }
  if (j.going) {
    j.pt += dt * PACE * hurry(pullAway(v.speed, j.roll, t - j.t0)) * j.view.rate;
    if (timed(j)) j.pt = Math.max(j.pt, clock(j));
  }
  if (P.vehicle !== v && t > j.t0) j.pt = Math.max(j.pt, T.seated + 1);
  if (j.haul && j.pt < T.seated) j.own!.keep(j.leaf);
  if (j.d.a && j.free < 0) j.free = t;
}

function seated(r: Rig, j: Jack, f: Seated | null, a: Animator, poses: Float32Array) {
  if (f) {
    restore(r, f);
    r.root.add(r.rest[0]); r.root.y -= SEATS.drive; r.root.multiplyScalar(f.k / S.s);
    r.root.add(S.v(p0, j.seat.x, j.seat.y, j.seat.z)).sub(r.rest[0]);
    return r.fk();
  }
  r.read(poses, a.clip('drive')!.start);
  return place(r, S.u(j.seat.x), S.u(j.seat.y - SEATS.drive), S.u(j.seat.z));
}

function clipAt(r: Rig, c: Baked, u: number, poses: Float32Array, mirror = false) {
  const row = c.start + clamp(u) * c.frames;
  if (!mirror) return r.read(poses, row).fk();
  return reflect(D.read(poses, row), r);
}

function duck(r: Rig, j: Jack) {
  const c = j.space;
  if (!c || c.open) return;
  const H = r.at[HEAD], inside = 1 - ease(j.plan.x - 0.3, j.plan.x + 0.05, Math.abs(H.x * S.s));
  if (inside <= 0) return;
  const roof = depth(c.top, 0, 0.1);
  if (!Number.isFinite(roof)) return;
  const by = clamp((H.y + 0.18) * S.s - (j.seat.y + roof), 0, 0.3) * inside;
  if (by > 0.002) { r.root.y -= by / S.s; r.fk(); }
}

export function jackPose(fitted: boolean, body: Object3D, a: Animator, joints: ArrayLike<number>, poses: Float32Array, out: Float32Array, row: number, turn: number, cabin: Occupant | null, dist: number) {
  const j = now;
  if (!j && !acting() && cabPose(false, body, a, joints, poses, out, row, fitted ? 0 : turn, cabin, dist)) return true;
  if (acting()) { if (j) end(); return actPose(fitted, body, a, joints, out, row, turn); }
  if (truckPose(fitted, body, a, joints, poses, out, row, turn, cabin, dist)) return true;
  if (!j && forcing()) fitted = forcePose(fitted, body, a, joints, out, row, turn);
  if (!j) return alarming() ? alarmPose(fitted, body, a, joints, out, row, turn, cabin, dist) : fitted;
  tick(j);
  if (j.over) return fitted;
  const P = j.ctx.services.player as Thief, v = j.v;
  let who = 0;
  if (body === j.k.c.object) who = j.d.a ? 3 : 1;
  else if (body === P.character.object || (v.riderMine && body === v.rider?.object)) who = 2;
  else if (j.d.a && !a.hero) {
    const e = body.matrixWorld.elements, q = j.d.a.position;
    if (!j.actor && Math.abs(e[12] - q.x) < 0.05 && Math.abs(e[14] - q.z) < 0.05) j.actor = body;
    if (body === j.actor) { if (Math.hypot(e[12] - q.x, e[14] - q.z) < 0.5) who = 3; else j.actor = null; }
  }
  if (!who && alarming()) return alarmPose(fitted, body, a, joints, out, row, turn, cabin, dist);
  if (!who || dist > 40) return fitted;
  if (who === 2 && (!timed(j) || !j.going || j.pt >= T.seated)) return fitted;
  if (!R) [R, A, B, C, D] = rigs(joints, 5);
  const size = a.size > 0 ? a.size : 1, lift = a.pivot * (1 - size);
  const peek = cabin as unknown as Peek | null;
  if (peek?.fit && peek.hold?.space) {
    if (who === 1) { j.fit = peek.fit; j.space = peek.hold.space; }
    if (who === 2) j.thiefFit = peek.fit;
  }
  S.set(v.object, body, size, lift, fitted ? 0 : turn);
  S.take(R.read(out, row));
  const lent = who < 3 && lends(j.view, body);
  if (who === 1) { if (!lent) { if (timed(j)) driver(j, a, poses); else scramble(j, a, poses); } }
  else if (who === 2) { if (j.haul && !lent && !thief(j, a, poses, body === P.character.object)) return fitted; }
  else if (!react(j, a, poses)) {
    if (!lower(j, a, poses) && !call(j, a, poses)) return fitted;
    S.put(R).write(out, row * W);
    return true;
  }
  let alarm: string | undefined;
  if (who < 3) {
    const q: Posed = { j: j.view, who: who === 1 ? 'driver' : 'thief', a, poses, s: S.s, t: who === 1 ? clock(j) : j.pt, seat: j.seat, land: j.land, ground: j.ground, door: j.plan, shoulder: j.shoulder, chest: j.chest };
    const one = strain(R, q), two = yieldpush(R, q);
    if (who === 1 && alarming()) alarm = alarmInto(R, body, q, cabin);
    if (who === 2 && (!j.haul || lent) && !one && !two) return fitted;
  }
  const c = cuesOf(a);
  c.pose = who === 1 ? 'jack_stumble' : who === 2 ? (j.pt < T.enter ? 'jack_pull' : undefined) : j.angry ? 'jack_angry' : 'jack_fear';
  if (lent) c.pose = cue(j.view, who === 1, c.pose);
  if (alarm) c.pose = alarm;
  c.posed = 0.2;
  if (who === 2) noteThief(R, j.view, size);
  if (who === 3) lower(j, a, poses);
  S.put(R).write(out, row * W);
  return true;
}

const idleCache = new WeakMap<Baked, number>();
function idleHips(c: Baked, poses: Float32Array) {
  let h = idleCache.get(c);
  if (h === undefined) { D.read(poses, c.start); h = D.at[HIPS].y; idleCache.set(c, h); }
  return h;
}
const travelCache = new WeakMap<Baked, { x: number; z: number }>();
function travelOf(c: Baked, poses: Float32Array) {
  let h = travelCache.get(c);
  if (!h) {
    D.read(poses, c.start); const x = D.at[HIPS].x, z = D.at[HIPS].z;
    D.read(poses, c.start + c.frames);
    travelCache.set(c, (h = { x: D.at[HIPS].x - x, z: D.at[HIPS].z - z }));
  }
  return h;
}

const X = (j: Jack, o: number) => S.u(j.side * o);

function body(r: Rig, base: Rig, x: number, y: number, z: number, yaw: number, lean: number, twist = 0, tilt = 0) {
  r.copy(base);
  r.local[HIPS].identity(); r.local[SPINE].identity(); r.local[CHEST].identity(); r.local[NECK].identity(); r.local[HEAD].identity();
  for (let s = 0; s < 2; s++) r.local[clav(s)].identity();
  hipsAt(r, x, y, z);
  spin(r, yaw);
  bend(r, HIPS, lean * 0.45, 0, tilt * 0.4);
  torso(r, lean * 0.55, twist, tilt * 0.6);
  look(r, -lean * 0.55);
  return r.fk();
}

function stride(out: Vector3, t: number, times: readonly number[], at: (i: number, o: Vector3) => number, lift = 0.09) {
  let i = 0;
  while (i < times.length - 1 && t >= times[i + 1]) i++;
  const y0 = at(i, p1);
  if (i === times.length - 1 || t <= times[0]) { out.copy(p1); return y0; }
  const y1 = at(i + 1, p2), span = Math.min(0.28, times[i + 1] - times[i]), sw = ease(times[i + 1] - span * 0.8, times[i + 1], t);
  out.lerpVectors(p1, p2, sw); out.y += Math.sin(Math.PI * sw) * lift;
  return y0 + wrap(y1 - y0) * sw;
}


const outCache = new WeakMap<Baked, Float32Array>();
function outAt(c: Baked, o: number, poses: Float32Array) {
  let m = outCache.get(c);
  if (!m) {
    m = new Float32Array(c.frames + 1);
    const d = Math.abs(c.clip.door![0]);
    for (let i = 0; i <= c.frames; i++) m[i] = Math.max(i ? m[i - 1] : 0, Math.abs(D.read(poses, c.start + i).at[HIPS].x) / d);
    outCache.set(c, m);
  }
  if (o <= m[0]) return 0;
  for (let i = 1; i <= c.frames; i++) if (m[i] >= o) return (i - 1 + (o - m[i - 1]) / (m[i] - m[i - 1] || 1)) / c.frames;
  return 1;
}

const inCache = new WeakMap<Baked, Float32Array>();
function inAt(c: Baked, o: number, poses: Float32Array) {
  let m = inCache.get(c);
  if (!m) {
    m = new Float32Array(c.frames + 1);
    const d = Math.abs(c.clip.door![0]);
    for (let i = 0; i <= c.frames; i++) m[i] = Math.min(i ? m[i - 1] : 1, Math.abs(D.read(poses, c.start + i).at[HIPS].x) / d);
    inCache.set(c, m);
  }
  if (o >= m[0]) return 0;
  for (let i = 1; i <= c.frames; i++) if (m[i] <= o) return (i - 1 + (m[i - 1] - o) / (m[i - 1] - m[i] || 1)) / c.frames;
  return 1;
}

function doorClip(r: Rig, j: Jack, c: Baked, u: number, poses: Float32Array, toX: number, toZ: number, sx0 = j.seat.x, reach = 1) {
  const d = c.clip.door!, sd = j.side, mirror = Math.sign(d[0]) !== sd;
  clipAt(r, c, u, poses, mirror);
  const ox = S.u(sx0), oz = S.u(j.seat.z), oy = S.u(j.seat.y - SEATS.drive), g = S.u(j.ground);
  const out = clamp(Math.abs(r.at[HIPS].x) / Math.abs(d[0])), k = Math.min(1, out / reach);
  const cx = toX - (ox + sd * Math.abs(d[0]) * reach), cz = toZ - (oz + d[2] * reach);
  return place(r, ox + cx * k, mix(oy, g, ease(0.1, 0.6, out)), oz + cz * k);
}

const homeYaw = (j: Jack) => toward(-j.land.x, j.seat.z - j.land.z);

function startle(seat: Rig, sd: number, t: number, until: number) {
  const w = bump(0.0, 0.12, until, until + 0.2, t);
  torso(seat, -0.06 * w, -sd * 0.15 * w);
  look(seat, -0.05 * w, -sd * 1.0 * ease(0, 0.12, t));
  seat.fk();
  for (let s = 0; s < 2; s++) swing(seat, s, w * 0.6, 0.7, 0.2, 1.5, 0.3, 0.05);
}

function stumble(j: Jack, a: Animator, poses: Float32Array, t: number, s0: number, s1: number, leave: (r: Rig) => Rig) {
  if (t <= s0) return;
  if (!j.trip) { const r = leave(B), H = r.at[HIPS]; j.trip = { x: H.x * S.s, z: H.z * S.s, yaw: facing(r) }; }
  const g = S.u(j.ground), ex = S.u(j.trip.x), ez = S.u(j.trip.z), lx = S.u(j.land.x), lz = S.u(j.land.z);
  const w = clamp((t - s0) / (s1 - s0)), away = toward(lx - ex, lz - ez), home = homeYaw(j);
  const rec = a.clip('jack_stumble');
  if (rec) {
    const tr = travelOf(rec, poses), len = Math.hypot(tr.x, tr.z) || 1, want = Math.hypot(lx - ex, lz - ez);
    clipAt(A, rec, j.haul ? 1 - (1 - w) ** 1.4 : w, poses);
    const turn = away - toward(tr.x, tr.z), k = want / len;
    A.root.x += A.at[HIPS].x * (k - 1); A.root.z += A.at[HIPS].z * (k - 1);
    place(A, ex, g, ez, turn);
  } else {
    const st = a.clip('stumble') ?? a.clip('stagger');
    if (!st) return;
    clipAt(A, st, w, poses);
    A.root.x -= A.at[HIPS].x * 0.7; A.root.z -= A.at[HIPS].z * 0.7;
    place(A, mix(ex, lx, w), g, mix(ez, lz, w), away + Math.PI);
  }
  const now0 = facing(A), want = j.trip.yaw + wrap(home - j.trip.yaw) * ease(0, 0.75, w);
  spin(A, wrap(want - now0));
  const reel = bump(0, 0.2, 0.5, 0.9, w), wob = Math.sin(w * 9) * reel;
  for (let s = 0; s < 2; s++) { feet[s].copy(A.at[foot(s)]); soles[s].copy(A.world[foot(s)]); }
  A.root.y -= 0.1 * reel;
  bend(A, HIPS, -0.14 * reel);
  torso(A, -0.3 * reel + 0.25 * bump(0.45, 0.65, 0.75, 1, w), 0.25 * wob, 0.18 * wob);
  look(A, 0.25 * reel);
  A.fk();
  for (let s = 0; s < 2; s++) { A.reach(thigh(s), feet[s], 0.03); A.turnTo(foot(s), soles[s]); }
  A.fk();
  if (!rec) for (let s = 0; s < 2; s++) swing(A, s, 0.7 * reel, 0.5 + 0.4 * Math.sin(w * 11 + s * 2.5), 0.35, 0.5, 0.2, 0.1);
  R.blend(A, ease(0, 0.35, w)).fk();
}

function finish(j: Jack, a: Animator, poses: Float32Array, t: number, done: number) {
  const w = ease(done - 0.3, done, t);
  if (w <= 0) return;
  place(B.read(poses, a.standing().start), S.u(j.land.x), S.u(j.ground), S.u(j.land.z), homeYaw(j));
  R.blend(B, w).fk();
}

const ramp = (t: number) => ease(T.grab, 0.9, t);

function driver(j: Jack, a: Animator, poses: Float32Array) {
  const t = clock(j), sd = j.side, near = sd < 0 ? 0 : 1;
  const seat = seated(A, j, j.fit, a, poses);
  startle(seat, sd, t, T.grab);
  const exit = climbOf(j, a, 'car_exit')!;
  const at = (q: number) => outAt(exit, keys(q, [T.grab - 0.02, 0.01, T.haul, 0.06, 0.7, 0.26, T.out, 0.56, 1.15, 0.7]), poses);
  const leave = (r: Rig, q: number) => doorClip(r, j, exit, at(q), poses, S.u(j.from0.x), S.u(j.from0.z), j.seat.x, 0.62);
  leave(C, t);
  const yank = bump(T.grab, T.haul + 0.12, 1.0, 1.3, t);
  spin(C, -sd * 0.3 * ramp(t));
  torso(C, 0.2 * yank, -sd * 0.2 * yank, sd * 0.25 * yank);
  look(C, 0.1 * yank, -sd * 0.6 * yank);
  C.fk();
  swing(C, 1 - near, yank * 0.7, 0.6, 0.4, 0.6, 0.2, 0.1);
  duck(C, j);
  R.copy(seat).blend(C, ease(T.grab - 0.04, T.haul + 0.16, t)).fk();
  stumble(j, a, poses, t, 0.88, T.done - 0.05, (r) => { leave(r, 0.88); spin(r, -sd * 0.3 * ramp(0.88)); return r.fk(); });
  const drawn = bump(T.grab - 0.1, T.grab + 0.05, 0.8, 1.0, t);
  if (drawn > 0) {
    const sh = R.at[upper(near)], tx = X(j, j.plan.x + 0.4), tz = S.u(j.plan.z1 + 0.3);
    p0.set(tx - sh.x, 0, tz - sh.z);
    const far = p0.length();
    p0.normalize().multiplyScalar(clamp(far - 0.45, 0.15, 0.4)).add(sh);
    p0.y -= 0.12;
    arm(R, near, drawn, p0, turned(V(), sx(near) * 0.4, -1, 0.3, facing(R)), 0.3);
    R.fk();
  }
  finish(j, a, poses, t, T.done);
  j.shoulder.copy(R.at[upper(near)]).lerp(R.at[fore(near)], 0.6).multiplyScalar(S.s);
  j.chest.copy(R.at[CHEST]).multiplyScalar(S.s);
  j.held = true;
}

function scramble(j: Jack, a: Animator, poses: Float32Array) {
  const t = clock(j), sd = j.side;
  const seat = seated(A, j, j.fit, a, poses);
  startle(seat, -sd, t, 0.12);
  const far = -j.seat.x, exit = climbOf(j, a, 'car_exit')!;
  const at = (q: number) => outAt(exit, keys(q, [0.4, 0.01, X2.across, 0.15, 0.8, 0.53, X2.out, 0.72, 1.2, 0.86]), poses);
  doorClip(C, j, exit, at(t), poses, S.u(j.from0.x), S.u(j.from0.z), far);
  const k = ease(0.08, X2.across, t);
  B.copy(seat);
  B.root.x += S.u(far - j.seat.x) * k;
  B.root.y += Math.sin(Math.PI * k) * 0.1;
  spin(B, -sd * 0.7 * Math.sin(Math.PI * k));
  torso(B, 0.35 * Math.sin(Math.PI * k), -sd * 0.3 * Math.sin(Math.PI * k), sd * 0.2 * Math.sin(Math.PI * k));
  look(B, 0, sd * 0.8 * bump(0, 0.1, 0.3, 0.5, t));
  B.fk();
  const lead = sd < 0 ? 0 : 1;
  swing(B, lead, Math.sin(Math.PI * k), 1.1, 0.5, 0.4, 0.2, 0.3);
  swing(B, 1 - lead, Math.sin(Math.PI * k), 0.6, 0.3, 0.8, 0.2, 0.3);
  duck(B, j);
  duck(C, j);
  R.copy(B).blend(C, ease(0.4, X2.across + 0.15, t)).fk();
  stumble(j, a, poses, t, X2.out - 0.1, X2.done - 0.05, (r) => doorClip(r, j, exit, at(X2.out - 0.1), poses, S.u(j.from0.x), S.u(j.from0.z), far));
  finish(j, a, poses, t, X2.done);
}


const swo = { x: 0, z: 0 };
function swung(p: DoorPlan, open: number, x: number, z: number) {
  if (p.slide) return slid(p, open, x, z, swo);
  const a = p.side * Math.abs(p.angle) * open, c = Math.cos(a), n = Math.sin(a), dx = x - p.hx, dz = z - p.hz;
  swo.x = p.hx + c * dx + n * dz; swo.z = p.hz - n * dx + c * dz;
  return swo;
}

function thief(j: Jack, a: Animator, poses: Float32Array, own: boolean) {
  const t = j.pt, sd = j.side, p = j.plan, P = j.ctx.services.player as Thief;
  if (!j.from) {
    if (!own || P.boarding !== 'enter') { j.pt = T.seated + 1; return false; }
    const h = R.at[HIPS];
    j.from = { x: h.x * S.s, z: h.z * S.s, yaw: facing(R) };
  }
  const enter = climbOf(j, a, 'car_enter');
  if (!enter?.clip.door) return false;
  const g = S.u(j.ground), idle = a.standing(), standY = g + idleHips(idle, poses);
  const fo = Math.abs(j.from.x), fz = j.from.z;
  const go = p.x + 0.34 + j.out, gz = p.z1 + 0.25, po = p.x + 0.4 + j.out, pz = p.z1 + 0.65, eo = p.x + 0.35, ez = j.seat.z + 0.45;
  const ox = keys(t, [0, fo, 0.2, mix(fo, go, 0.7), T.grab, go, T.haul, go - 0.08, 0.95, po, 1.05, po, T.enter, eo]);
  const zz = keys(t, [0, fz, 0.2, mix(fz, gz, 0.7), T.grab, gz, T.haul, gz - 0.1, 0.95, pz, 1.05, pz, T.enter, ez]);
  const hy = standY - keys(t, [0, 0, 0.2, 0.06, T.grab, 0.16, T.haul, 0.18, 0.95, 0.16, T.enter, 0.04]);
  const aim = toward(S.u(j.seat.x) - X(j, go), S.u(j.seat.z) - S.u(gz));
  const yaw0 = keys(t, [0, j.from.yaw, 0.2, aim, T.haul, aim, 0.92, aim + sd * 0.6, 1.05, aim + sd * 0.5, T.enter, aim * 0.8]);
  const held = j.held ? toward(S.u(j.chest.x) - X(j, ox), S.u(j.chest.z) - S.u(zz)) : yaw0;
  const yaw = yaw0 + clamp(wrap(held - yaw0), -1.2, 1.2) * bump(T.grab - 0.1, T.haul, 0.75, 1.05, t);
  const lean = keys(t, [0, 0.05, 0.2, 0.22, T.grab, 0.55, T.haul, 0.6, 0.76, 0.1, 0.95, -0.3, 1.06, -0.15, T.enter, 0.12]);
  const twist = keys(t, [0, 0, 0.2, -sd * 0.35, T.grab, -sd * 0.3, T.haul, -sd * 0.35, 0.92, sd * 0.55, T.enter, 0]);
  B.read(poses, idle.start).fk();
  const r = body(A, B, X(j, ox), hy, S.u(zz), yaw, lean, twist, sd * 0.2 * bump(T.haul, 0.85, 1.0, 1.15, t));
  look(r, 0.15, -twist * 0.6);
  r.fk();
  duck(r, j);

  const ank = r.rest[foot(0)].y;
  for (let s = 0; s < 2; s++) {
    const lead = sx(s) === -sd;
    const times = lead ? [0, 0.22, 0.88, T.enter] : [0, 0.34, 0.76, T.enter];
    const plant = (i: number, o: Vector3) => {
      const [cx, cz, cy, w, d] = i === 0 ? [S.u(j.from!.x), S.u(fz), j.from!.yaw, 0.12, 0]
        : i === 1 ? [X(j, go), S.u(gz), aim, 0.15, lead ? -0.14 : 0.14]
        : i === 2 ? [X(j, po), S.u(pz), aim + sd * 0.45, 0.16, lead ? -0.12 : 0.16]
        : [X(j, eo), S.u(ez), aim * 0.8, 0.13, 0];
      turned(o, sx(s) * w, 0, d, cy); o.x += cx; o.z += cz; o.y = g + ank;
      return cy - sx(s) * 0.15;
    };
    const fy = stride(feet[s], t, times, plant, 0.08);
    step(r, s, 1, feet[s], fy);
  }

  const inner = sd < 0 ? 1 : 0, outer = 1 - inner;
  const H = j.leaf.handle, sw = swung(p, j.leaf.open, H.x + sd * 0.05, H.z);
  S.v(p0, sw.x, H.y, sw.z);
  const bare = frontTorn(j.v, sd);
  if (!bare) arm(r, outer, bump(-0.05, 0.04, 0.24, 0.38, t), p0, turned(V(), sx(outer) * 0.6, -1, 0.3, yaw), 0.8);
  swing(r, outer, bump(0.32, 0.42, 0.95, T.enter, t), 0.7, 0.3, 0.8, 0.2, 0.5);
  if (j.held) {
    S.v(p0, j.shoulder.x, j.shoulder.y, j.shoulder.z);
    arm(r, inner, bump(0.2, T.grab, 0.95, 1.1, t), p0, turned(V(), sx(inner) * 0.5, -1, 0.4, yaw), 0.9);
    S.v(p0, j.chest.x + sd * 0.12, j.chest.y + 0.18, j.chest.z - 0.08);
    arm(r, outer, bump(T.grab - 0.06, T.haul, 0.9, 1.05, t), p0, turned(V(), sx(outer) * 0.5, -1, 0.4, yaw), 0.9);
  }
  r.fk();

  const u = clamp((t - T.enter + 0.1) / (T.seated - T.enter + 0.1));
  if (u > 0) {
    const at = Math.min(0.82, inAt(enter, 1 - 0.98 * u * (1.6 - 0.6 * u), poses));
    doorClip(C, j, enter, at, poses, X(j, eo), S.u(ez));
    if (bare) idleArms(C, enter, at, Math.sign(enter.clip.door![0]) !== sd);
    C.blend(seated(D, j, j.thiefFit ?? j.fit, a, poses), ease(0.6, 1, u)).fk();
    duck(C, j);
    r.blend(C, ease(0, 0.3, u)).fk();
  }
  const w = ease(0, 0.1, t);
  if (w < 1) R.blend(r, w).fk(); else R.copy(r).fk();
  return true;
}

function climbOf(j: Jack, a: Animator, name: 'car_enter' | 'car_exit') {
  const base = a.clip(name);
  if (!base) return base;
  const kept = name === 'car_exit' ? a.clip('car_exit_passenger') : undefined;
  if (kept?.clip.door && kept.frames === base.frames) return kept;
  const y = j.seat.y, h = j.v.size.y, style = y > 0.8 ? 'tall' : h < 1.4 || h - y < 0.85 ? 'low' : '';
  const v = style ? a.clip(`${name}_${style}`) : undefined;
  return v?.clip.door && v.frames === base.frames ? v : base;
}


const lower = (j: Jack, a: Animator, poses: Float32Array) => !j.d.rattled && !brokenOff(j.d.a) && settle(R, j.view, a, poses, S.s, j.ctx.time - j.free);

function react(j: Jack, a: Animator, poses: Float32Array) {
  const t = j.ctx.time - j.free;
  if (j.free < 0 || t > REACT || j.d.rattled || brokenOff(j.d.a)) return false;
  const r = R, yaw = facing(r), rec = a.clip(j.angry ? 'jack_angry' : 'jack_fear');
  const len = rec ? Math.min(REACT, rec.clip.dur + 0.3) : REACT;
  if (a.moving && j.walked === 0) j.walked = t + 1e-3;
  const w = bump(0, 0.3, len - 0.5, len, t) * (j.walked ? 1 - ease(j.walked, j.walked + 0.25, t) : 1);
  if (w < 0.01) return false;
  if (rec) {
    const H = r.at[HIPS];
    if (!j.rest) j.rest = { x: H.x * S.s, y: (Math.min(r.at[foot(0)].y, r.at[foot(1)].y) - r.rest[foot(0)].y) * S.s, z: H.z * S.s, yaw };
    clipAt(A, rec, t / rec.clip.dur, poses);
    if (j.walked) { j.rest.x = H.x * S.s; j.rest.z = H.z * S.s; }
    place(A, S.u(j.rest.x), S.u(j.rest.y), S.u(j.rest.z), j.rest.yaw + wrap(yaw - j.rest.yaw) * ease(len - 0.6, len, t));
    r.blend(A, w).fk();
    return true;
  }
  for (let s = 0; s < 2; s++) { feet[s].copy(r.at[foot(s)]); soles[s].copy(r.world[foot(s)]); }
  if (j.angry) {
    const shake = Math.sin(t * 14);
    r.root.y -= 0.05 * w;
    torso(r, 0.22 * w, 0.08 * shake * w);
    look(r, -0.2 * w, 0.12 * Math.sin(t * 5) * w);
    r.fk();
    r.carry(CHEST, 0.24, 1.52 + 0.06 * shake, -0.36, p0);
    arm(r, 1, w, p0, turned(V(), 0.6, -1, 0.2, yaw), 1);
    swing(r, 0, w * 0.8, 0.35, 0.3, 1.2, 0.3, 0.9);
  } else {
    const tremble = Math.sin(t * 22) * 0.015;
    r.root.y -= 0.1 * w;
    r.root.add(turned(p1, 0, 0, 0.06 * w, yaw));
    torso(r, -0.12 * w, 0.2 * w);
    look(r, 0.15 * w, -0.15 * w);
    r.fk();
    for (let s = 0; s < 2; s++) {
      r.carry(CHEST, sx(s) * 0.2, 1.45 + tremble, -0.3, p0);
      arm(r, s, w, p0, turned(V(), sx(s) * 0.5, -1, 0.1, yaw), -0.2, turned(V(), 0, 0, -1, yaw));
    }
  }
  for (let s = 0; s < 2; s++) { r.reach(thigh(s), feet[s], 0.03); r.turnTo(foot(s), soles[s]); }
  r.fk();
  return true;
}

function call(j: Jack, a: Animator, poses: Float32Array) {
  if (a.cur.clip.name !== 'phone_call' || j.d.rattled) return false;
  if (j.call < 0) j.call = j.ctx.time;
  const t = j.ctx.time - j.call;
  if (t >= 0.7) { end(); return false; }
  A.read(poses, a.standing().start);
  const k = 1 - ease(0, 0.7, t), c = clav(a.held?.side ?? 1);
  for (let i = 0; i < 5; i++) R.local[c + i].slerp(A.local[c + i], k);
  R.fk();
  return true;
}

export function jackYaw(d: Driver, yaw: number) {
  const j = now;
  return j && j.d === d && !j.over ? yaw + takeYaw(j.view, homeYaw(j)) : yaw;
}
