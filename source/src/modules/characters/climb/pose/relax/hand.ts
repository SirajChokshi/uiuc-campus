import { Quaternion, Vector3 } from 'three/webgpu';
import type { Hand } from '../../../detail/bind.ts';
import { REST_SPREAD, REST_THUMB, THUMB, THUMB_MOST, closure } from '../../../detail/joints.ts';
import type { HandShape } from '../../../express/driver.ts';

export const CURL = [[0.24, 0.46, 0.2], [0.31, 0.56, 0.25], [0.38, 0.66, 0.3], [0.45, 0.76, 0.35]];
export const LOOSE = [[0.5, 0.8, 0.4], [0.58, 0.88, 0.44], [0.66, 0.96, 0.48], [0.74, 1.04, 0.52]];
export const LAP = [[0.08, 0.26, 0.12], [0.11, 0.31, 0.14], [0.14, 0.36, 0.17], [0.17, 0.41, 0.2]];
export const TOGETHER = [0.055, 0.015, -0.03, -0.075];
export const THUMB_REST = [[0.72, 0.66, 0.22], [0.9, 0.4, 0.2], [0.95, 0.22, 0.22]];
export const THUMB_LOOSE = [[0.7, 0.3, 0.64], [0.7, -0.1, 0.7], [0.55, -0.3, 0.78]];
export const THUMB_LAP = [[0.82, 0.5, 0.26], [0.96, 0.18, 0.16], [0.98, 0.04, 0.12]];

const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const sm = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const NONE = new Quaternion();

export type Shape = Quaternion[];

export function layHand(H: Hand, curl: readonly (readonly number[])[], thumb: readonly (readonly number[])[] = THUMB_REST): Shape {
  const out: Shape = [];
  for (let f = 0; f <= THUMB; f++) {
    const d = H.digits[f], world = new Quaternion();
    let total = 0;
    for (let j = 0; j < 3; j++) {
      const want = new Vector3();
      if (f < THUMB) {
        total += curl[f][j];
        want.copy(H.along).multiplyScalar(Math.cos(total)).addScaledVector(H.palm, Math.sin(total)).applyAxisAngle(H.fan, TOGETHER[f]);
      } else {
        const [a, c, p] = thumb[j];
        want.addScaledVector(H.along, a).addScaledVector(H.across, c).addScaledVector(H.palm, p);
      }
      want.normalize();
      const from = d.at[j + 1].clone().sub(d.at[j]).normalize();
      const r = new Quaternion().setFromUnitVectors(from.applyQuaternion(world), want);
      if (f === THUMB && j === 0) {
        const pad = H.across.clone().negate().lerp(H.palm, 0.45).applyQuaternion(r), face = H.across.clone().negate().lerp(H.palm, 0.2);
        pad.addScaledVector(want, -pad.dot(want)).normalize(); face.addScaledVector(want, -face.dot(want)).normalize();
        r.premultiply(new Quaternion().setFromAxisAngle(want, clamp(Math.atan2(pad.clone().cross(face).dot(want), pad.dot(face)), -0.15, 0.15)));
      }
      const local = world.clone().invert().multiply(r).multiply(world);
      if (f === THUMB) {
        const turn = 2 * Math.acos(Math.min(1, Math.abs(local.w)));
        if (turn > THUMB_MOST[j]) local.slerp(NONE, 1 - THUMB_MOST[j] / turn);
      }
      out.push(local);
      world.multiply(local);
    }
  }
  return out;
}

export function restShare(st: HandShape) {
  let off = 0;
  for (let f = 0; f < 4; f++) {
    const u = closure(f, clamp(st.curl[f] || 0, 0, 1));
    off = Math.max(off, u > 0 ? sm(0.06, 0.35, u) : sm(0.2, 0.7, -u));
  }
  const th = clamp(st.thumb || 0, 0, 1) - REST_THUMB;
  off = Math.max(off, th > 0 ? sm(0.04, 0.25, th) : sm(0.05, 0.18, -th));
  const sp = clamp(st.spread || 0, 0, 1) - REST_SPREAD;
  off = Math.max(off, sp > 0 ? sm(0.05, 0.4, sp) : sm(0.06, 0.12, -sp));
  return 1 - off;
}

export function looseShare(st: HandShape) {
  let u = 0;
  for (let f = 0; f < 4; f++) u += closure(f, clamp(st.curl[f] || 0, 0, 1)) / 4;
  return sm(0.05, 0.45, u) * (1 - sm(0.7, 0.95, u));
}

export function depthOf(H: Hand, S: Shape, wrist: Vector3) {
  let most = 0;
  for (let f = 0; f < THUMB; f++) {
    const d = H.digits[f], q = new Quaternion(), p = d.at[0].clone();
    for (let j = 0; j < 3; j++) {
      q.multiply(S[f * 3 + j]);
      p.add(d.at[j + 1].clone().sub(d.at[j]).applyQuaternion(q));
      most = Math.max(most, p.clone().sub(wrist).dot(H.palm));
    }
  }
  return most;
}
