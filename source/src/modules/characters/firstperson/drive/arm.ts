import * as THREE from 'three/webgpu';
import { clamp } from '../gait/kit.ts';
import { SLANT0, SLANT1, WRAP0, WRAP1, type Grip, type Grips } from './grip.ts';

const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();

const EX = 0.65, EY = -0.28, EZ = 0.3, FOLLOW = 0.7, FOLLOW_Y = 0.5;
const WRAP = -0.85, ROLL = 0.2;
const EXTEND = 0.3, ULNAR = 0.25;
const REACH = 0.85;

const a = V(), b = V(), c = V(), f = V(), hd = V(), pd = V(), E0 = V(), m4 = new THREE.Matrix4(), q0 = Q(), q1 = Q();
const tan = V(), out = V(), side = V();

export class DriverArm {
  S = V(); E = V(); W = V(); fore = V(); pole = V();
  q = Q();
  upper = 0.26; lower = 0.27;

  lay(G: Grips, g: Grip, at: THREE.Vector3, o: THREE.Vector3, t: THREE.Vector3, axis: THREE.Vector3, hub: THREE.Vector3, eye: THREE.Vector3, sway: THREE.Vector3, lie: number, roll: number) {
    c.subVectors(at, hub);
    const flat = clamp((axis.y - 0.6) / 0.25, 0, 1);
    E0.set(hub.x + EX - 0.1 * flat + (c.x - 0.16) * FOLLOW, hub.y + EY - 0.12 * flat + (c.y - 0.08) * FOLLOW_Y, hub.z + EZ + c.z * 0.5).add(sway);
    f.subVectors(at, E0).normalize();
    out.copy(o).applyAxisAngle(axis, lie); tan.copy(t).applyAxisAngle(axis, lie);
    q0.setFromRotationMatrix(m4.makeBasis(out, tan, axis));
    const slant = clamp(Math.asin(clamp(f.dot(tan), -1, 1)) - ULNAR, SLANT0, SLANT1);
    const nat = Math.atan2(-f.dot(out), -f.dot(axis));
    G.at(clamp(WRAP + roll + clamp(nat, -1.2, 1.2) * ROLL, WRAP0, WRAP1), slant, g);
    this.q.multiplyQuaternions(q0, g.q);
    this.W.copy(g.lie.at).applyQuaternion(this.q).negate().add(at);

    f.subVectors(this.W, E0).normalize();
    hd.set(-Math.tan(ULNAR), -Math.tan(EXTEND), -1).normalize().applyQuaternion(this.q);
    f.lerp(hd, 0.1).normalize();
    pd.copy(f).applyQuaternion(q1.copy(this.q).invert());
    const z = Math.max(-pd.z, 0.05);
    let flex = Math.atan2(pd.y, z), uln = Math.atan2(-pd.x, z);
    const k = Math.hypot(flex / 0.7, uln / (uln > 0 ? 0.45 : 0.25));
    if (k > 1) { flex /= k; uln /= k; }
    this.fore.set(-Math.tan(uln), Math.tan(flex), -1).normalize().applyQuaternion(this.q);
    this.E.copy(this.W).addScaledVector(this.fore, -this.lower);

    b.set(eye.x + 0.2, eye.y + -0.25, eye.z + 0.08).sub(this.E).normalize();
    side.copy(b).addScaledVector(this.fore, -b.dot(this.fore));
    if (side.lengthSq() < 1e-4) side.set(0, 1, 0).addScaledVector(this.fore, -this.fore.y);
    side.normalize();
    const U = this.upper, L = this.lower, R = (U + L) * REACH;
    const cosE = clamp((U * U + L * L - R * R) / (2 * U * L), -1, 1), sinE = Math.sqrt(1 - cosE * cosE);
    b.copy(this.fore).multiplyScalar(cosE).addScaledVector(side, sinE);
    this.S.copy(this.E).addScaledVector(b, U);
    a.subVectors(this.W, this.S).normalize();
    this.pole.subVectors(this.E, this.S); this.pole.addScaledVector(a, -this.pole.dot(a)).normalize();
    return this;
  }
}
