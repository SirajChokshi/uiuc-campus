import * as THREE from 'three/webgpu';
import { hand, upper } from '../../rig.ts';
import type { Shape } from '../api.ts';
import type { ArmGoal, Frame, Hold, Kit } from '../types.ts';

export const TAU = Math.PI * 2;
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
export const ramp = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
export const wrap = (a: number) => a - TAU * Math.floor((a + Math.PI) / TAU);
export const bump = (u: number) => (u <= 0 || u >= 1 ? 0 : Math.sin(Math.PI * u) ** 2);
export const side = (s: number) => (s ? 1 : -1);

export class Spring {
  x = 0; v = 0;
  reset(x = 0) { this.x = x; this.v = 0; }
  step(to: number, w: number, z: number, dt: number) {
    for (let left = dt; left > 1e-6; left -= 1 / 120) {
      const h = Math.min(left, 1 / 120);
      this.v += (w * w * (to - this.x) - 2 * z * w * this.v) * h;
      this.x += this.v * h;
    }
    return this.x;
  }
}

export type Key = readonly [ax: number, ay: number, az: number, ex: number, ey: number, ez: number, px: number, py: number, pz: number, fx: number, fy: number, fz: number];
export type Pose = Float64Array;
export const pose = (k?: Key): Pose => (k ? Float64Array.from(k) : new Float64Array(12));
export function mix(o: Pose, a: ArrayLike<number>, b: ArrayLike<number>, k: number) {
  for (let i = 0; i < 12; i++) o[i] = a[i] + (b[i] - a[i]) * k;
  return o;
}
export function toward(o: Pose, b: ArrayLike<number>, k: number) { return k <= 0 ? o : mix(o, o, b, k > 1 ? 1 : k); }

const V = () => new THREE.Vector3();
const X = V(), Y = V(), Z = V(), A = V(), B = V(), W = V(), m4 = new THREE.Matrix4(), q = new THREE.Quaternion();

export function orient(f: THREE.Vector3, p: THREE.Vector3, out: THREE.Quaternion) {
  Z.copy(f).normalize().negate();
  Y.copy(p).negate(); Y.addScaledVector(Z, -Y.dot(Z));
  if (Y.lengthSq() < 1e-8) Y.set(0, 1, 0).addScaledVector(Z, -Z.y);
  if (Y.lengthSq() < 1e-8) Y.set(1, 0, 0);
  Y.normalize(); X.crossVectors(Y, Z);
  return out.setFromRotationMatrix(m4.makeBasis(X, Y, Z));
}

const WRIST = 0.6;
export function straighten(f: THREE.Vector3, line: THREE.Vector3, most: number) {
  const a = f.angleTo(line);
  if (a > most) turn(f, line, 1 - most / a);
  return f;
}

export class Hung {
  private m = new THREE.Matrix4();
  private e = new THREE.Euler(0, 0, 0, 'YXZ');
  private r = new THREE.Quaternion();
  wide = 1; tall = 1;
  set(f: Frame, follow: number, most = 1.6) {
    this.e.setFromRotationMatrix(f.camera.matrixWorld, 'YXZ');
    this.e.x = clamp(this.e.x * follow, -most, most);
    this.r.setFromEuler(this.e);
    this.m.compose(f.eye, this.r, A.set(1, 1, 1));
    const t = Math.tan((f.camera.fov * Math.PI) / 360) / 0.7002;
    this.tall = clamp(t, 0.8, 1.25);
    this.wide = this.tall * clamp(f.camera.aspect / 1.7778, 0.6, 1.3);
    return this;
  }
  at(x: number, y: number, z: number, out: THREE.Vector3) { return out.set(x, y, -z).applyMatrix4(this.m); }
  dir(x: number, y: number, z: number, out: THREE.Vector3) { return out.set(x, y, -z).applyQuaternion(this.r).normalize(); }
  write(g: ArmGoal, s: number, p: ArrayLike<number>, back = 0, fit = 1) {
    const k = side(s), w = 1 + (this.wide - 1) * fit, t = 1 + (this.tall - 1) * fit;
    this.dir(k * p[9], p[10], p[11], g.fingers);
    this.dir(k * p[6], p[7], p[8], g.palm);
    this.dir(k * p[3], p[4], p[5], g.elbow);
    straighten(g.fingers, W.copy(g.elbow).negate(), WRIST);
    this.at(k * p[0] * w, p[1] * t, p[2], g.at);
    if (back) g.at.addScaledVector(g.fingers, -back);
    return g;
  }
}

export function bodyHand(f: Frame, k: Kit, s: number, g: ArmGoal) {
  const h = hand(s), w = f.rig.world[h];
  k.bone(h, g.at);
  g.fingers.set(0, -1, 0).applyQuaternion(w).transformDirection(f.toWorld);
  g.palm.set(-side(s), 0, 0).applyQuaternion(w).transformDirection(f.toWorld);
  k.bone(upper(s), A); k.bone(upper(s) + 1, B);
  Z.subVectors(g.at, A).normalize();
  g.elbow.subVectors(B, A); g.elbow.addScaledVector(Z, -g.elbow.dot(Z));
  if (g.elbow.lengthSq() > 1e-6) g.elbow.normalize(); else g.elbow.set(0, 0, 0);
  return g;
}

export function blend(g: ArmGoal, o: ArmGoal, t: number) {
  if (t <= 0) return g;
  g.at.lerp(o.at, t);
  turn(g.fingers, o.fingers, t); turn(g.palm, o.palm, t);
  g.elbow.lerp(o.elbow, t);
  g.rooted = lerp(g.rooted, o.rooted, t);
  for (let i = 0; i < 5; i++) g.curl[i] = lerp(g.curl[i], o.curl[i], t);
  return g;
}
const qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
function turn(a: THREE.Vector3, b: THREE.Vector3, t: number) {
  qa.setFromUnitVectors(A.copy(a).normalize(), B.copy(b).normalize());
  a.copy(A).applyQuaternion(qb.identity().slerp(qa, t));
}

export function grasp(g: ArmGoal, s: number, h: Hold, at: THREE.Vector3, thumb: THREE.Vector3, fingers: THREE.Vector3, shape: Shape = 'grip') {
  const ax = h.axis;
  const sign = (ax.x * -side(s) < 0 ? -1 : 1);
  const bx = A.copy(ax).multiplyScalar(sign).normalize();
  const t = B.copy(thumb).normalize();
  const f = g.fingers.copy(fingers); f.addScaledVector(t, -f.dot(t)).normalize();
  const p = g.palm.crossVectors(t, f).multiplyScalar(side(s));
  if (Math.abs(bx.x) < 0.9999) {
    orient(f, p, q);
    qa.setFromUnitVectors(Z.copy(bx).applyQuaternion(q), t);
    f.applyQuaternion(qa); p.applyQuaternion(qa);
  }
  g.at.copy(at); g.anchor = 'grip'; g.shape = g.shape2 = shape; g.mix = 0; g.radius = h.radius;
  return g;
}
