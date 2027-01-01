
import * as THREE from 'three/webgpu';
import type { Feed, Shape } from '../api.ts';
import { FINGER, type ArmAsset } from '../arms/asset.ts';
import { POSE, mixPose, shapeIndex, type Hands } from '../arms/hand.ts';
import { blend } from '../blend.ts';
import { clamp, ease, fingersOf, gripOf, orient, palmOf } from '../hold/hand.ts';
import { ArmGoal, type Arms, type Frame, type Kit } from '../types.ts';

const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
export const UP = new THREE.Vector3(0, 1, 0);

export const glide = (u: number) => { const t = clamp(u); return t * t * t * (10 + t * (6 * t - 15)); };
export const settle = (u: number) => { const t = clamp(u); return 1 - (1 - t) ** 3 * (1 + 3 * t * (1 - t)); };
export const arch = (u: number, peak = 0.5) => {
  const t = clamp(u), s = t < peak ? (t / peak) * 0.5 : 0.5 + ((t - peak) / (1 - peak)) * 0.5;
  const k = Math.sin(Math.PI * s);
  return k * k;
};

export function curve(a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, t: number, o: THREE.Vector3) {
  const s = 1 - t, w0 = s * s * s, w1 = 3 * s * s * t, w2 = 3 * s * t * t, w3 = t * t * t;
  return o.set(a.x * w0 + b.x * w1 + c.x * w2 + d.x * w3, a.y * w0 + b.y * w1 + c.y * w2 + d.y * w3, a.z * w0 + b.z * w1 + c.z * w2 + d.z * w3);
}

export function square(v: THREE.Vector3, n: THREE.Vector3) {
  v.addScaledVector(n, -v.dot(n));
  if (v.lengthSq() < 1e-10) { v.set(n.y, n.z, n.x).addScaledVector(n, -(n.x * n.y + n.y * n.z + n.z * n.x)); }
  return v.normalize();
}

export function scatter(n: number, i: number) {
  const x = Math.sin(n * 12.9898 + i * 78.233) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}


interface Drawn extends Arms { hands?: Hands; asset?: ArmAsset }
const pA = new Float32Array(POSE), pB = new Float32Array(POSE), fq = Q(), lq = Q(), seg = V();

export class Digits {
  j = Array.from({ length: 20 }, V);
  known = false;

  of(arms: Arms, side: number, a: Shape, b: Shape, mixBy: number, radius: number, curl: ArrayLike<number>) {
    const { hands: H, asset: A } = arms as Drawn;
    this.known = !!H && !!A?.rest && !!A.tips;
    if (!this.known) return this;
    const i1 = shapeIndex(a), i2 = shapeIndex(b);
    H!.pose(i1, radius, pA);
    if (mixBy > 0 && i2 !== i1) mixPose(pA, pA, H!.pose(i2, radius, pB), clamp(mixBy));
    H!.bend(pA, curl);
    const R = A!.rest;
    for (let d = 0; d < 5; d++) {
      fq.identity();
      const o = d * 4;
      this.j[o].copy(R[FINGER + d * 3]);
      for (let k = 0; k < 3; k++) {
        const n = d * 3 + k;
        fq.multiply(lq.fromArray(pA, n * 4));
        seg.subVectors(k < 2 ? R[FINGER + n + 1] : A!.tips[d], R[FINGER + n]).applyQuaternion(fq);
        this.j[o + k + 1].addVectors(this.j[o + k], seg);
      }
    }
    if (!side) for (let i = 0; i < 20; i++) this.j[i].x = -this.j[i].x;
    return this;
  }
  read(arms: Arms, side: number, g: ArmGoal) { return this.of(arms, side, g.shape, g.shape2, g.mix, g.radius, g.curl); }
}


const a = V(), b = V(), c = V(), d = V(), e = V(), inv = Q(), turn = Q(), none = Q(), seatV = V(), base = new ArmGoal(), camInv = new THREE.Matrix4();

