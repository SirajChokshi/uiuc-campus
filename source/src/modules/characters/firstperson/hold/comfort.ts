import * as THREE from 'three/webgpu';
import { REST } from '../arms/comfort.ts';
import { Ask, Solved, solve } from '../arms/solve.ts';
import type { Arms } from '../types.ts';

const ask = new Ask(), out = new Solved(), f = new THREE.Vector3(), l = new THREE.Vector3();
ask.rest.copy(REST); ask.shoulder.copy(REST); ask.bend.set(0.4, -1, 0.25).normalize(); ask.held = 1;

export function strain(arms: Arms, at: THREE.Vector3, q: THREE.Quaternion, grip: THREE.Vector3) {
  ask.at.copy(at); ask.q.copy(q); ask.grip.copy(grip);
  out.reset();
  solve(arms, ask, out, 1);
  f.set(0, 0, -1).applyQuaternion(out.hand); l.subVectors(out.wrist, out.elbow).normalize();
  const ext = out.wrist.distanceTo(out.shoulder) / (arms.upper + arms.fore);
  return out.hand.angleTo(q) * 6 + f.angleTo(l) + Math.max(0, Math.abs(out.twist) - 0.9) * 1.5 + Math.max(0, ext - 0.85) * 8;
}
