import * as THREE from 'three/webgpu';
import type { Shape } from '../api.ts';
import { linked } from '../arms/link.ts';
import { ArmGoal, type Arms, type Frame, type Kit } from '../types.ts';

export const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
export const ease = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const bump = (a: number, b: number, c: number, d: number, x: number) => ease(a, b, x) * (1 - ease(c, d, x));
export const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
export const toward = (v: number, to: number, step: number) => (v < to ? Math.min(to, v + step) : Math.max(to, v - step));

const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3(), M = new THREE.Matrix4();
const v = new THREE.Vector3(), qa = new THREE.Quaternion();

export function orient(f: THREE.Vector3, p: THREE.Vector3, out: THREE.Quaternion) {
  Z.copy(f).normalize().negate();
  Y.copy(p).negate(); Y.addScaledVector(Z, -Y.dot(Z));
  if (Y.lengthSq() < 1e-8) Y.set(0, 1, 0).addScaledVector(Z, -Z.y);
  if (Y.lengthSq() < 1e-8) Y.set(1, 0, 0);
  Y.normalize(); X.crossVectors(Y, Z);
  return out.setFromRotationMatrix(M.makeBasis(X, Y, Z));
}
export function upright(up: THREE.Vector3, front: THREE.Vector3, out: THREE.Quaternion) {
  Y.copy(up).normalize();
  Z.copy(front).addScaledVector(Y, -front.dot(Y));
  if (Z.lengthSq() < 1e-8) Z.set(0, 0, 1).addScaledVector(Y, -Y.z);
  if (Z.lengthSq() < 1e-8) Z.set(1, 0, 0);
  Z.normalize(); X.crossVectors(Y, Z);
  return out.setFromRotationMatrix(M.makeBasis(X, Y, Z));
}
export function onto(a0: THREE.Vector3, b0: THREE.Vector3, a1: THREE.Vector3, b1: THREE.Vector3, out: THREE.Quaternion) {
  upright(a0, b0, qa).invert();
  return upright(a1, b1, out).multiply(qa);
}
export function fingersOf(q: THREE.Quaternion, out: THREE.Vector3) { return out.set(0, 0, -1).applyQuaternion(q); }
export function palmOf(q: THREE.Quaternion, out: THREE.Vector3) { return out.set(0, -1, 0).applyQuaternion(q); }

export class Carry {
  q = new THREE.Quaternion();
  at = new THREE.Vector3();
  private e = new THREE.Euler(0, 0, 0, 'YXZ');
  set(f: Frame, follow: number, low = -1.1, high = 0.6) {
    this.at.copy(f.eye);
    this.q.setFromEuler(this.e.set(clamp(f.pitch * follow, low, high), f.yaw, 0));
    return this;
  }
  point(x: number, y: number, z: number, out: THREE.Vector3) { return out.set(x, y, -z).applyQuaternion(this.q).add(this.at); }
  dir(x: number, y: number, z: number, out: THREE.Vector3) { return out.set(x, y, -z).applyQuaternion(this.q).normalize(); }
}

const q1 = new THREE.Quaternion();

export function gripOf(arms: Arms, side: number, g: ArmGoal, out: THREE.Vector3) {
  out.copy(arms.hold(side, g.shape, g.radius).at);
  if (g.mix > 0 && g.shape2 !== g.shape) out.lerp(arms.hold(side, g.shape2, g.radius).at, clamp(g.mix));
  return out;
}

export class Placed {
  q = new THREE.Quaternion();
  wrist = new THREE.Vector3();
  g = new ArmGoal();

  begin(shape: Shape, shape2: Shape = shape, mixBy = 0, radius = 0) {
    const g = this.g.reset();
    g.shape = shape; g.shape2 = shape2; g.mix = mixBy; g.radius = radius; g.ease = 0.03;
    return this;
  }
  seat(seat: THREE.Vector3, at: THREE.Vector3) {
    this.wrist.copy(seat).applyQuaternion(this.q).negate().add(at);
    return this;
  }
  put(f: Frame, k: Kit, side: number, w: number, held = false) {
    if (w <= 0.001) return;
    const g = this.g;
    fingersOf(this.q, g.fingers); palmOf(this.q, g.palm);
    if (held) { g.anchor = 'grip'; gripOf(f.arms, side, g, g.at).applyQuaternion(this.q).add(this.wrist); }
    else { g.anchor = 'wrist'; g.at.copy(this.wrist); }
    g.weight = Math.min(1, w);
    k.put(side, g);
  }
}

