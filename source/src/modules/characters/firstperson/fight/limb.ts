
import * as THREE from 'three/webgpu';
import { clamp } from '../gait/kit.ts';
import type { ArmGoal, Arms, Hold } from '../types.ts';

const V = () => new THREE.Vector3();
const a = V(), b = V(), c = V(), X = V(), Y = V(), Z = V(), m0 = new THREE.Matrix4(), m1 = new THREE.Matrix4();
const bar = V(), line = V(), off = V(), want = V();

const REACH = 0.9, FOLD = 0.45;

function orient(f: THREE.Vector3, p: THREE.Vector3, out: THREE.Quaternion) {
  return out.setFromRotationMatrix(basis(a.copy(f).negate(), b.copy(p).negate(), m0));
}

function basis(z: THREE.Vector3, y: THREE.Vector3, m: THREE.Matrix4) {
  Z.copy(z).normalize();
  Y.copy(y).addScaledVector(Z, -y.dot(Z));
  if (Y.lengthSq() < 1e-10) { Y.set(Z.y, Z.z, Z.x); Y.addScaledVector(Z, -Y.dot(Z)); }
  Y.normalize(); X.crossVectors(Y, Z);
  return m.makeBasis(X, Y, Z);
}

export function square(v: THREE.Vector3, n: THREE.Vector3) {
  v.addScaledVector(n, -v.dot(n));
  if (v.lengthSq() < 1e-10) { v.set(n.y, n.z, n.x).addScaledVector(n, -(n.x * n.y + n.y * n.z + n.z * n.x)); }
  return v.normalize();
}

export class Limb {
  S = V(); E = V(); W = V();
  fore = V(); pole = V();
  q = new THREE.Quaternion();
  upper = 0.27; lower = 0.26;

  size(arms: Arms) { this.upper = arms.upper; this.lower = arms.fore; return this; }
  get full() { return this.upper + this.lower; }

  chain(most = REACH) {
    const full = this.full;
    c.subVectors(this.W, this.S);
    let r = c.length();
    if (r < 1e-5) { c.set(0, 0, -1); r = 1e-5; } else c.multiplyScalar(1 / r);
    const k = clamp(r, full * FOLD, full * most);
    this.S.copy(this.W).addScaledVector(c, -k);
    square(this.pole, c);
    const U = this.upper, L = this.lower, along = (U * U - L * L + k * k) / (2 * k), h = Math.sqrt(Math.max(U * U - along * along, 0));
    this.E.copy(this.S).addScaledVector(c, along).addScaledVector(this.pole, h);
    this.fore.subVectors(this.W, this.E).normalize();
    return this;
  }

  hang(near: THREE.Vector3, want: THREE.Vector3, swing: number, least = FOLD, most = REACH) {
    const full = this.full;
    c.subVectors(this.W, near);
    const r = Math.max(c.length(), 1e-4);
    c.multiplyScalar(1 / r);
    this.S.copy(this.W).addScaledVector(c, -clamp(r, full * least, full * most));
    square(this.pole, c);
    a.copy(this.W).addScaledVector(b.copy(want).normalize(), -this.lower).sub(this.S);
    a.addScaledVector(c, -a.dot(c));
    const say = a.length();
    if (say > 1e-3) {
      a.multiplyScalar(1 / say);
      const turnBy = Math.atan2(b.crossVectors(this.pole, a).dot(c), this.pole.dot(a));
      this.pole.applyAxisAngle(c, clamp(turnBy, -swing, swing) * Math.min(1, say / 0.08));
    }
    return this.chain(most);
  }

  hand(s: number, palm: THREE.Vector3, flex = 0, ulnar = 0) {
    line.copy(this.fore);
    square(want.copy(palm), line);
    off.crossVectors(line, want).multiplyScalar(s ? 1 : -1);
    line.addScaledVector(want, Math.tan(flex)).addScaledVector(off, Math.tan(ulnar)).normalize();
    orient(line, want, this.q);
    return this;
  }

  grip(s: number, h: Hold, thumb: THREE.Vector3, fingers: THREE.Vector3) {
    bar.copy(h.axis).normalize();
    if (bar.x * (s ? -1 : 1) < 0) bar.negate();
    basis(bar, a.set(0, 0, -1), m0).transpose();
    basis(thumb, fingers, m1).multiply(m0);
    this.q.setFromRotationMatrix(m1);
    return this;
  }

  hold(h: Hold, at: THREE.Vector3) { this.W.subVectors(at, off.copy(h.at).applyQuaternion(this.q)); return this; }

  write(g: ArmGoal, shoulder: THREE.Vector3, at: THREE.Vector3 | null = null) {
    g.anchor = at ? 'grip' : 'wrist'; g.at.copy(at ?? this.W);
    g.fingers.set(0, 0, -1).applyQuaternion(this.q); g.palm.set(0, -1, 0).applyQuaternion(this.q);
    g.elbow.copy(this.pole); g.rooted = 1; g.ease = 0; g.axis.set(0, 0, 0);
    shoulder.copy(this.S);
    return g;
  }
}

export interface Clasp {
  keep: number;
  extend: number;
  slant: number;
  follow: number;
  reach: number;
}

