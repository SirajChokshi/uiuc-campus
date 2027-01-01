import { Quaternion, Vector3, type Object3D } from 'three/webgpu';
import { SEATS } from '../../characters/anims.ts';
import { depth, type Seated } from '../../characters/cabinfit/fit.ts';
import type { Occupant } from '../../characters/cabinfit/occupant.ts';
import type { CabinHold, CabinSpace } from '../../characters/cabinfit/types.ts';
import { Stage, W, clamp, ease, facing, toward, turned, wrap } from '../../characters/climb/jack/stage.ts';
import { cuesOf } from '../../characters/express/driver.ts';
import type { Animator } from '../../characters/motion.ts';
import { CHEST, HEAD, JAW, NECK, Rig, SPINE, clav, fing, fore, hand, sx, thigh, upper } from '../../characters/rig.ts';
import type { Style } from '../carin/api.ts';
import type { Posed } from '../carin/pose.ts';
import type { Car } from '../vehicle.ts';
import type { Reaction } from './react.ts';
import { coverTheftOff } from '../peaceful-cover/off.ts';

export interface Alarmed {
  v: Car;
  how: Reaction;
  t: number;
  w: number;
  yaw: number;
  free: number;
  heir: Object3D | null;
  gone: number;
  fade: number;
  waits?: boolean;
  clock?: number;
}

export const GIVE: Record<Style, number> = { haul: 0.4, pushed: 0.42, yield: 0.34, scramble: 0.32 };

type Peek = { fit: Seated | null; hold: CabinHold | null };

let now: Alarmed | null = null;
const shown = Array.from({ length: thigh(0) }, () => new Quaternion());
let drawn = false;
let cabinOf: CabinSpace | null = null, fitOf: Seated | null = null;
export function showAlarm(a: Alarmed | null) { now = coverTheftOff() ? null : a; drawn = false; cabinOf = fitOf = null; }
export const alarming = () => now !== null;

const S = new Stage();
let R: Rig, B: Rig;
const V = () => new Vector3();
const q = new Quaternion(), q2 = new Quaternion(), axis = V(), UP = new Vector3(0, 1, 0);
const at = V(), pole = V(), palm = V(), point = V(), hub = V(), o = V();
const wrists = [V(), V()], grips = [new Quaternion(), new Quaternion()];

let room: CabinSpace | null = null;

function turnBy(r: Rig, b: number, ax: Vector3, a: number) {
  r.fk1(b);
  if (Math.abs(a) > 1e-5) r.setWorld(b, q2.setFromAxisAngle(ax, a).multiply(r.world[b]));
}
const tip = (r: Rig, b: number, yaw: number, a: number) => turnBy(r, b, turned(axis, -1, 0, 0, yaw), a);

function inside(p: Vector3, up: number) {
  const c = room, k = S.s;
  if (!c) return p;
  let x = (p.x - o.x) * k, y = (p.y - o.y) * k, z = (p.z - o.z) * k;
  if (!c.open) {
    for (let i = 0; i < 6 && depth(c.top, x, z) - up - 0.03 < y; i++) x *= 0.85;
    y = Math.min(y, depth(c.top, x, z) - up - 0.03);
  }
  x = clamp(x, Math.min(0, depth(c.left, z, y) + 0.1), Math.max(0, depth(c.right, z, y) - 0.1));
  z = Math.max(z, Math.min(0, depth(c.front, x, y) + 0.08));
  return p.set(o.x + x / k, o.y + y / k, o.z + z / k);
}

function reachTo(r: Rig, s: number, grip: number, aim: Vector3 | undefined, fingers?: Vector3) {
  const sh = r.at[upper(s)], L = (r.len(upper(s), fore(s)) + r.len(fore(s), hand(s))) * 0.95;
  at.sub(sh).clampLength(0.12, L).add(sh);
  r.arm(s, at.clone(), pole, aim, fingers);
  r.grip(s, grip); r.fk1(fing(s));
}