const el = new THREE.Vector3(), fa = new THREE.Vector3(), fd = new THREE.Vector3(), lim = new THREE.Quaternion(), sh = new THREE.Vector3(), bend = new THREE.Vector3();
const REST = new THREE.Vector3(0.2, -0.27, 0.06), BEND = new THREE.Vector3(0.4, -1, 0.25).normalize(), AX = new THREE.Vector3(1, 0, 0), AY = new THREE.Vector3(0, 1, 0);
const lvl = new THREE.Quaternion(), tilt = new THREE.Quaternion();

export function shoulderOf(f: Frame, side: number, out: THREE.Vector3, rooted = 0) {
  const x = side ? 1 : -1;
  lvl.setFromAxisAngle(AY, f.yaw); tilt.setFromAxisAngle(AX, f.pitch * (f.pitch < 0 ? 0.55 : 0.7));
  out.set(x * REST.x, REST.y, REST.z).applyQuaternion(tilt).applyQuaternion(lvl).add(f.eye);
  if (rooted > 0) out.lerp(f.shoulders[side], rooted);
  const tie = linked(f.arms)?.tether ?? 0;
  if (tie > 0) {
    v.subVectors(out, f.shoulders[side]);
    const d = v.length();
    if (d > 0.08) out.lerp(bend.copy(f.shoulders[side]).addScaledVector(v, 0.08 / d), tie);
  }
  return out;
}

export const COMFORT = 0.86;

export function elbowOf(f: Frame, side: number, wrist: THREE.Vector3, out: THREE.Vector3, rooted = 0) {
  const x = side ? 1 : -1, U = f.arms.upper, L = f.arms.fore;
  shoulderOf(f, side, sh, rooted);
  bend.set(x * BEND.x, BEND.y, BEND.z).applyQuaternion(tilt).applyQuaternion(lvl);
  v.subVectors(wrist, sh);
  const len = v.length() || 1e-3;
  v.divideScalar(len);
  const r = clamp(len, (U + L) * 0.68, (U + L) * 0.97);
  sh.copy(wrist).addScaledVector(v, -r);
  const along = (U * U - L * L + r * r) / (2 * r), h = Math.sqrt(Math.max(U * U - along * along, 0));
  bend.addScaledVector(v, -bend.dot(v)).normalize();
  return out.copy(sh).addScaledVector(v, along).addScaledVector(bend, h);
}

export function within(f: Frame, side: number, wrist: THREE.Vector3, share = COMFORT, rooted = 0) {
  shoulderOf(f, side, sh, rooted);
  const most = (f.arms.upper + f.arms.fore) * share;
  v.subVectors(wrist, sh);
  const d = v.length();
  if (d > most) wrist.copy(sh).addScaledVector(v, most / d);
  return wrist;
}

export function align(p: Placed, f: Frame, side: number, seat: THREE.Vector3, at: THREE.Vector3, most: number, rooted = 0) {
  p.seat(seat, at);
  elbowOf(f, side, p.wrist, el, rooted);
  fa.subVectors(p.wrist, el).normalize();
  fingersOf(p.q, fd);
  const a = fd.angleTo(fa);
  if (a > most) {
    lim.setFromUnitVectors(fd, fa);
    q1.identity().slerp(lim, (a - most) / a);
    p.q.premultiply(q1);
    p.seat(seat, at);
  }
  return p;
}

const down = new THREE.Vector3();
export function lower(f: Frame, k: Kit, side: number, w: number, by = 0.13) {
  const g = k.goal(side);
  if (w <= 0.001 || g.rooted > 0.95) return;
  const s = w * (1 - g.rooted);
  down.set((side ? 1 : -1) * 0.03, -by, 0.03).applyQuaternion(f.camera.quaternion);
  g.at.addScaledVector(down, s);
}

export class Follow {
  x = 0; v = 0;
  to(goal: number, rate: number, dt: number, zeta = 1) {
    const n = Math.max(1, Math.ceil(dt * 120)), h = dt / n;
    for (let i = 0; i < n; i++) { this.v += ((goal - this.x) * rate * rate - 2 * zeta * rate * this.v) * h; this.x += this.v * h; }
    return this.x;
  }
  set(x = 0) { this.x = x; this.v = 0; }
}

const hang = new THREE.Vector3();
export function plant(f: Frame, side: number, g: ArmGoal, w = 1, lean?: THREE.Vector3) {
  shoulderOf(f, side, hang, 0);
  if (lean) hang.add(lean);
  f.shoulders[side].lerp(hang, w);
  g.rooted = 1;
}