const cT = V(), cB = V(), cR = V(), cS = V(), cP = V(), cF = V(), cH = V(), cI = V(), cD = V(), cA = V();

export function clasp(L: Limb, s: number, h: Hold, at: THREE.Vector3, thumb: THREE.Vector3, hint: THREE.Vector3, near: THREE.Vector3, pole: THREE.Vector3, o: Clasp) {
  cB.copy(thumb).normalize(); cS.copy(near); cP.copy(pole).normalize();
  L.grip(s, h, cB, square(cR.copy(hint), cB)).hold(h, at);
  L.S.copy(cS); L.pole.copy(cP); L.chain(o.reach);
  for (let i = 0; i < 3; i++) {
    cT.copy(cB);
    square(cF.copy(L.fore), cB);
    if (o.slant > 0) {
      L.grip(s, h, cB, cF);
      cH.set(0, 0, -1).applyQuaternion(L.q);
      const miss = Math.asin(clamp(L.fore.dot(cB), -1, 1)) - Math.asin(clamp(cH.dot(cB), -1, 1));
      const give = clamp(miss * 0.8, -o.slant, o.slant);
      cT.multiplyScalar(Math.cos(give)).addScaledVector(cF, -Math.sin(give)).normalize();
    }
    square(cF.copy(L.fore), cT); square(cR.copy(hint), cT);
    cA.crossVectors(cF, cR);
    const roll = Math.atan2(cA.dot(cT), cF.dot(cR));
    cF.applyAxisAngle(cT, roll * o.keep);
    L.grip(s, h, cT, cF);
    if (o.extend) {
      cH.set(0, -1, 0).applyQuaternion(L.q);
      cF.addScaledVector(cH, -Math.tan(o.extend)).normalize();
      L.grip(s, h, cT, cF);
    }
    L.hold(h, at);
    cD.subVectors(L.W, L.S).normalize();
    cH.set(0, 0, 1).applyQuaternion(L.q);
    cI.copy(L.W).addScaledVector(cH, L.lower).sub(L.S);
    square(cI, cD); square(L.pole.copy(cP), cD);
    if (o.follow > 0) {
      cA.crossVectors(L.pole, cI);
      L.pole.applyAxisAngle(cD, clamp(Math.atan2(cA.dot(cD), L.pole.dot(cI)), -1.2, 1.2) * o.follow);
    }
    L.S.copy(cS); L.chain(o.reach);
  }
  return L;
}

class Shoulders {
  at = [V(), V()];
  on = false;
}
const chosen = new WeakMap<Arms, Shoulders>();

export function shouldersOf(arms: Arms) {
  let S = chosen.get(arms);
  if (S) return S;
  const mine = (S = new Shoulders());
  chosen.set(arms, mine);
  if (typeof arms.pose === 'function') {
    const pose = arms.pose.bind(arms);
    arms.pose = (f, goals, shoulders) => {
      if (mine.on) {
        mine.on = false;
        for (let s = 0; s < 2; s++) if (!f.aimed?.[s]) shoulders[s].copy(mine.at[s]);
      }
      pose(f, goals, shoulders);
    };
  }
  return mine;
}

export function stir(curl: Float32Array, s: number, t: number, amount: number, tight = 0) {
  const p = t + s * 7.3, live = amount * (1 - clamp(tight, 0, 1) * 0.6);
  const cycle = 2.9 + s * 0.8, u = (p % cycle) / cycle, n = Math.floor(p / cycle);
  const lead = (n * 3 + s) % 4;
  for (let i = 0; i < 4; i++) {
    const drift = Math.sin(p * (1.3 + i * 0.37) + i * 1.9) * 0.5 + 0.5;
    const w = (u - 0.1 - ((i - lead + 4) % 4) * 0.07) / 0.24;
    const tap = w > 0 && w < 1 ? Math.sin(Math.PI * w) ** 2 : 0;
    curl[i] = clamp(tight - live * (0.3 * drift + tap), -1, 1);
  }
  curl[4] = clamp(tight * 0.5 - live * 0.5 * (Math.sin(p * 0.9) * 0.5 + 0.5), -1, 1);
  return curl;
}

const eF = V(), eH = V(), eQ = new THREE.Quaternion(), eI = new THREE.Quaternion();
const FLEX = 0.7, EXTEND = 0.7, RADIAL = 0.3, ULNAR = 0.5;

export function easeWrist(L: Limb, s: number, h: Hold, at: THREE.Vector3) {
  for (let i = 0; i < 2; i++) {
    eF.copy(L.fore).applyQuaternion(eI.copy(L.q).invert());
    const z = Math.max(-eF.z, 0.05), flex = Math.atan2(eF.y, z), ulnar = Math.atan2(-eF.x * (s ? 1 : -1), z);
    const a = flex / (flex > 0 ? FLEX : EXTEND), b = ulnar / (ulnar > 0 ? ULNAR : RADIAL), k = Math.hypot(a, b);
    if (k <= 1) break;
    eH.set(0, 0, -1).applyQuaternion(L.q);
    eQ.setFromUnitVectors(eH, L.fore);
    eI.identity().slerp(eQ, 1 - 1 / k);
    L.q.premultiply(eI);
    L.hold(h, at);
    L.chain(0.93);
  }
  return L;
}
