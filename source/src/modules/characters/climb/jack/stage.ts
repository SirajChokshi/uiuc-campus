import { Euler, Matrix4, Quaternion, Vector3, type Object3D } from 'three/webgpu';
import { CHEST, HEAD, HIPS, NECK, NB, Rig, SPINE, clav, foot, fore, hand, shin, sx, thigh, toe, upper } from '../../rig.ts';

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const ease = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const bump = (a: number, b: number, c: number, d: number, x: number) => ease(a, b, x) * (1 - ease(c, d, x));
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
export const UP = new Vector3(0, 1, 0);

export function keys(t: number, k: readonly number[]) {
  const n = k.length >> 1;
  if (t <= k[0]) return k[1];
  if (t >= k[2 * n - 2]) return k[2 * n - 1];
  let i = 0;
  while (t > k[2 * i + 2]) i++;
  const T = (j: number) => k[2 * j], Y = (j: number) => k[2 * j + 1];
  const slope = (j: number) => {
    if (j <= 0 || j >= n - 1) return 0;
    const a = (Y(j) - Y(j - 1)) / (T(j) - T(j - 1)), b = (Y(j + 1) - Y(j)) / (T(j + 1) - T(j));
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  };
  const h = T(i + 1) - T(i), u = (t - T(i)) / h, u2 = u * u, u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * Y(i) + (u3 - 2 * u2 + u) * h * slope(i) + (3 * u2 - 2 * u3) * Y(i + 1) + (u3 - u2) * h * slope(i + 1);
}

const e = new Euler(), q = new Quaternion(), q2 = new Quaternion();
const va = new Vector3(), vb = new Vector3(), vc = new Vector3(), vd = new Vector3();
const M = new Matrix4(), N = new Matrix4(), sc = new Vector3();

export function bend(r: Rig, i: number, lean: number, turn = 0, tilt = 0) {
  if (lean || turn || tilt) r.local[i].multiply(q.setFromEuler(e.set(-lean, turn, -tilt, 'YXZ')));
}
export function torso(r: Rig, lean: number, turn = 0, tilt = 0) { bend(r, SPINE, lean / 2, turn / 2, tilt / 2); bend(r, CHEST, lean / 2, turn / 2, tilt / 2); }
export function look(r: Rig, down: number, turn = 0, tilt = 0) { bend(r, NECK, down * 0.4, turn * 0.4, tilt * 0.4); bend(r, HEAD, down * 0.6, turn * 0.6, tilt * 0.6); }

export function spin(r: Rig, yaw: number) { r.local[HIPS].premultiply(q.setFromAxisAngle(UP, yaw)); }
export function facing(r: Rig, i = HIPS) { va.set(0, 0, -1).applyQuaternion(r.world[i]); return Math.atan2(-va.x, -va.z); }
export const toward = (dx: number, dz: number) => Math.atan2(-dx, -dz);
export function turned(out: Vector3, x: number, y: number, z: number, yaw: number) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return out.set(x * c + z * s, y, z * c - x * s);
}

export function hipsAt(r: Rig, x: number, y: number, z: number) { r.root.set(x, y, z).sub(r.rest[HIPS]); }

const FWD = new Vector3(0, 0, -1);

export function leg(r: Rig, s: number, at: Vector3, yaw: number, pitch = 0, pole?: Vector3) {
  const p = pole ?? turned(vc, sx(s) * 0.15, 0.1, -1, yaw);
  r.ik(thigh(s), shin(s), foot(s), at, p, FWD);
  r.setWorld(foot(s), q2.setFromEuler(e.set(pitch, yaw, 0, 'YXZ')));
  r.rot(toe(s), pitch < 0 ? -pitch * 0.6 : 0);
  r.fk1(toe(s));
}

const kept = [0, 1, 2, 3, 4].map(() => new Quaternion());
export function arm(r: Rig, s: number, w: number, at: Vector3, elbow: Vector3, grip?: number, palm?: Vector3) {
  if (w <= 0.002) return;
  const c = clav(s);
  for (let i = 1; i < 5; i++) kept[i].copy(r.local[c + i]);
  r.fk1(c); r.fk1(c + 1);
  const sh = r.at[upper(s)], L = (r.len(upper(s), fore(s)) + r.len(fore(s), hand(s))) * 0.97;
  vd.subVectors(at, sh);
  const d = vd.length();
  if (d > L) vd.setLength(L);
  vd.add(sh);
  r.arm(s, vd.clone(), elbow, palm);
  if (grip !== undefined) r.grip(s, grip);
  if (w < 0.998) for (let i = 1; i < 5; i++) r.local[c + i].copy(kept[i].slerp(r.local[c + i], w));
  for (let i = 1; i < 5; i++) r.fk1(c + i);
}

export function swing(r: Rig, s: number, w: number, fwd: number, out: number, elbow: number, twist = 0.15, grip = 0.2) {
  if (w <= 0.002) return;
  const c = clav(s);
  for (let i = 1; i < 5; i++) kept[i].copy(r.local[c + i]);
  r.swing(s, fwd, out, elbow, twist, 0.2); r.grip(s, grip);
  for (let i = 1; i < 5; i++) r.local[c + i].copy(kept[i].slerp(r.local[c + i], w));
  for (let i = 1; i < 5; i++) r.fk1(c + i);
}

export function step(r: Rig, s: number, w: number, at: Vector3, yaw: number, pitch = 0, pole?: Vector3) {
  if (w <= 0.002) return;
  const c = thigh(s);
  for (let i = 0; i < 4; i++) kept[i].copy(r.local[c + i]);
  leg(r, s, at, yaw, pitch, pole);
  if (w < 0.998) for (let i = 0; i < 4; i++) r.local[c + i].copy(kept[i].slerp(r.local[c + i], w));
  for (let i = 0; i < 4; i++) r.fk1(c + i);
}

export class Stage {
  s = 1;
  private to = new Matrix4(); private back = new Matrix4();
  private rot = new Quaternion(); private inv = new Quaternion();

  set(car: Object3D, body: Object3D, size: number, lift: number, turn: number) {
    this.s = size > 0 ? size : 1;
    car.updateWorldMatrix(true, false);
    M.makeRotationY(turn).scale(sc.setScalar(this.s)).setPosition(0, lift, 0);
    N.copy(car.matrixWorld).invert().multiply(body.matrixWorld);
    this.to.multiplyMatrices(N, M).premultiply(M.makeScale(1 / this.s, 1 / this.s, 1 / this.s));
    this.back.copy(this.to).invert();
    this.rot.setFromRotationMatrix(this.to);
    this.inv.copy(this.rot).invert();
    return this;
  }
  take(r: Rig) { r.root.add(r.rest[0]).applyMatrix4(this.to).sub(r.rest[0]); r.local[0].premultiply(this.rot); return r.fk(); }
  put(r: Rig) { r.root.add(r.rest[0]).applyMatrix4(this.back).sub(r.rest[0]); r.local[0].premultiply(this.inv); return r.fk(); }
  v(out: Vector3, x: number, y: number, z: number) { return out.set(x / this.s, y / this.s, z / this.s); }
  u(m: number) { return m / this.s; }
}

export function place(r: Rig, x: number, y: number, z: number, yaw = 0) {
  q.setFromAxisAngle(UP, yaw);
  r.root.add(r.rest[0]).applyQuaternion(q).add(vb.set(x, y, z)).sub(r.rest[0]);
  r.local[0].premultiply(q);
  return r.fk();
}

export function rigs(joints: ArrayLike<number>, n: number) { return Array.from({ length: n }, () => new Rig(joints)); }
export const W = NB * 8;