function react(r: Rig, a: Alarmed, f: Seated | null) {
  const { gesture, temper } = a.how, t = a.t;
  for (let s = 0; s < 2; s++) { wrists[s].copy(r.at[hand(s)]); grips[s].copy(r.world[hand(s)]); }
  const base = facing(r, HEAD);
  const gaze = clamp(wrap(a.yaw - base), -1.75, 1.75);
  const jolt = Math.sin(Math.PI * clamp(t / 0.35));
  const twist = clamp(gaze * 0.28, -0.45, 0.45) * (gesture === 'honk' ? 0.6 : 1);

  let lean = temper === 'timid' ? -0.1 - 0.08 * jolt : temper === 'bold' ? 0.12 : -0.04 - 0.05 * jolt;
  let way = a.yaw;
  if (gesture === 'honk') { lean = 0.1; way = 0; }
  turnBy(r, SPINE, UP, twist * 0.45); tip(r, SPINE, way, lean * 0.45);
  turnBy(r, CHEST, UP, twist * 0.55); tip(r, CHEST, way, lean * 0.55);
  const shake = gesture === 'fist' ? 0.06 * Math.sin(t * 13) : 0, nod = a.how.shouts ? 0.05 * Math.sin(t * 11) * (1 - ease(0.6, 1.2, t)) : 0;
  const head = clamp(gaze - twist, -1.35, 1.35) + shake;
  const down = clamp(((r.at[HEAD].y * S.s) - 1.5) * 0.6, 0, 0.25);
  turnBy(r, NECK, UP, head * 0.4); tip(r, NECK, a.yaw, -0.04 + nod + down * 0.4);
  turnBy(r, HEAD, UP, head * 0.6); tip(r, HEAD, a.yaw, -0.1 + nod + down * 0.6);
  r.fk1(JAW);
  r.fk();

  if (f?.wheel) hub.set(o.x + f.wheel.at.x, o.y + f.wheel.at.y - SEATS.drive, o.z + f.wheel.at.z);
  else hub.addVectors(wrists[0], wrists[1]).multiplyScalar(0.5);
  const chest = facing(r, CHEST), aim = clamp(a.yaw, -1.3, 1.3), reach = clamp(a.yaw * 0.4, -0.6, 0.6);
  const free = a.free;
  const shiver = Math.sin(t * 24) * 0.008, beat = Math.sin(t * 16);

  for (let s = 0; s < 2; s++) {
    const sh = r.at[upper(s)], k = sx(s);
    if (gesture === 'hands') {
      turned(at, k * 0.13, 0.14 + shiver, -0.2, chest).add(sh);
      inside(at, 0.15);
      turned(pole, k * 0.7, -1, 0, chest);
      reachTo(r, s, -0.2, turned(palm, 0, 0, -1, chest), turned(point, k * 0.15, 1, 0, chest));
    } else if (s !== free || gesture === 'watch') {
      r.reach(upper(s), wrists[s], 0); r.turnTo(hand(s), grips[s]);
    } else if (gesture === 'hold') {
      turned(at, -k * 0.08, 0.14, -0.32, reach).add(sh);
      inside(at, 0.15);
      turned(pole, k * 0.6, -1, 0.2, chest);
      reachTo(r, s, -0.2, turned(palm, 0, 0, -1, aim), turned(point, 0, 1, 0, aim));
    } else if (gesture === 'fist') {
      turned(at, -k * 0.08, 0.17 + 0.04 * beat, -0.3 - 0.04 * beat, reach).add(sh);
      inside(at, 0.09);
      turned(pole, k * 0.6, -1, 0.2, chest);
      reachTo(r, s, 1, undefined);
    } else {
      at.copy(hub); at.y += 0.04 + 0.015 * Math.max(0, beat); at.z += 0.08; at.x += k * 0.03;
      turned(pole, k * 0.7, -1, 0.2, chest);
      reachTo(r, s, -0.1, palm.set(0, -0.3, -1), point.set(-k * 0.4, 1, 0));
    }
  }
}

function faceOf(a: Alarmed) {
  const g = a.how.gesture, t = a.how.temper;
  return g === 'hands' ? 'jack_fear' : g === 'fist' ? 'jack_angry' : g === 'hold' ? 'calm_down' : t === 'bold' ? 'angry' : t === 'timid' ? 'cower' : 'gasp';
}

function lay(r: Rig, a: Alarmed) {
  const seat = a.v.cabin?.seats[0]?.at ?? a.v.seat, f = fitOf, c = cabinOf;
  S.v(o, seat.x, seat.y, seat.z);
  room = c && f ? (f.tight && c.spare ? c.spare : c) : c;
  B.copy(r).fk();
  react(B, a, f);
  const look = a.w * ease(0, 0.16, a.t), arms = a.w * ease(0.04, 0.28, a.t);
  for (let i = SPINE; i < clav(0); i++) r.local[i].slerp(B.local[i], look);
  for (let i = clav(0); i < thigh(0); i++) r.local[i].slerp(B.local[i], arms);
  r.fk();
  shown[SPINE].copy(r.world[SPINE]);
  for (let i = SPINE + 1; i < shown.length; i++) shown[i].copy(r.local[i]);
  drawn = true;
}

function learn(cabin: Occupant | null) {
  const peek = cabin as unknown as Peek | null;
  if (peek?.fit && peek.hold?.space) { fitOf = peek.fit; cabinOf = peek.hold.space; }
}

function carryOver(r: Rig, k: number) {
  if (k <= 0.002 || !drawn) return false;
  q.copy(r.world[0]).invert().multiply(shown[SPINE]);
  r.local[SPINE].slerp(q, k);
  for (let i = SPINE + 1; i < shown.length; i++) r.local[i].slerp(shown[i], k);
  r.fk();
  return true;
}

export function alarmInto(r: Rig, body: Object3D, p: Posed, cabin: Occupant | null) {
  const a = now;
  if (!a || a.heir !== body) return undefined;
  if (!B) B = new Rig(r.rest.flatMap((v) => v.toArray()));
  a.clock = p.t;
  if (a.waits && p.t <= 0) {
    learn(cabin);
    S.s = p.s;
    lay(r, a);
    return a.t > 0.05 ? faceOf(a) : undefined;
  }
  const k = 1 - ease(0, GIVE[p.j.plan.style] ?? 0.35, p.t);
  return carryOver(r, k * (1 - clamp(p.j.struggle * 3))) && k > 0.5 ? faceOf(a) : undefined;
}

export function alarmPose(fitted: boolean, body: Object3D, an: Animator, joints: ArrayLike<number>, out: Float32Array, row: number, turn: number, cabin: Occupant | null, dist: number) {
  const a = now;
  if (!a || dist > 40) return fitted;
  const heir = a.heir === body;
  if (!heir && (a.heir || body !== a.v.rider?.object || a.v.riderMine)) return fitted;
  if (!R) R = new Rig(joints);
  if (!B) B = new Rig(joints);
  const size = an.size > 0 ? an.size : 1;
  S.set(a.v.object, body, size, an.pivot * (1 - size), fitted ? 0 : turn);
  S.take(R.read(out, row));
  if (heir) { if (!carryOver(R, 1 - ease(0, a.fade, a.gone))) return fitted; }
  else {
    if (fitted) learn(cabin);
    lay(R, a);
    if (a.w > 0.5) { const c = cuesOf(an); c.pose = faceOf(a); c.posed = 0.2; }
  }
  S.put(R).write(out, row * W);
  return true;
}
