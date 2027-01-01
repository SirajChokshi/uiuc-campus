import * as THREE from 'three/webgpu';
import type { Shape } from './api.ts';
import { orient } from './arms/solve.ts';
import type { ArmGoal, Arms } from './types.ts';

const q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), v = new THREE.Vector3(), w0 = new THREE.Vector3(), w1 = new THREE.Vector3();
const clamp = (x: number) => (x > 0 ? (x < 1 ? x : 1) : 0);

function wristOf(arms: Arms, side: number, g: ArmGoal, q: THREE.Quaternion, out: THREE.Vector3) {
  orient(g.fingers, g.palm, q);
  out.copy(g.at);
  if (g.anchor !== 'grip') return out;
  v.copy(arms.hold(side, g.shape, g.radius).at);
  if (g.mix > 0 && g.shape2 !== g.shape) v.lerp(arms.hold(side, g.shape2, g.radius).at, clamp(g.mix));
  return out.sub(v.applyQuaternion(q));
}

const names: Shape[] = ['relaxed', 'relaxed', 'relaxed', 'relaxed'], shares = new Float64Array(4);
let count = 0;
function add(s: Shape, w: number) {
  if (w <= 1e-4) return;
  for (let i = 0; i < count; i++) if (names[i] === s) { shares[i] += w; return; }
  names[count] = s; shares[count++] = w;
}
function gather(g: ArmGoal, w: number) {
  const m = g.shape2 === g.shape ? 0 : clamp(g.mix);
  add(g.shape, w * (1 - m)); add(g.shape2, w * m);
}

function shapes(o: ArmGoal, g: ArmGoal, w: number) {
  count = 0; gather(o, 1 - w); gather(g, w);
  let a = 0, b = -1;
  for (let i = 1; i < count; i++) if (shares[i] > shares[a]) a = i;
  for (let i = 0; i < count; i++) if (i !== a && (b < 0 || shares[i] > shares[b])) b = i;
  o.shape = names[a];
  if (b < 0) { o.shape2 = o.shape; o.mix = 0; } else { o.shape2 = names[b]; o.mix = shares[b] / (shares[a] + shares[b]); }
}

export function blend(arms: Arms, side: number, o: ArmGoal, g: ArmGoal, w: number) {
  if (w >= 0.999 || o.weight <= 0) { o.copy(g); o.weight = 1; return; }
  const same = o.anchor === g.anchor;
  wristOf(arms, side, o, q0, w0); wristOf(arms, side, g, q1, w1);
  if (same) o.at.lerp(g.at, w); else { o.at.lerpVectors(w0, w1, w); o.anchor = 'wrist'; o.axis.set(0, 0, 0); }
  q0.slerp(q1, w);
  o.fingers.set(0, 0, -1).applyQuaternion(q0); o.palm.set(0, -1, 0).applyQuaternion(q0);
  o.elbow.lerp(g.elbow, w);
  shapes(o, g, w);
  if (o.radius > 0 && g.radius > 0) o.radius += (g.radius - o.radius) * w; else if (w > 0.5) o.radius = g.radius;
  if (w > 0.5) { if (same) o.axis.copy(g.axis); o.ease = g.ease; }
  o.rooted += (g.rooted - o.rooted) * w;
  for (let i = 0; i < 5; i++) o.curl[i] += (g.curl[i] - o.curl[i]) * w;
}
