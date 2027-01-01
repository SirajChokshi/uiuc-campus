import * as THREE from 'three/webgpu';
import type { RideFit } from '../api.ts';
import { NB, Rig, clav, fing, fore, hand, sx, upper } from '../rig.ts';

export interface OwnArms {
  camera: THREE.Camera;
  eye: THREE.Vector3;
  ahead: THREE.Quaternion;
  frame: THREE.Quaternion;
  fit: RideFit;
  seat: readonly number[];
  steer: number;
}

const STRAY = 0.3;
const SLEEVE = 0.5;
const ONWARD = 0.7;
const SHOULDER = [0.36, -0.32, 0.12];

let own: THREE.Object3D | null = null, arms: OwnArms | null = null;
let inside: THREE.Object3D | null = null;

export function showArms(body: THREE.Object3D | null, a: OwnArms | null = null) { own = a ? body : null; arms = body ? a : null; }

export function riderSeen(body: THREE.Object3D, far: boolean, mine: boolean) {
  if (!mine) return far;
  inside = far ? null : body;
  return true;
}

const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const at = V();
function live(body: THREE.Object3D) {
  if (body !== own || !arms || !body.parent) return null;
  if (body === inside) return arms;
  const e = arms.camera.matrixWorld.elements;
  body.parent.worldToLocal(at.set(e[12], e[13], e[14]));
  return at.distanceTo(arms.eye) < STRAY ? arms : null;
}
export const seesArms = (body: THREE.Object3D) => body === own && !!live(body);
export function withheld(body: THREE.Object3D) {
  if (body !== inside || live(body)) return false;
  for (const o of body.children) o.visible = false;
  return true;
}

const toBody = new THREE.Matrix4(), m4 = new THREE.Matrix4();
const into = Q(), turn = Q(), look = Q(), hold = Q(), q = Q();
const grip = V(), pivot = V(), axis = V(), wrist = V(), back = V(), want = V(), shoulder = V(), pole = V(), palm = V(), point = V(), d = V(), shift = V();
let rig: Rig | null = null;

export function poseArms(joints: ArrayLike<number>, body: THREE.Object3D, table: Float32Array, row: number, data: Float32Array, o: number) {
  const A = live(body);
  if (!A) return false;
  const R = (rig ??= new Rig(joints)).read(table, row), size = data[o + 7] || 1;
  body.updateMatrix();
  toBody.makeScale(1 / size, 1 / size, 1 / size).multiply(m4.makeRotationY(-data[o + 3])).multiply(m4.makeTranslation(-data[o], -data[o + 1], -data[o + 2]))
    .multiply(m4.copy(body.matrix).invert()).multiply(m4.makeRotationFromQuaternion(A.frame));
  into.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, -data[o + 3]).multiply(q.copy(body.quaternion).invert()).multiply(A.frame);
  const unlean = q.copy(A.frame).invert();
  look.multiplyQuaternions(unlean, A.ahead);
  at.copy(A.eye).applyQuaternion(unlean);

  const { fit, seat } = A, s = fit.steer;
  if (s) { pivot.set(seat[0] + s.at[0], seat[1] + s.at[1], seat[2] + s.at[2]); turn.setFromAxisAngle(axis.set(0, Math.cos(s.rake), Math.sin(s.rake)), A.steer); }
  else { pivot.set(0, 0, 0); turn.identity(); }

  for (let i = 0; i < 2; i++) {
    const k = sx(i), c = clav(i), u = upper(i), f = fore(i), h = hand(i);
    grip.set(seat[0] + k * Math.abs(fit.hand[0]), seat[1] + fit.hand[1], seat[2] + fit.hand[2]).sub(pivot).applyQuaternion(turn).add(pivot);
    back.set(k * 0.25, 0.5, 1).normalize().applyQuaternion(turn);
    want.set(k * SHOULDER[0], SHOULDER[1], SHOULDER[2]).applyQuaternion(look).add(at).sub(grip).normalize();
    const bend = back.angleTo(want);
    hold.identity();
    if (bend > 1e-3) hold.slerp(q.setFromUnitVectors(back, want), Math.min(0.5, 0.4 / bend));
    hold.premultiply(turn);
    wrist.set(-k * 0.01, 0.055, 0.07).multiplyScalar(size).applyQuaternion(hold).add(grip);
    shoulder.copy(wrist).addScaledVector(want, (R.len(u, f) + R.len(f, h)) * 0.985 * size);
    pole.set(k * 0.8, -0.8, 0.2).applyQuaternion(look).applyQuaternion(into);
    palm.set(0, -1, 0.3).applyQuaternion(hold).applyQuaternion(into);
    point.set(0, -0.4, -1).applyQuaternion(hold).applyQuaternion(into);
    wrist.applyMatrix4(toBody); shoulder.applyMatrix4(toBody);
    R.fk1(c); R.fk1(u);
    shift.subVectors(shoulder, R.at[u]);
    R.arm(i, d.subVectors(wrist, shift), pole, palm, point);
    R.grip(i, 0.8); R.fk1(fing(i));
    for (let b = u; b <= fing(i); b++) R.at[b].add(shift);
    R.world[c].copy(R.world[u]);
    R.at[c].subVectors(R.rest[c], R.rest[u]).applyQuaternion(R.world[u]).add(R.at[u]).addScaledVector(d.subVectors(R.at[u], R.at[f]).normalize(), ONWARD);
  }
  R.write(table, row * NB * 8);
  return true;
}

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
const readable = (a: Attr | null | undefined): a is Attr => {
  if (!a) return false;
  const b = (a as THREE.InterleavedBufferAttribute).data, arr = b ? b.array : a.array;
  return !!arr && arr.length >= a.count * (b ? b.stride : a.itemSize);
};
const ARM = new Uint8Array(256);
for (const s of [0, 1]) for (const b of [upper(s), fore(s), hand(s), fing(s)]) ARM[b] = s + 1;

