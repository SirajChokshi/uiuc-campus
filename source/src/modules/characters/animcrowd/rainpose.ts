import { Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import { cuesOf } from '../express/driver.ts';
import type { Animator } from '../motion.ts';
import { addBend, ease } from '../motionfx/pose.ts';
import type { PoseHook } from '../motionfx/registry.ts';
import { CHEST, HEAD, NECK, PARENT, Rig, SPINE, clav, fing, hand, sx, upper } from '../rig.ts';

export type Cover = 'umbrella' | 'hand' | 'hands' | 'hunch';

export interface Covered {
  kind: Cover;
  side: number;
  k: number;
  tiltX: number; tiltZ: number;
  grip: Vector3;
  seen: number;
  row: number;
  x: number; y: number; z: number; yaw: number; size: number; placed: number;
}

const on = new WeakMap<Animator, Covered>();
export const RAIN = { count: 0, frame: 0 };

export const coverOf = (a: Animator) => (RAIN.count ? on.get(a) : undefined);
export function coverHolds(a: Animator, s: number) { const c = RAIN.count ? on.get(a) : undefined; return !!c && c.k > 0 && !!FINGERS[c.kind][c.side][s]; }
export function bindCover(a: Animator, c: Covered) { on.set(a, c); c.row = -1; }
export function passCover(was: Animator, next: Animator) { const c = on.get(was); if (c && was !== next) { on.delete(was); cuesOf(was).cover = undefined; bindCover(next, c); } }
export function dropCover(a: Animator, c: Covered) { if (on.get(a) === c) { on.delete(a); cuesOf(a).cover = undefined; } }
export const newCover = (kind: Cover, side = 1): Covered => ({ kind, side, k: 0, tiltX: 0, tiltZ: 0, grip: new Vector3(), seen: -1, row: -1, x: 0, y: 0, z: 0, yaw: 0, size: 1, placed: -1 });

export function placeCover(a: Animator, x: number, y: number, z: number, rot: Quaternion, k: number) {
  if (!RAIN.count) return;
  const c = on.get(a);
  if (!c || c.kind !== 'umbrella') return;
  const s = a.size;
  c.x = x; c.y = y + a.pivot * (1 - s) * k; c.z = z; c.size = s * k; c.placed = RAIN.frame;
  c.yaw = Math.atan2(2 * (rot.x * rot.z + rot.w * rot.y), 1 - 2 * (rot.x * rot.x + rot.y * rot.y));
}

export const raised = (c: Covered) => (c.kind === 'umbrella' ? ease(0, 0.55, c.k) : ease(0, 1, c.k));
export const spread = (c: Covered) => ease(0.4, 1, c.k);

export const HOLD = { at: new Vector3(0.19, 0.17, -0.27), up: new Vector3(-0.2, 1, 0.16).normalize(), ahead: new Vector3(-0.29, 0, -0.95).normalize() };

const BIND = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(new Vector3(1, 0, 0), new Vector3(0, 0, -1), new Vector3(0, 1, 0))).invert();
const fist = [new Vector3(), new Vector3()];

const UP = new Vector3(0, 1, 0), RIGHT = new Vector3(1, 0, 0);
const q = new Quaternion(), q2 = new Quaternion(), m4 = new Matrix4();
const v = new Vector3(), w = new Vector3(), X = new Vector3(), Y = new Vector3(), Z = new Vector3();
const V = (x: number, y: number, z: number) => new Vector3(x, y, z);

function gripTurn(out: Quaternion, up: Vector3, ahead: Vector3) {
  Y.copy(up).normalize(); Z.copy(ahead).negate(); Z.addScaledVector(Y, -Z.dot(Y)).normalize(); X.crossVectors(Y, Z);
  return out.setFromRotationMatrix(m4.makeBasis(X, Y, Z));
}

export function shaft(c: Covered, out: Vector3) {
  const k = sx(c.side), open = spread(c);
  return out.set(HOLD.up.x * k + c.tiltX, 1, HOLD.up.z - c.tiltZ - (1 - open) * 0.9).normalize();
}

