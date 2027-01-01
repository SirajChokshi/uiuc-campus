import * as THREE from 'three/webgpu';
import { REST, followPitch } from '../arms/comfort.ts';
import { linked } from '../arms/link.ts';
import { Ask, Solved, orient, solve } from '../arms/solve.ts';
import type { Shape } from '../api.ts';
import { clamp, lerp, ramp } from '../gait/kit.ts';
import { square } from './limb.ts';
import type { ArmGoal, Frame } from '../types.ts';

const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const ask = new Ask(), out = new Solved(), fq = Q(), iq = Q(), tilt = Q(), q0 = Q(), q1 = Q();
const UP = new THREE.Vector3(0, 1, 0), RIGHT = new THREE.Vector3(1, 0, 0), BEND = new THREE.Vector3(0.4, -1, 0.25).normalize();
const S0 = V(), W0 = V(), P0 = V(), P1 = V(), d = V(), off = V(), fore = V(), fing = V(), palm = V(), side = V(), across = V();
const limb = { upper: 0.27, fore: 0.27 };

const loc = (s: number, v: THREE.Vector3, eye: THREE.Vector3, o: THREE.Vector3) => { o.subVectors(v, eye).applyQuaternion(iq); if (!s) o.x = -o.x; return o; };
const dirIn = (s: number, v: THREE.Vector3, o: THREE.Vector3) => { o.copy(v).applyQuaternion(iq); if (!s) o.x = -o.x; return o; };
const dirOut = (s: number, v: THREE.Vector3, o: THREE.Vector3) => { o.copy(v); if (!s) o.x = -o.x; return o.applyQuaternion(fq); };

const CLOSED: Partial<Record<Shape, number>> = { flat: -0.4, open: -0.4, relaxed: 0, hang: 0.2, hang2: 0.25, loose: 0.7, fist: 1 };
const closedOf = (g: ArmGoal) => lerp(CLOSED[g.shape] ?? 0.5, CLOSED[g.shape2] ?? 0.5, clamp(g.mix, 0, 1));

function close(g: ArmGoal, c: number) {
  if (c < 0) { g.shape = 'relaxed'; g.shape2 = 'open'; g.mix = Math.min(1, -c / 0.4); }
  else if (c < 0.2) { g.shape = 'relaxed'; g.shape2 = 'hang'; g.mix = c / 0.2; }
  else if (c < 0.7) { g.shape = 'hang'; g.shape2 = 'loose'; g.mix = (c - 0.2) / 0.5; }
  else { g.shape = 'loose'; g.shape2 = 'fist'; g.mix = Math.min(1, (c - 0.7) / 0.3); }
}

function below(f: Frame, s: number, o: ArmGoal) {
  fq.setFromAxisAngle(UP, f.yaw); iq.copy(fq).invert();
  tilt.setFromAxisAngle(RIGHT, followPitch(f.pitch));
  limb.upper = f.arms.upper; limb.fore = f.arms.fore;
  const k = ask, held = o.anchor === 'grip';
  loc(s, o.at, f.eye, k.at); loc(s, f.shoulders[s], f.eye, k.shoulder);
  orient(o.fingers, o.palm, k.q).premultiply(iq);
  if (!s) k.q.set(k.q.x, -k.q.y, -k.q.z, k.q.w);
  if (held) { k.grip.copy(f.arms.hold(s, o.shape, o.radius).at); if (!s) k.grip.x = -k.grip.x; } else k.grip.set(0, 0, 0);
  k.held = held ? 1 : 0; k.rooted = clamp(o.rooted, 0, 1); k.axis.set(0, 0, 0);
  k.tether = linked(f.arms)?.tether ?? 0;
  k.rest.copy(REST).applyQuaternion(tilt); k.bend.copy(BEND).applyQuaternion(tilt);
  dirIn(s, o.elbow, k.pole).normalize();
  const m = f.camera.matrixWorld.elements;
  dirIn(s, d.set(m[0], m[1], m[2]), k.right); dirIn(s, d.set(m[4], m[5], m[6]), k.up);
  k.tanY = Math.tan((f.camera.fov * Math.PI) / 360); k.tanX = k.tanY * f.camera.aspect;
  k.loose = 1 - k.tether; k.hand = s ? 1 : -1;
  out.reset();
  solve(limb, k, out, 1);
  dirOut(s, out.shoulder, S0).add(f.eye); dirOut(s, out.wrist, W0).add(f.eye); dirOut(s, out.side, P0);
}

export function handover(f: Frame, s: number, o: ArmGoal, g: ArmGoal, shoulder: THREE.Vector3, w: number) {
  below(f, s, o);
  const full = limb.upper + limb.fore, x = s ? 1 : -1, bow = Math.sin(Math.PI * w);
  const r = lerp(S0.distanceTo(W0), shoulder.distanceTo(g.at), w);
  const sh = f.shoulders[s].lerpVectors(S0, shoulder, w);
  g.at.lerpVectors(W0, g.at, w);
  across.set(x, 0, 0).applyQuaternion(fq);
  g.at.addScaledVector(across, 0.02 * bow);
  d.subVectors(g.at, sh).normalize();
  const len = clamp(r, full * 0.4, full * Math.max(0.9, Math.min(0.97, S0.distanceTo(W0) / full)));
  g.at.copy(sh).addScaledVector(d, len);

  square(P0, d); square(P1.copy(g.elbow), d);
  const swing = Math.atan2(side.crossVectors(P0, P1).dot(d), P0.dot(P1));
  g.elbow.copy(P0).applyAxisAngle(d, swing * w);
  const U = limb.upper, L = limb.fore, along = (U * U - L * L + len * len) / (2 * len);
  off.copy(sh).addScaledVector(d, along).addScaledVector(g.elbow, Math.sqrt(Math.max(U * U - along * along, 0)));
  fore.subVectors(g.at, off).normalize();

  orient(o.fingers, o.palm, q0); orient(g.fingers, g.palm, q1); q0.slerp(q1, w);
  fing.set(0, 0, -1).applyQuaternion(q0); palm.set(0, -1, 0).applyQuaternion(q0);
  const keep = 1 - 0.7 * bow;
  g.fingers.lerpVectors(fore, fing, keep).normalize();
  g.palm.copy(square(palm, g.fingers));

  const c0 = closedOf(o), c1 = closedOf(g);
  close(g, lerp(c0, c1, ramp(0, 0.75, w)));
  for (let i = 0; i < 5; i++) g.curl[i] = lerp(o.curl[i], g.curl[i], w);
  g.anchor = 'wrist'; g.rooted = 1; g.radius = 0; g.axis.set(0, 0, 0);
  g.ease = o.ease * (1 - w);
  g.weight = 1;
  return g;
}
