import * as THREE from 'three/webgpu';
import { REST, followPitch } from '../arms/comfort.ts';
import { linked } from '../arms/link.ts';
import { Ask, Solved, solve } from '../arms/solve.ts';
import type { ArmGoal, Frame } from '../types.ts';
import { orient } from './kit.ts';

const ask = new Ask(), out = new Solved(), fq = new THREE.Quaternion(), iq = new THREE.Quaternion(), tilt = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0), RIGHT = new THREE.Vector3(1, 0, 0), BEND = new THREE.Vector3(0.4, -1, 0.25).normalize();
const loc = (s: number, v: THREE.Vector3, eye: THREE.Vector3, o: THREE.Vector3) => { o.subVectors(v, eye).applyQuaternion(iq); if (!s) o.x = -o.x; return o; };

export const solved = { elbow: new THREE.Vector3(), wrist: new THREE.Vector3() };

export function forearm(f: Frame, s: number, g: ArmGoal, o: THREE.Vector3) {
  fq.setFromAxisAngle(UP, f.yaw); iq.copy(fq).invert();
  tilt.setFromAxisAngle(RIGHT, followPitch(f.pitch));
  const k = ask;
  loc(s, g.at, f.eye, k.at); loc(s, f.shoulders[s], f.eye, k.shoulder);
  orient(g.fingers, g.palm, k.q).premultiply(iq);
  if (!s) k.q.set(k.q.x, -k.q.y, -k.q.z, k.q.w);
  k.grip.set(0, 0, 0); k.held = 0; k.axis.set(0, 0, 0); k.rooted = g.rooted;
  k.tether = linked(f.arms)?.tether ?? 0;
  k.rest.copy(REST).applyQuaternion(tilt); k.bend.copy(BEND).applyQuaternion(tilt);
  k.pole.copy(g.elbow).applyQuaternion(iq).normalize(); if (!s) k.pole.x = -k.pole.x;
  out.reset();
  solve(f.arms, k, out, 1);
  solved.elbow.copy(out.elbow); solved.wrist.copy(out.wrist);
  if (!s) { solved.elbow.x = -solved.elbow.x; solved.wrist.x = -solved.wrist.x; }
  solved.elbow.applyQuaternion(fq).add(f.eye); solved.wrist.applyQuaternion(fq).add(f.eye);
  o.subVectors(out.wrist, out.elbow);
  if (!s) o.x = -o.x;
  return o.applyQuaternion(fq).normalize();
}
