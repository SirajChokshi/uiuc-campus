import { Quaternion, Vector3, type Object3D } from 'three/webgpu';
import { SEATS } from '../../characters/anims.ts';
import { Stage, W, arm, clamp, ease, facing, place, toward, turned, wrap } from '../../characters/climb/jack/stage.ts';
import type { Animator } from '../../characters/motion.ts';
import { CHEST, HEAD, JAW, NECK, Rig, SPINE, foot, sx, thigh, upper } from '../../characters/rig.ts';

export type Hands = 'none' | 'up' | 'stop' | 'fist' | 'beckon' | 'grab' | 'held' | 'flail' | 'shield';
type P3 = { x: number; y: number; z: number };

export class Act {
  readonly car: Object3D;
  seat: (P3 & { yaw: number }) | null = null;
  risen = 1;
  seen = false;
  kept: Rig | null = null;
  keptSize = 1;
  hands: Hands = 'none';
  w = 0;
  side = 1;
  readonly reach = { x: 0, y: 0, z: 0 };
  readonly gaze = { x: 0, y: 0, z: 0 };
  look = 0;
  lean = 0; tilt = 0;
  roof = Infinity;
  deck = false;
  t = 0;
  constructor(car: Object3D) { this.car = car; }
}

const acts = new Map<Object3D, Act>();
export function act(body: Object3D, car: Object3D) { const a = new Act(car); acts.set(body, a); return a; }
export function unact(body: Object3D) { acts.delete(body); }

const S = new Stage();
let R: Rig, B: Rig;
const V = () => new Vector3();
const at = V(), pole = V(), palm = V(), axis = V(), goal = V(), UP = new Vector3(0, 1, 0);
const q = new Quaternion();
const soles = [V(), V()], soleTurn = [new Quaternion(), new Quaternion()];

function turnBy(r: Rig, b: number, ax: Vector3, a: number) {
  r.fk1(b);
  if (Math.abs(a) > 1e-4) r.setWorld(b, q.setFromAxisAngle(ax, a).multiply(r.world[b]));
}
const tip = (r: Rig, b: number, yaw: number, a: number) => turnBy(r, b, turned(axis, -1, 0, 0, yaw), a);

function seated(k: Act, a: Animator, poses: Float32Array) {
  if (k.kept) {
    B.copy(k.kept);
    B.root.add(B.rest[0]).multiplyScalar(k.keptSize / S.s).sub(B.rest[0]);
    return B.fk();
  }
  const c = a.clip('drive'), s = k.seat!;
  if (!c) return B.copy(R).fk();
  B.read(poses, c.start);
  return place(B, S.u(s.x), S.u(s.y - SEATS.drive), S.u(s.z), s.yaw);
}

function gesture(r: Rig, k: Act, chest: number) {
  const w = k.w, t = k.t;
  if (w <= 0.002 || k.hands === 'none') return;
  S.v(goal, k.reach.x, k.reach.y, k.reach.z);
  for (let s = 0; s < 2; s++) {
    const sh = r.at[upper(s)], m = sx(s), one = s === k.side;
    turned(pole, m * 0.7, -1, 0.1, chest);
    switch (k.hands) {
      case 'up': {
        turned(at, m * 0.1, 0.12 + 0.01 * Math.sin(t * 20 + s), -0.26, chest).add(sh);
        turned(pole, m * 0.5, -1, -0.1, chest);
        arm(r, s, w, at, pole, -0.2, turned(palm, 0, 0, -1, chest));
        break;
      }
      case 'shield': {
        turned(at, -m * 0.04, one ? 0.12 : -0.08, -0.3, chest).add(sh);
        arm(r, s, w, at, pole, -0.1, turned(palm, 0, 0, -1, chest));
        break;
      }
      case 'stop': {
        if (!one) break;
        const aim = chest + clamp(wrap(toward(goal.x - sh.x, goal.z - sh.z) - chest), -0.9, 0.9);
        turned(at, 0, 0.02, -0.46, aim).add(sh);
        arm(r, s, w, at, pole, -0.2, turned(palm, 0, 0, -1, aim));
        break;
      }
      case 'fist': {
        if (!one) break;
        const beat = Math.sin(t * 17), aim = chest + clamp(wrap(toward(goal.x - sh.x, goal.z - sh.z) - chest), -0.9, 0.9);
        turned(at, 0, 0.14 + 0.05 * beat, -0.36 - 0.05 * beat, aim).add(sh);
        arm(r, s, w, at, pole, 1);
        break;
      }
      case 'beckon': {
        if (!one) break;
        const sweep = 0.5 - 0.5 * Math.cos(t * 9);
        turned(at, m * (0.05 + 0.4 * sweep), -0.12 + 0.1 * sweep, -0.48 + 0.2 * sweep, chest).add(sh);
        arm(r, s, w, at, pole, 0);
        break;
      }
      case 'grab': {
        at.copy(goal);
        if (!one) { at.y -= 0.12; at.add(turned(palm, m * 0.1, 0, 0.05, chest)); }
        arm(r, s, one ? w : w * 0.8, at, pole, 0.9);
        break;
      }
      case 'held': {
        if (one) arm(r, s, w, at.copy(goal), pole, 0.5);
        else arm(r, s, w * 0.8, turned(at, m * 0.35, -0.15, -0.2, chest).add(sh), pole, 0.2);
        break;
      }
      case 'flail': {
        const f = Math.sin(t * 13 + s * 2.4);
        turned(at, m * (0.38 + 0.06 * f), -0.05 + 0.14 * f, -0.22 + 0.1 * f, chest).add(sh);
        arm(r, s, w, at, pole, 0);
        break;
      }
      default: { const never: never = k.hands; void never; }
    }
  }
}