const m0 = new THREE.Matrix4(), m1 = new THREE.Matrix4(), bx = V(), by = V(), bz = V();
function basis(z: THREE.Vector3, y: THREE.Vector3, m: THREE.Matrix4) {
  bz.copy(z).normalize(); square(by.copy(y), bz); bx.crossVectors(by, bz);
  return m.makeBasis(bx, by, bz);
}
export function onto(a0: THREE.Vector3, b0: THREE.Vector3, a1: THREE.Vector3, b1: THREE.Vector3, o: THREE.Quaternion) {
  basis(a0, b0, m0).transpose();
  return o.setFromRotationMatrix(basis(a1, b1, m1).multiply(m0));
}

const open: Feed = { clearance: 9 };

const FLEX = 0.85, EXTEND = 0.85, RADIAL = 0.3, ULNAR = 0.46;

export class Arm {
  side = 1;
  x = 1;
  g = new ArmGoal();
  S = V(); E = V(); W = V();
  q = Q();
  fore = V(); pole = V();
  home = V(); restW = V(); restQ = Q(); restPole = V();
  right = V(); ahead = V();
  upper = 0.26; lower = 0.27;
  lean = V();
  private under = new ArmGoal();
  private first = true;

  get full() { return this.upper + this.lower; }

  begin(side: number) { this.side = side; this.x = side ? 1 : -1; this.lean.set(0, 0, 0); this.first = true; }

  read(f: Frame, k: Kit) {
    this.upper = f.arms.upper; this.lower = f.arms.fore;
    this.home.copy(f.shoulders[this.side]);
    const u = this.under.copy(k.goal(this.side));
    orient(u.fingers, u.palm, this.restQ);
    this.restW.copy(u.at);
    if (u.anchor === 'grip') this.restW.sub(gripOf(f.arms, this.side, u, seatV).applyQuaternion(this.restQ));
    this.ahead.set(-Math.sin(f.yaw), 0, -Math.cos(f.yaw));
    this.right.set(-this.ahead.z, 0, this.ahead.x);
    if (u.elbow.lengthSq() > 1e-6) this.restPole.copy(u.elbow).normalize(); else this.body(0.4, -1, -0.25, this.restPole).normalize();
    return this;
  }

  body(out: number, up: number, fwd: number, o: THREE.Vector3) {
    return o.set(0, up, 0).addScaledVector(this.right, out * this.x).addScaledVector(this.ahead, fwd);
  }

  follow(w: THREE.Vector3, share: number, most: number, dt: number, now = false) {
    a.subVectors(w, this.home);
    const r = a.length() || 1e-4, want = clamp(r - this.full * share, 0, most);
    a.multiplyScalar(want / r);
    if (now || this.first) this.lean.copy(a); else this.lean.lerp(a, 1 - Math.exp(-dt * 14));
    this.first = false;
    this.S.addVectors(this.home, this.lean);
    return this;
  }

  chain(most = 0.9, least = 0.42) {
    const full = this.full;
    c.subVectors(this.W, this.S);
    let r = c.length();
    if (r < 1e-4) { c.copy(this.ahead); r = 1e-4; } else c.multiplyScalar(1 / r);
    const k = clamp(r, full * least, full * most);
    this.S.copy(this.W).addScaledVector(c, -k);
    square(this.pole, c);
    const U = this.upper, L = this.lower, along = (U * U - L * L + k * k) / (2 * k), h = Math.sqrt(Math.max(U * U - along * along, 0));
    this.E.copy(this.S).addScaledVector(c, along).addScaledVector(this.pole, h);
    this.fore.subVectors(this.W, this.E).normalize();
    return this;
  }

  shows(f: Frame, p: THREE.Vector3, pad: number) {
    const cam = f.camera, tan = Math.tan((cam.fov * Math.PI) / 360);
    a.copy(p).applyMatrix4(camInv.copy(cam.matrixWorld).invert());
    if (a.z > -0.05) return 0;
    return Math.max(0, a.y + -a.z * tan + pad);
  }

