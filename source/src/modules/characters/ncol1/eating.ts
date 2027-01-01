
import { Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import type { Clip } from '../anims.ts';
import { addBend, arm, bump, ease } from '../motionfx/pose.ts';
import type { PoseFrame } from '../motionfx/registry.ts';
import { CHEST, HEAD, JAW, NECK, SPINE, fing, hand, sx, type Rig } from '../rig.ts';

type V = [number, number, number];
const v = (a: V) => new Vector3(a[0], a[1], a[2]);

interface Grip {
  hold: V;
  edge: V;
  seat: V;
  curl: number;
  high: [V, V];
  fingers: V; palm: V;
  dish?: 'sticks' | 'pinch';
}

const UNDER = { fingers: [-0.55, 0.6, -0.55] as V, palm: [-0.6, 0.6, 0.5] as V };
const FLAT: [V, V] = [[-0.55, -0.1, 1], [0.1, 1, 0.15]];
const CUP = { ...UNDER, high: FLAT, seat: [0.09, 0.045, 0] as V, curl: 0.6 };
const PINCHED = { ...UNDER, high: FLAT, seat: [0.11, 0.016, 0] as V, curl: 0.45 };
const DISC = { fingers: [-0.6, 0.75, 0.2] as V, palm: [-0.6, -0.4, 0.7] as V, seat: [0.115, 0.014, 0] as V, curl: 0.45, high: [[-0.6, -0.4, 0.7], [-0.7, 0.5, 0.5]] as [V, V] };
const DISH = { fingers: [0.6, 0, -0.8] as V, palm: [0, 1, 0] as V, seat: [0.075, 0.022, 0] as V, curl: 0.12, high: [[0, 0, 1], [0, 1, 0]] as [V, V] };

export const GRIPS: Record<string, Grip> = {
  burger: { ...CUP, hold: [0.012, -0.015, -0.015], edge: [-0.01, 0.005, 0.05], seat: [0.09, 0.05, 0] },
  sub: { ...CUP, hold: [0, -0.008, -0.05], edge: [0, 0.005, 0.095], seat: [0.09, 0.04, 0], curl: 0.65 },
  wrap: { ...CUP, hold: [0, 0, -0.04], edge: [0, 0, 0.09], seat: [0.09, 0.045, 0], curl: 0.7 },
  slice: { ...PINCHED, hold: [0, -0.006, -0.03], edge: [0, 0, 0.1] },
  bar: { ...PINCHED, hold: [0, -0.008, -0.03], edge: [0, 0, 0.058] },
  donut: { ...DISC, hold: [0.01, -0.035, 0], edge: [-0.01, 0.048, 0] },
  cookie: { ...DISC, hold: [0.01, -0.03, 0], edge: [-0.01, 0.043, 0] },
  cone: { hold: [0, -0.01, 0], edge: [-0.012, 0.05, 0.034], seat: [0.085, 0.04, 0], curl: 0.8, high: [[-0.3, -0.5, 1], [-0.15, 1, 0.5]], fingers: [-0.6, 0.5, -0.6], palm: [-0.6, 0.2, 0.7] },
  apple: { ...CUP, hold: [0, 0, 0], edge: [-0.01, 0.005, 0.036], seat: [0.085, 0.05, 0], curl: 0.55 },
  box: { ...DISH, hold: [0, -0.042, 0], edge: [0, 0.055, 0], dish: 'sticks' },
  chicken: { ...DISH, hold: [0, -0.045, 0], edge: [0.01, 0.06, 0], dish: 'pinch' },
  fries: { hold: [0, -0.03, 0], edge: [0.01, 0.085, 0], fingers: [0.4, 0, -1], palm: [1, 0, 0.4], seat: [0.085, 0.06, 0], curl: 0.45, high: DISH.high, dish: 'pinch' },
};
const CARRY = { fingers: [-0.45, 0.25, -0.85] as V, palm: [-0.7, 0.65, 0.2] as V };

export const LENGTH = 3.5;
export const liftOf = (t: number) => Math.max(bump(0.35, 0.95, 1.2, 1.6, t), bump(1.9, 2.4, 2.65, 3.25, t));
export const leftOf = (t: number) => 1 - 0.15 * ease(1.1, 1.3, t) - 0.15 * ease(2.55, 2.75, t);

export function eatingClip(name: string, library: readonly Clip[]): Clip | null {
  const idle = library.find((c) => c.name === 'idle');
  if (!idle) return null;
  return { name, dur: LENGTH, loop: false, fade: 0.25, upper: true, impact: 1.0, planted: idle.planted, frames: 8, pose(r) { idle.pose(r, 0); } };
}

const X = new Vector3(), Y = new Vector3(), Z = new Vector3(), M = new Matrix4();
function frame(out: Quaternion, a: Vector3, b: Vector3) {
  Y.copy(a).normalize(); X.copy(b).addScaledVector(Y, -b.dot(Y)).normalize(); Z.crossVectors(X, Y);
  return out.setFromRotationMatrix(M.makeBasis(X, Y, Z));
}
function onto(out: Quaternion, a0: Vector3, b0: Vector3, a1: Vector3, b1: Vector3) {
  const q0 = frame(new Quaternion(), a0, b0).invert();
  return frame(out, a1, b1).multiply(q0);
}
const UP = new Vector3(0, 1, 0), DOWN = new Vector3(0, -1, 0), FWD = new Vector3(0, 0, 1);

interface Fit { g: Grip; side: number; turn: Quaternion; seat: Vector3; hold: Vector3; edge: Vector3; low: Quaternion; high: Quaternion }
const fits = new Map<string, Fit>();
function fit(kind: string): Fit | null {
  let f = fits.get(kind);
  if (f) return f;
  const g = GRIPS[kind];
  if (!g) return null;
  const side = g.dish ? 0 : 1, k = sx(side), [a, o, t] = g.seat;
  f = {
    g, side, hold: v(g.hold), edge: v(g.edge), seat: new Vector3(-k * o, -a, -t),
    turn: new Quaternion(), low: new Quaternion(),
    high: onto(new Quaternion(), FWD, UP, v(g.high[0]), v(g.high[1])),
  };
  const inward = new Vector3(-k, 0, 0), grip = onto(new Quaternion(), DOWN, inward, v(g.fingers), v(g.palm));
  f.turn.copy(grip).invert().multiply(f.high);
  if (g.dish) f.low.copy(f.high);
  else f.low.copy(onto(new Quaternion(), DOWN, inward, v(CARRY.fingers), v(CARRY.palm))).multiply(f.turn);
  fits.set(kind, f);
  return f;
}

export interface Served {
  at: Vector3; turn: Quaternion; scale: number;
  mouth: Vector3;
  tip: Vector3; aim: Quaternion; bite: boolean;
}
const out: Served = { at: new Vector3(), turn: new Quaternion(), scale: 1, mouth: new Vector3(), tip: new Vector3(), aim: new Quaternion(), bite: false };

let now: Fit | null = null, posed = false, size = 1;
const food = new Vector3(), turn = new Quaternion(), tip = new Vector3(), aim = new Quaternion(), lips = new Vector3();
let fed = false;

export function eat(kind: string | null, scale = 1) {
  now = kind ? fit(kind) : null; posed = false; size = scale;
  return !!now;
}

export const dishOf = (kind: string) => GRIPS[kind]?.dish;

export const mouthOf = (r: Rig, o: Vector3) => r.carry(HEAD, 0, r.rest[HEAD].y - 0.025, r.rest[HEAD].z - 0.1, o);

const body = new Quaternion(), want = new Quaternion(), hq = new Quaternion(), inv = new Quaternion(), qa = new Quaternion();
const goal = new Vector3(), wrist = new Vector3(), elbow = new Vector3(), palm = new Vector3(), point = new Vector3(), a = new Vector3(), b = new Vector3(), c = new Vector3();
const PINCH = new Vector3(-0.03, -0.1, -0.015);

function heading(r: Rig, q: Quaternion) {
  c.set(1, 0, 0).applyQuaternion(r.world[CHEST]);
  return q.setFromAxisAngle(UP, Math.atan2(-c.z, c.x));
}
const before = (r: Rig, x: number, y: number, z: number, o: Vector3) => o.set(x, y, z).applyQuaternion(body).add(r.at[CHEST]);

function put(r: Rig, s: number, w: number, at: Vector3, seat: Vector3, q: Quaternion, bend: Vector3, curl: number) {
  wrist.copy(seat).applyQuaternion(q).negate().add(at);
  palm.set(-sx(s), 0, 0).applyQuaternion(q); point.copy(DOWN).applyQuaternion(q);
  arm(r, s, w, wrist, bend, palm, point, curl);
  hq.slerpQuaternions(r.world[hand(s)], q, w);
  r.setWorld(hand(s), hq); r.fk1(fing(s));
}
function follow(r: Rig, f: Fit) {
  const h = hand(f.side);
  turn.multiplyQuaternions(r.world[h], f.turn);
  food.copy(f.seat).applyQuaternion(r.world[h]).add(r.at[h]).sub(c.copy(f.hold).multiplyScalar(size).applyQuaternion(turn));
}

export function poseEating(r: Rig, fr: PoseFrame) {
  const f = now, L = fr.animator.layer;
  if (!f || !L) return;
  const t = L.at * L.rate, w = L.w, k = liftOf(t);
  const chew = Math.max(bump(1.15, 1.3, 1.8, 2.0, t), bump(2.6, 2.75, 3.1, 3.3, t));
  const gape = Math.max(bump(0.7, 0.95, 1.05, 1.2, t), bump(2.15, 2.4, 2.5, 2.65, t));
  const tug = Math.max(bump(1.05, 1.15, 1.15, 1.35, t), bump(2.5, 2.6, 2.6, 2.8, t));
  const dish = f.g.dish;
  addBend(r, SPINE, (dish ? 0.1 : 0.05) * k * w);
  addBend(r, NECK, ((dish ? 0.16 : 0.1) * k - 0.05 * tug) * w);
  addBend(r, HEAD, ((dish ? 0.1 : 0.06) * k + 0.08 * (1 - k)) * w, 0, dish ? 0 : -0.08 * k * w);
  addBend(r, JAW, (0.22 * gape + 0.07 * chew * (0.5 + 0.5 * Math.sin(t * 22))) * w);
  r.fk(SPINE);
  heading(r, body);
  mouthOf(r, lips);
  inv.copy(f.turn).invert();

  if (!dish) {
    want.slerpQuaternions(f.low, f.high, k).premultiply(body);
    const left = leftOf(t);
    before(r, 0.08, 0.08, -0.34, a);
    b.copy(lips).add(c.set(0, -0.005, 0.012).applyQuaternion(r.world[HEAD]));
    a.lerp(b, k);
    c.subVectors(f.edge, f.hold).multiplyScalar(size * left).applyQuaternion(want);
    goal.subVectors(a, c);
    qa.multiplyQuaternions(want, inv);
    elbow.set(0.5, -1, 0.1 + 0.3 * (1 - k)).applyQuaternion(body);
    put(r, 1, w, goal, f.seat, qa, elbow, f.g.curl);
    follow(r, f);
    fed = false;
  } else {
    want.multiplyQuaternions(body, f.low);
    before(r, -0.03 + 0.01 * k, 0.03 + 0.08 * k, -0.38 + 0.06 * k, goal);
    qa.multiplyQuaternions(want, inv);
    elbow.set(-0.6, -1, 0.3).applyQuaternion(body);
    put(r, 0, w, goal, f.seat, qa, elbow, f.g.curl);
    follow(r, f);

    const reach = dish === 'sticks' ? 0.12 : 0.045;
    const dip = Math.max(bump(0.1, 0.3, 0.35, 0.5, t), bump(1.6, 1.8, 1.9, 2.05, t));
    a.copy(f.edge).multiplyScalar(size).applyQuaternion(turn).add(food);
    a.y += 0.05 - 0.06 * dip;
    b.copy(lips).add(c.set(0, -0.005, 0.008).applyQuaternion(r.world[HEAD]));
    tip.lerpVectors(a, b, k);
    tip.y += 0.03 * Math.sin(Math.PI * k);
    point.set(-0.55, -0.2, -0.8).normalize().lerp(c.set(-0.65, 0.6, 0.4).normalize(), k).normalize().applyQuaternion(body);
    const dir = dirv.copy(point);
    goal.copy(tip).addScaledVector(dir, -reach);
    c.set(-0.3, -0.8, 0.4).lerp(palm.set(-0.5, 0.1, 0.8), k).applyQuaternion(body);
    onto(qa, DOWN, LEFT, dir, c);
    elbow.set(0.6, -1, 0.2).applyQuaternion(body);
    put(r, 1, w, goal, PINCH, qa, elbow, 0.6);
    const h = hand(1);
    aim.copy(onto(qa, FWD, UP, c.copy(DOWN).applyQuaternion(r.world[h]), dir2.copy(UP)));
    tip.copy(PINCH).applyQuaternion(r.world[h]).add(r.at[h]).addScaledVector(c, reach);
    fed = (t > 0.3 && t < 1.15) || (t > 1.8 && t < 2.6);
  }
  posed = true;
}
const LEFT = new Vector3(-1, 0, 0), dirv = new Vector3(), dir2 = new Vector3();

const origin = new Vector3(), yawq = new Quaternion();
const world = (o: Vector3, p: Vector3, fr: PoseFrame) => o.copy(p).multiplyScalar(fr.scale).applyAxisAngle(UP, fr.yaw).add(origin);

export function served(r: Rig, fr: PoseFrame): Served | null {
  if (!now || !posed) return null;
  posed = false;
  follow(r, now);
  origin.set(fr.x, fr.y, fr.z); yawq.setFromAxisAngle(UP, fr.yaw);
  world(out.at, food, fr); out.turn.multiplyQuaternions(yawq, turn);
  world(out.mouth, mouthOf(r, lips), fr);
  world(out.tip, tip, fr); out.aim.multiplyQuaternions(yawq, aim);
  out.scale = size * fr.scale; out.bite = fed;
  return out;
}