interface Shape {
  arms: number;
  lean: number; nod: number;
  local: Quaternion[];
  wrist: Vector3[]; turn: Quaternion[];
  anchor: number;
  rel: Float32Array;
}

let scratch: Rig | null = null;
const table: Record<Cover, (Shape | null)[]> = { umbrella: [null, null], hand: [null, null], hands: [null, null], hunch: [null, null] };

function solve(r: Rig, kind: Cover, side: number): Shape {
  const k = sx(side);
  let arms = 1 << side, lean = 0, nod = 0, shrug = 0, anchor = CHEST;
  const at = (b: number, x: number, y: number, z: number) => r.carry(b, x, y, z);
  const dir = (b: number, x: number, y: number, z: number) => V(x, y, z).applyQuaternion(r.world[b]);
  const bend = () => { addBend(r, SPINE, lean * 0.5); addBend(r, CHEST, lean * 0.5); addBend(r, NECK, nod * 0.5); addBend(r, HEAD, nod * 0.5); r.fk(); };
  switch (kind) {
    case 'umbrella': {
      r.shrug(side, 0.03, 0.08); r.fk();
      const g = gripTurn(new Quaternion(), V(HOLD.up.x * k, HOLD.up.y, HOLD.up.z), V(HOLD.ahead.x * k, HOLD.ahead.y, HOLD.ahead.z));
      const turn = g.clone().multiply(BIND), h = hand(side);
      const wrist = V(HOLD.at.x * k, HOLD.at.y, HOLD.at.z).add(r.at[CHEST]).sub(v.subVectors(fist[side], r.rest[h]).applyQuaternion(turn));
      r.arm(side, wrist, V(k * 0.8, -1, 0.3), V(-k, 0, 0).applyQuaternion(turn));
      r.setWorld(h, turn); r.grip(side, 0.75); r.fk();
      break;
    }
    case 'hand': {
      lean = 0.1; nod = 0.12; shrug = 0.12; anchor = HEAD; bend();
      r.shrug(side, shrug, 0.1); r.fk();
      r.arm(side, at(HEAD, k * 0.1, 1.75, -0.19), dir(CHEST, k * 0.45, -1, -0.5), dir(HEAD, 0, -1, 0.3), dir(HEAD, -k, 0.1, -0.2));
      r.grip(side, 0.05); r.fk();
      break;
    }
    case 'hands': {
      arms = 3; lean = 0.1; nod = 0.1; shrug = 0.14; anchor = HEAD; bend();
      for (const s of [0, 1]) {
        const j = sx(s);
        r.shrug(s, shrug, 0.1); r.fk();
        r.arm(s, at(HEAD, j * 0.12, 1.78 + s * 0.02, -0.04), dir(CHEST, j * 1, -0.5, -0.4), dir(HEAD, -j * 0.2, -1, 0.1), dir(HEAD, -j, 0.15, -0.2));
        r.grip(s, 0.08);
      }
      r.fk();
      break;
    }
    case 'hunch': {
      arms = 3; lean = 0.16; nod = 0.2; shrug = 0.2; bend();
      for (const s of [0, 1]) r.shrug(s, shrug, 0.15);
      r.fk();
      r.arm(0, at(CHEST, 0.1, 1.17, -0.15), dir(CHEST, -0.6, -1, 0.2), dir(CHEST, 0, 0.2, 1), dir(CHEST, 1, 0.3, 0.3));
      r.arm(1, at(CHEST, -0.11, 1.2, -0.19), dir(CHEST, 0.6, -1, 0.2), dir(CHEST, 0, -0.2, 1), dir(CHEST, -1, 0.25, 0.4));
      r.grip(0, 0.3); r.grip(1, 0.3); r.fk();
      break;
    }
    default: { const never: never = kind; return never; }
  }
  const inv = r.world[anchor].clone().invert();
  const wrist = [0, 1].map((s) => r.at[hand(s)].clone().sub(r.at[anchor]).applyQuaternion(inv));
  const turn = [0, 1].map((s) => inv.clone().multiply(r.world[hand(s)]));
  const rel = new Float32Array(16 * 8);
  for (let i = 6; i < 16; i++) {
    r.world[i].toArray(rel, i * 8);
    v.copy(r.rest[i]).applyQuaternion(r.world[i]).negate().add(r.at[i]).sub(r.at[anchor]).toArray(rel, i * 8 + 4);
  }
  return { arms, lean, nod, local: r.local.map((l) => l.clone()), wrist, turn, anchor, rel };
}

