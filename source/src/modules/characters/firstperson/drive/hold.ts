import * as THREE from 'three/webgpu';
import { clamp } from '../gait/kit.ts';
import { square, type Limb } from '../fight/limb.ts';
import type { Hold } from '../types.ts';

const V = () => new THREE.Vector3();
const f = V(), t = V(), h0 = V(), n = V(), want = V(), sh = V(), pl = V(), aim = V();

export interface RimHold {
  wrap: number;
  roll: number;
  slant: number;
  swing: number;
  least: number; most: number;
}

export function holdWheel(L: Limb, s: number, h: Hold, at: THREE.Vector3, thumb: THREE.Vector3, out: THREE.Vector3, axis: THREE.Vector3, near: THREE.Vector3, pole: THREE.Vector3, o: RimHold) {
  sh.copy(near); pl.copy(pole).normalize();
  t.copy(thumb).normalize();
  square(aim.copy(axis).multiplyScalar(-Math.cos(o.wrap)).addScaledVector(out, -Math.sin(o.wrap)), t);
  L.grip(s, h, t, aim).hold(h, at);
  h0.set(0, 0, -1).applyQuaternion(L.q);
  L.pole.copy(pl); L.hang(sh, h0, o.swing, o.least, o.most);

  square(want.copy(L.fore), t);
  const roll = Math.atan2(n.crossVectors(aim, want).dot(t), aim.dot(want));
  f.copy(aim).applyAxisAngle(t, clamp(roll * 0.6, -o.roll, o.roll));
  L.grip(s, h, t, f);
  h0.set(0, 0, -1).applyQuaternion(L.q);
  const miss = Math.asin(clamp(L.fore.dot(t), -1, 1)) - Math.asin(clamp(h0.dot(t), -1, 1));
  const give = clamp(miss * 0.6, -o.slant, o.slant);
  t.multiplyScalar(Math.cos(give)).addScaledVector(f, -Math.sin(give)).normalize();
  square(f, t);
  L.grip(s, h, t, f).hold(h, at);
  h0.set(0, 0, -1).applyQuaternion(L.q);
  L.pole.copy(pl);
  L.hang(sh, h0, o.swing, o.least, o.most);
  return easeWrist(L, s, h, at, 0.93);
}

const eF = V(), eH = V(), eQ = new THREE.Quaternion(), eI = new THREE.Quaternion();
export type Ease = readonly [flex: number, extend: number, radial: number, ulnar: number];
const WHEEL: Ease = [0.7, 0.7, 0.3, 0.5];

export function easeWrist(L: Limb, s: number, h: Hold, at: THREE.Vector3, most: number, e: Ease = WHEEL, passes = 2) {
  for (let i = 0; i < passes; i++) {
    eF.copy(L.fore).applyQuaternion(eI.copy(L.q).invert());
    const z = Math.max(-eF.z, 0.05), flex = Math.atan2(eF.y, z), ulnar = Math.atan2(-eF.x * (s ? 1 : -1), z);
    const k = Math.hypot(flex / (flex > 0 ? e[0] : e[1]), ulnar / (ulnar > 0 ? e[3] : e[2]));
    if (k <= 1.01) break;
    eH.set(0, 0, -1).applyQuaternion(L.q);
    eQ.setFromUnitVectors(eH, L.fore);
    L.q.premultiply(eI.identity().slerp(eQ, 1 - 1 / k));
    L.hold(h, at);
    L.chain(most);
  }
  return L;
}