const cuts = new WeakMap<THREE.BufferGeometry, THREE.BufferGeometry | null>();
export function armsCut(g: THREE.BufferGeometry, joints: ArrayLike<number>): THREE.BufferGeometry | null {
  let cut = cuts.get(g);
  if (cut === undefined) cuts.set(g, (cut = cutArms(g, joints)));
  return cut;
}

function cutArms(g: THREE.BufferGeometry, joints: ArrayLike<number>) {
  const { position: P, aBones: B, aWeights: W, aSkin: S } = g.attributes, I = g.index;
  const four = readable(B) && readable(W);
  if (!readable(I) || !readable(P) || g.groups.length || !(four || readable(S))) return null;
  const elbow = joints[fore(0) * 3 + 1], top = elbow + (joints[upper(0) * 3 + 1] - elbow) * SLEEVE, n = P.count;
  const side = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    if (P.getY(i) > top) continue;
    let w = 0, sum = 0, sd = 0;
    if (four) {
      for (let c = 0; c < 4; c++) { const x = W.getComponent(i, c), a = ARM[B.getComponent(i, c)]; sum += x; if (a && x > 0) { w += x; sd = a; } }
    } else if (S.getW(i) >= -0.5) {
      const x = S.getZ(i), a = ARM[S.getX(i)], b = ARM[S.getY(i)];
      sum = 1; w = (a ? x : 0) + (b ? 1 - x : 0); sd = a || b;
    }
    if (sd && w >= 0.6 * sum) side[i] = sd;
  }
  const from = I.array as Uint16Array | Uint32Array, out: number[] = [];
  const spot = (i: number) => `${Math.round(P.getX(i) * 2000)},${Math.round(P.getY(i) * 2000)},${Math.round(P.getZ(i) * 2000)}`;
  const rim = new Set<string>(), high = (i: number) => side[i] > 0 && P.getY(i) > elbow - 0.05;
  for (let t = 0; t + 2 < I.count; t += 3) {
    const a = from[t], b = from[t + 1], c = from[t + 2];
    if (side[a] && side[b] === side[a] && side[c] === side[a]) out.push(a, b, c);
    else for (let j = t; j < t + 3; j++) if (high(from[j])) rim.add(spot(from[j]));
  }
  if (!out.length) return null;

  const bones = new Float32Array(n * 4), weights = four ? new Float32Array(n * 4) : null;
  for (let i = 0; i < n; i++) {
    if (!side[i]) continue;
    const s = side[i] - 1, j = i * 4, edge = rim.size > 0 && high(i) && rim.has(spot(i));
    const tie = (b: number) => (edge ? clav(s) : ARM[b] === side[i] ? b : upper(s));
    if (weights) {
      let sum = 0;
      for (let c = 0; c < 4; c++) sum += W.getComponent(i, c);
      for (let c = 0; c < 4; c++) { bones[j + c] = tie(B.getComponent(i, c)); weights[j + c] = W.getComponent(i, c) / sum; }
    } else { bones[j] = tie(S.getX(i)); bones[j + 1] = tie(S.getY(i)); bones[j + 2] = S.getZ(i); bones[j + 3] = S.getW(i); }
  }
  const mine: Record<string, THREE.BufferAttribute> = weights
    ? { aBones: new THREE.BufferAttribute(bones, 4), aWeights: new THREE.BufferAttribute(weights, 4) }
    : { aSkin: new THREE.BufferAttribute(bones, 4) };
  const c = new THREE.BufferGeometry();
  c.attributes = { ...g.attributes, ...mine }; c.userData = g.userData; c.name = g.name;
  c.setIndex(new THREE.BufferAttribute(from instanceof Uint16Array ? Uint16Array.from(out) : Uint32Array.from(out), 1));
  c.boundingSphere = g.boundingSphere; c.boundingBox = g.boundingBox;
  g.addEventListener('dispose', () => {
    const all = c.attributes;
    c.attributes = { ...mine }; c.dispose(); c.index?.dispose(); c.attributes = all;
  });
  return c;
}

let swapped: THREE.Object3D | null = null, stand: THREE.Group | null = null;
const groups = new WeakMap<THREE.Object3D, THREE.Group>();

export function wholeBody(holder: THREE.Object3D) {
  if (!stand || !swapped || stand.parent !== holder) return;
  swapped.visible = true; stand.removeFromParent(); swapped = stand = null;
}

export function drawArms(joints: ArrayLike<number>, holder: THREE.Object3D, group: THREE.Object3D | undefined) {
  if (!group) return;
  wholeBody(holder);
  let g = groups.get(group);
  if (!g) {
    groups.set(group, (g = new THREE.Group()));
    g.name = 'arms';
    for (const o of group.children) {
      const m = o as THREE.Mesh, cut = m.isMesh ? armsCut(m.geometry, joints) : null;
      if (!cut) continue;
      const a = new THREE.Mesh(cut, m.material);
      a.userData.slot = m.userData.slot; a.receiveShadow = m.receiveShadow; a.frustumCulled = false; a.renderOrder = m.renderOrder;
      g.add(a);
    }
  }
  group.visible = false; holder.add(g); g.updateMatrixWorld(true);
  swapped = group; stand = g;
}