export function prepareCover(joints: ArrayLike<number>, idle: (r: Rig) => void) {
  const r = (scratch = new Rig(joints));
  for (const s of [0, 1]) { fist[s].copy(r.rest[hand(s)]).lerp(r.rest[fing(s)], 0.85); fist[s].x -= sx(s) * 0.03; }
  for (const kind of ['umbrella', 'hand', 'hands', 'hunch'] as Cover[]) for (const s of [0, 1]) {
    idle(r.reset()); r.fk();
    for (let i = 0; i <= HEAD; i++) r.local[i].identity();
    r.fk();
    table[kind][s] = solve(r, kind, s);
  }
}

const ahead = new Vector3(), up = new Vector3(), goal = new Vector3(), turn = new Quaternion();
const kept = [new Quaternion(), new Quaternion(), new Quaternion(), new Quaternion(), new Quaternion()];

export function cover(r: Rig, c: Covered, exact: boolean) {
  const S = table[c.kind][c.side], k = raised(c);
  if (!S || k <= 0.001) return;
  if (S.lean) { addBend(r, SPINE, S.lean * 0.5 * k); addBend(r, CHEST, S.lean * 0.5 * k); addBend(r, NECK, S.nod * 0.5 * k); addBend(r, HEAD, S.nod * 0.5 * k); }
  for (let i = SPINE; i < 16; i++) r.fk1(i);
  for (let s = 0; s < 2; s++) {
    if (!(S.arms & (1 << s))) continue;
    const a = clav(s);
    for (let i = 0; i < 5; i++) { kept[i].copy(r.local[a + i]); r.local[a + i].copy(S.local[a + i]); r.fk1(a + i); }
    if (c.kind === 'umbrella') {
      const j = sx(s);
      v.set(0, 0, -1).applyQuaternion(r.world[CHEST]);
      const face = q2.setFromAxisAngle(UP, Math.atan2(-v.x, -v.z) * 0.5);
      ahead.set(HOLD.ahead.x * j, HOLD.ahead.y, HOLD.ahead.z).applyQuaternion(face);
      gripTurn(turn, shaft(c, up), ahead).multiply(BIND);
      goal.set(HOLD.at.x * j, HOLD.at.y - (1 - spread(c)) * 0.08, HOLD.at.z).applyQuaternion(face).add(r.at[CHEST]);
      goal.sub(w.subVectors(fist[s], r.rest[hand(s)]).applyQuaternion(turn));
      r.reach(upper(s), goal, 0); r.setWorld(hand(s), turn); r.fk1(fing(s));
    } else if (exact && S.anchor === HEAD) {
      goal.copy(S.wrist[s]).applyQuaternion(r.world[HEAD]).add(r.at[HEAD]);
      turn.multiplyQuaternions(r.world[HEAD], S.turn[s]);
      r.reach(upper(s), goal, 0); r.setWorld(hand(s), turn); r.fk1(fing(s));
    }
    if (k < 0.999) for (let i = 0; i < 5; i++) { r.local[a + i].copy(kept[i].slerp(r.local[a + i], k)); r.fk1(a + i); }
  }
}

export function gripIn(data: Float32Array, o: number, s: number, out: Vector3) {
  const b = o + hand(s) * 8;
  out.copy(fist[s]).applyQuaternion(q.fromArray(data, b));
  out.x += data[b + 4]; out.y += data[b + 5]; out.z += data[b + 6];
  return out;
}