export const busGround = <G>(body: Object3D, ground: G): G | null => (acts.size && acts.get(body)?.deck ? null : ground);

export function busPose(fitted: boolean, body: Object3D, a: Animator, joints: ArrayLike<number>, poses: Float32Array, out: Float32Array, row: number, turn: number): boolean {
  if (!acts.size) return fitted;
  const k = acts.get(body);
  if (!k) return fitted;
  if (!R) { R = new Rig(joints); B = new Rig(joints); }
  const size = a.size > 0 ? a.size : 1;
  S.set(k.car, body, size, a.pivot * (1 - size), fitted ? 0 : turn);
  S.take(R.read(out, row));
  const r = R, sitting = a.cur.clip.name === 'drive';
  if (k.seat && sitting) {
    if (fitted || !k.seen) { (k.kept ??= new Rig(joints)).copy(r); k.keptSize = S.s; k.seen = true; }
  } else if (k.seat && k.risen < 1) {
    seated(k, a, poses);
    const u = k.risen, up = ease(0.12, 0.95, u), over = ease(0, 0.85, u);
    for (let s = 0; s < 2; s++) { soles[s].lerpVectors(B.at[foot(s)], r.at[foot(s)], ease(0.3 + s * 0.2, 0.8 + s * 0.2, u)); soles[s].y += 0.06 * Math.sin(Math.PI * ease(0.3 + s * 0.2, 0.8 + s * 0.2, u)); soleTurn[s].copy(r.world[foot(s)]); }
    const hx = B.at[0].x + (r.at[0].x - B.at[0].x) * over, hy = B.at[0].y + (r.at[0].y - B.at[0].y) * up, hz = B.at[0].z + (r.at[0].z - B.at[0].z) * over;
    B.blend(r, ease(0, 1, u));
    r.copy(B); r.root.set(hx, hy, hz).sub(r.rest[0]); r.fk();
    const yaw = facing(r), bow = Math.sin(Math.PI * clamp(u * 1.15)) * 0.55;
    tip(r, SPINE, yaw, bow * 0.6); tip(r, CHEST, yaw, bow * 0.4); tip(r, HEAD, yaw, -bow * 0.5);
    r.fk();
    const hold = 1 - ease(0.85, 1, u);
    if (hold > 0.01) {
      B.copy(r);
      for (let s = 0; s < 2; s++) { r.reach(thigh(s), soles[s]); r.turnTo(foot(s), soleTurn[s]); }
      for (let i = thigh(0); i < r.local.length; i++) r.local[i].copy(B.local[i].slerp(r.local[i], hold));
      r.fk();
    }
  }
  const over = (r.at[HEAD].y + 0.2) * S.s - k.roof;
  let duck = 0;
  if (over > 0 && !sitting) {
    duck = clamp(over, 0, 0.3) / S.s;
    for (let s = 0; s < 2; s++) { soles[s].copy(r.at[foot(s)]); soleTurn[s].copy(r.world[foot(s)]); }
    r.root.y -= duck * 0.5; r.fk();
    for (let s = 0; s < 2; s++) { r.reach(thigh(s), soles[s]); r.turnTo(foot(s), soleTurn[s]); }
  }
  const yaw = facing(r, CHEST);
  let gaze = 0;
  if (k.look > 0.002) { S.v(goal, k.gaze.x, k.gaze.y, k.gaze.z); gaze = clamp(wrap(toward(goal.x - r.at[HEAD].x, goal.z - r.at[HEAD].z) - yaw), -1.5, 1.5) * k.look; }
  const twist = clamp(gaze * 0.3, -0.4, 0.4), lean = k.lean + duck * 1.6;
  if (twist || lean || k.tilt || gaze) {
    turnBy(r, SPINE, UP, twist / 2); tip(r, SPINE, yaw, lean / 2); tip(r, SPINE, yaw - Math.PI / 2, k.tilt / 2);
    turnBy(r, CHEST, UP, twist / 2); tip(r, CHEST, yaw, lean / 2); tip(r, CHEST, yaw - Math.PI / 2, k.tilt / 2);
    const down = k.look > 0.002 ? clamp(Math.atan2(r.at[HEAD].y - goal.y, Math.max(0.6, Math.hypot(goal.x - r.at[HEAD].x, goal.z - r.at[HEAD].z))), -0.4, 0.4) * k.look : 0;
    const nod = down - lean * 0.6;
    turnBy(r, NECK, UP, (gaze - twist) * 0.4); tip(r, NECK, yaw + gaze, nod * 0.4);
    turnBy(r, HEAD, UP, (gaze - twist) * 0.6); tip(r, HEAD, yaw + gaze, nod * 0.6);
    r.fk1(JAW); r.fk();
  }
  gesture(r, k, facing(r, CHEST));
  S.put(r).write(out, row * W);
  return true;
}
