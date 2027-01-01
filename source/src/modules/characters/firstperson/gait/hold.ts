import * as THREE from 'three/webgpu';
import { linked } from '../arms/link.ts';
import { Ask, Solved, solve } from '../arms/solve.ts';
import type { ArmGoal, Frame, Hold } from '../types.ts';
import { clamp, grasp, orient } from './kit.ts';

const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const ask = new Ask(), out = new Solved(), limb = { upper: 0.27, fore: 0.26 };
const fq = Q(), iq = Q(), t = V(), sc = V(), fore = V(), bar = V(), line = V(), rest = V();
const REST = new THREE.Vector3(0.2, -0.27, 0.06), BEND = new THREE.Vector3(0.4, -1, 0.25).normalize();

const loc = (s: number, v: THREE.Vector3, eye: THREE.Vector3, o: THREE.Vector3) => { o.subVectors(v, eye).applyQuaternion(iq); if (!s) o.x = -o.x; return o; };
const dir = (s: number, v: THREE.Vector3, o: THREE.Vector3) => { o.copy(v).applyQuaternion(iq); if (!s) o.x = -o.x; return o; };

function forearm(g: ArmGoal, s: number) {
  orient(g.fingers, g.palm, ask.q).premultiply(iq);
  if (!s) ask.q.set(ask.q.x, -ask.q.y, -ask.q.z, ask.q.w);
  out.reset();
  solve(limb, ask, out, 1);
  fore.subVectors(out.wrist, out.elbow);
  if (!s) fore.x = -fore.x;
  return fore.applyQuaternion(fq).normalize();
}

export function holdBar(f: Frame, g: ArmGoal, s: number, h: Hold, at: THREE.Vector3, thumb: THREE.Vector3, fingers: THREE.Vector3, pole: THREE.Vector3, keep: number, extend = 0.1, slant = 0.3) {
  f.toWorld.decompose(t, fq, sc); iq.copy(fq).invert();
  limb.upper = f.arms.upper; limb.fore = f.arms.fore;
  const k = ask;
  bar.copy(thumb).normalize();
  rest.copy(fingers).addScaledVector(bar, -fingers.dot(bar)).normalize();
  grasp(g, s, h, at, bar, rest);
  g.elbow.copy(pole).normalize();

  loc(s, at, f.eye, k.at); loc(s, f.shoulders[s], f.eye, k.shoulder);
  k.grip.copy(h.at); if (!s) k.grip.x = -k.grip.x;
  k.held = 1; k.rooted = g.rooted; k.axis.set(0, 0, 0);
  k.tether = linked(f.arms)?.tether ?? 0;
  k.rest.copy(REST); k.bend.copy(BEND);
  dir(s, g.elbow, k.pole).normalize();

  forearm(g, s);
  let along = fore.dot(bar);
  t.copy(fore).addScaledVector(bar, -along);
  if (t.lengthSq() < 0.04) return g;
  const give = clamp(Math.asin(clamp(along, -1, 1)) * 0.7, -slant, slant);
  bar.multiplyScalar(Math.cos(give)).addScaledVector(t.normalize(), -Math.sin(give)).normalize();
  rest.addScaledVector(bar, -rest.dot(bar)).normalize();
  for (let i = 0; i < 2; i++) {
    if (i) forearm(g, s);
    along = fore.dot(bar);
    line.copy(fore).addScaledVector(bar, -along).normalize().lerp(rest, keep).normalize();
    grasp(g, s, h, at, bar, line);
    if (extend) { line.addScaledVector(g.palm, -Math.tan(extend)).normalize(); grasp(g, s, h, at, bar, line); }
  }
  return g;
}

const hq = Q();
export function holdRim(f: Frame, g: ArmGoal, s: number, h: Hold, at: THREE.Vector3, thumb: THREE.Vector3, fingers: THREE.Vector3, pole: THREE.Vector3, give = 0.3) {
  holdBar(f, g, s, h, at, thumb, fingers, pole, 1 - give, 0, 0.3);
  const strain = t.set(0, 0, -1).applyQuaternion(out.hand).angleTo(line.subVectors(out.wrist, out.elbow));
  if (strain > 0.35) holdBar(f, g, s, h, at, thumb, fingers, pole, 1 - Math.min(0.8, give + (strain - 0.35) * 1.5), 0, 0.4);
  g.at.sub(t.copy(h.at).applyQuaternion(orient(g.fingers, g.palm, hq)));
  g.anchor = 'wrist';
  return g;
}