export const coverHook = (): PoseHook => (r, f) => {
  if (!RAIN.count) return;
  const c = on.get(f.animator);
  if (!c || c.k <= 0) { if (!f.animator.hero) { cuesOf(f.animator).cover = undefined; } return; }
  cuesOf(f.animator).cover = c.k > 0.3 ? FINGERS[c.kind][c.side] : undefined;
  cover(r, c, true);
  c.grip.copy(fist[c.side]).sub(r.rest[hand(c.side)]).applyQuaternion(r.world[hand(c.side)]).add(r.at[hand(c.side)]);
  c.seen = RAIN.frame; c.row = -1;
};

export function coverRow(a: Animator, data: Float32Array, o = 0, near = false) {
  if (!RAIN.count || !scratch) return data;
  const c = on.get(a);
  if (!c || c.k <= 0) return data;
  const S = table[c.kind][c.side];
  if (!S) return data;
  const r = scratch;
  if (!near && c.k >= 1) {
    if (S.lean) {
      q.setFromAxisAngle(RIGHT, -S.lean * 0.7);
      const b = o + SPINE * 8;
      v.copy(r.rest[SPINE]).applyQuaternion(q2.fromArray(data, b)); v.x += data[b + 4]; v.y += data[b + 5]; v.z += data[b + 6];
      for (let i = SPINE; i < 16; i++) {
        if (i >= 6 && S.arms & (i < 11 ? 1 : 2)) continue;
        const t = o + i * 8;
        q2.fromArray(data, t).premultiply(q).toArray(data, t);
        w.fromArray(data, t + 4).sub(v).applyQuaternion(q).add(v).toArray(data, t + 4);
      }
    }
    const b = o + S.anchor * 8;
    v.copy(r.rest[S.anchor]).applyQuaternion(q.fromArray(data, b));
    const x = v.x + data[b + 4], y = v.y + data[b + 5], z = v.z + data[b + 6], F = S.rel;
    for (let i = S.arms & 1 ? 6 : 11, end = S.arms & 2 ? 16 : 11; i < end; i++) {
      const t = o + i * 8, f = i * 8;
      data[t] = F[f]; data[t + 1] = F[f + 1]; data[t + 2] = F[f + 2]; data[t + 3] = F[f + 3];
      data[t + 4] = F[f + 4] + x; data[t + 5] = F[f + 5] + y; data[t + 6] = F[f + 6] + z;
    }
  } else {
    for (let i = 0; i < 16; i++) {
      const t = o + i * 8, p = PARENT[i];
      r.world[i].fromArray(data, t);
      r.at[i].copy(r.rest[i]).applyQuaternion(r.world[i]); r.at[i].x += data[t + 4]; r.at[i].y += data[t + 5]; r.at[i].z += data[t + 6];
      if (p < 0) r.local[i].copy(r.world[i]); else r.local[i].copy(q.copy(r.world[p]).invert()).multiply(r.world[i]);
    }
    cover(r, c, near);
    for (let i = SPINE; i < 16; i++) {
      const t = o + i * 8;
      r.world[i].toArray(data, t);
      v.copy(r.rest[i]).applyQuaternion(r.world[i]).negate().add(r.at[i]).toArray(data, t + 4);
    }
  }
  if (near) cuesOf(a).cover = c.k > 0.3 ? FINGERS[c.kind][c.side] : undefined;
  if (c.kind === 'umbrella') { gripIn(data, o, c.side, c.grip); c.seen = RAIN.frame; c.row = near ? o : -1; }
  return data;
}

type Fingers = 'bar' | 'flat' | 'loose' | undefined;
const FINGERS: Record<Cover, Fingers[][]> = {
  umbrella: [['bar', undefined], [undefined, 'bar']], hand: [['flat', undefined], [undefined, 'flat']],
  hands: [['flat', 'flat'], ['flat', 'flat']], hunch: [['loose', 'loose'], ['loose', 'loose']],
};