  tuck(f: Frame, most: number, least: number, by = 1) {
    if (by <= 0) return this;
    const m = f.camera.matrixWorld.elements;
    for (let i = 0; i < 4; i++) {
      const up = Math.max(this.shows(f, this.E, 0.07), this.shows(f, this.S, 0.12)) * by;
      if (up < 0.002) break;
      const keep = clamp(this.S.distanceTo(this.W) / this.full, least, most);
      this.S.x -= m[4] * up; this.S.y -= m[5] * up; this.S.z -= m[6] * up;
      this.pole.x -= m[4] * 0.3; this.pole.y -= m[5] * 0.3; this.pole.z -= m[6] * 0.3;
      this.chain(keep, least);
    }
    return this;
  }

  swing(most: number) {
    c.subVectors(this.W, this.S).normalize();
    square(this.pole, c);
    d.set(0, 0, 1).applyQuaternion(this.q).multiplyScalar(this.lower).add(this.W).sub(this.S);
    d.addScaledVector(c, -d.dot(c));
    const say = d.length();
    if (say < 1e-3) return this;
    d.multiplyScalar(1 / say);
    const by = Math.atan2(e.crossVectors(this.pole, d).dot(c), this.pole.dot(d));
    this.pole.applyAxisAngle(c, clamp(by, -most, most) * Math.min(1, say / 0.08));
    return this;
  }

  seat(seat: THREE.Vector3, at: THREE.Vector3) { this.W.copy(seat).applyQuaternion(this.q).negate().add(at); return this; }

  spare(edge = 1) {
    a.copy(this.fore).applyQuaternion(inv.copy(this.q).invert());
    const z = Math.max(-a.z, 0.05), flex = Math.atan2(a.y, z), ulnar = Math.atan2(-a.x * this.x, z);
    const k = Math.hypot(flex / (flex > 0 ? FLEX : EXTEND), ulnar / (ulnar > 0 ? ULNAR : RADIAL)) / edge;
    if (k <= 1) return this;
    fingersOf(this.q, b);
    turn.setFromUnitVectors(b, this.fore);
    this.q.premultiply(inv.slerpQuaternions(none, turn, 1 - 1 / k));
    return this;
  }

  along(palm: THREE.Vector3, flex: number, ulnar: number, o: THREE.Quaternion) {
    square(a.copy(palm), this.fore);
    b.crossVectors(this.fore, a).multiplyScalar(this.x);
    d.copy(this.fore).addScaledVector(a, Math.tan(flex)).addScaledVector(b, Math.tan(ulnar)).normalize();
    return orient(d, a, o);
  }

  shape(s1: Shape, s2: Shape = s1, k = 0, radius = 0) {
    const g = this.g;
    g.shape = s1; g.shape2 = s2; g.mix = clamp(k); g.radius = radius;
    return g;
  }

  write(f: Frame, k: Kit, own: number, held = true) {
    if (own <= 0.002) return;
    const g = this.g, u = this.under;
    fingersOf(this.q, g.fingers); palmOf(this.q, g.palm);
    g.elbow.copy(this.pole);
    g.axis.set(0, 0, 0);
    g.rooted = 1; g.ease = 0.012; g.weight = 1;
    if (held) { g.anchor = 'grip'; gripOf(f.arms, this.side, g, g.at).applyQuaternion(this.q).add(this.W); }
    else { g.anchor = 'wrist'; g.at.copy(this.W); }
    if (own > 0.5) { open.view = f.feed?.view; open.bob = f.feed?.bob; f.feed = open; }
    f.shoulders[this.side].lerpVectors(this.home, this.S, ease(0, 1, own));
    const w = ease(0, 0.35, own);
    if (w >= 0.999) { k.put(this.side, g); return; }
    base.copy(u);
    if (held && u.anchor !== 'grip') {
      gripOf(f.arms, this.side, u, base.at).applyQuaternion(this.restQ).add(this.restW);
      base.anchor = 'grip';
    } else if (!held && u.anchor === 'grip') { base.at.copy(this.restW); base.anchor = 'wrist'; }
    base.elbow.copy(this.restPole);
    base.ease = g.ease;
    blend(f.arms, this.side, base, g, w);
    base.weight = 1;
    k.goal(this.side).copy(base);
  }
}
