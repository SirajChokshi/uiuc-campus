import { Euler, Matrix4, Quaternion, Vector3 } from 'three/webgpu';

export const BONES = ['hips', 'spine', 'chest', 'neck', 'head', 'jaw',
  'clavL', 'upperL', 'foreL', 'handL', 'fingL', 'clavR', 'upperR', 'foreR', 'handR', 'fingR',
  'thighL', 'shinL', 'footL', 'toeL', 'thighR', 'shinR', 'footR', 'toeR'] as const;
export type BoneName = typeof BONES[number];
export const NB = BONES.length;
export const PARENT = [-1, 0, 1, 2, 3, 4, 2, 6, 7, 8, 9, 2, 11, 12, 13, 14, 0, 16, 17, 18, 0, 20, 21, 22];
export const HIPS = 0, SPINE = 1, CHEST = 2, NECK = 3, HEAD = 4, JAW = 5;
export const clav = (s: number) => 6 + s * 5, upper = (s: number) => 7 + s * 5, fore = (s: number) => 8 + s * 5, hand = (s: number) => 9 + s * 5, fing = (s: number) => 10 + s * 5;
export const thigh = (s: number) => 16 + s * 4, shin = (s: number) => 17 + s * 4, foot = (s: number) => 18 + s * 4, toe = (s: number) => 19 + s * 4;
export const sx = (s: number) => (s ? 1 : -1);

const e = new Euler(), qa = new Quaternion(), qb = new Quaternion(), m4 = new Matrix4();
const va = new Vector3(), vb = new Vector3(), vc = new Vector3(), vd = new Vector3(), ve = new Vector3();
const DOWN = new Vector3(0, -1, 0), FWD = new Vector3(0, 0, -1);

function basis(out: Quaternion, d0: Vector3, h0: Vector3, d1: Vector3, h1: Vector3) {
  const a = frame(d0, h0, new Matrix4()), b = frame(d1, h1, m4);
  return out.setFromRotationMatrix(b.multiply(a.transpose()));
}
function frame(d: Vector3, h: Vector3, m: Matrix4) {
  const y = va.copy(d).normalize(), z = vb.copy(h).addScaledVector(y, -h.dot(y)).normalize(), x = vc.crossVectors(y, z);
  return m.makeBasis(x, y, z);
}

export class Rig {
  rest: Vector3[];
  local = BONES.map(() => new Quaternion());
  world = BONES.map(() => new Quaternion());
  at = BONES.map(() => new Vector3());
  root = new Vector3();
  constructor(joints: ArrayLike<number>) {
    this.rest = BONES.map((_, i) => new Vector3(joints[i * 3], joints[i * 3 + 1], joints[i * 3 + 2]));
    this.reset();
  }
  len(a: number, b: number) { return this.rest[a].distanceTo(this.rest[b]); }
  reset() { for (const q of this.local) q.identity(); this.root.set(0, 0, 0); return this; }

  fk(from = 0) {
    for (let i = from; i < NB; i++) this.fk1(i);
    return this;
  }
  fk1(i: number) {
    const p = PARENT[i];
    if (p < 0) { this.world[i].copy(this.local[i]); this.at[i].copy(this.rest[i]).add(this.root); return; }
    this.world[i].multiplyQuaternions(this.world[p], this.local[i]);
    this.at[i].subVectors(this.rest[i], this.rest[p]).applyQuaternion(this.world[p]).add(this.at[p]);
  }
  setWorld(i: number, q: Quaternion) {
    this.local[i].copy(this.world[PARENT[i]]).invert().multiply(q);
    this.fk1(i);
  }
  carry(i: number, x: number, y: number, z: number, out = new Vector3()) {
    return out.set(x, y, z).sub(this.rest[i]).applyQuaternion(this.world[i]).add(this.at[i]);
  }

  rot(i: number, x: number, y = 0, z = 0) { this.local[i].setFromEuler(e.set(x, y, z, 'YXZ')); return this; }
  bend(i: number, lean: number, turn = 0, tilt = 0) { return this.rot(i, -lean, turn, -tilt); }

  ik(a: number, b: number, c: number, target: Vector3, pole: Vector3, hint0: Vector3, twistB = 0) {
    this.fk1(a);
    const l1 = this.len(a, b), l2 = this.len(b, c), o = this.at[a];
    const dir = new Vector3().subVectors(target, o);
    const d = Math.min(Math.max(dir.length(), Math.abs(l1 - l2) + 0.02), (l1 + l2) * 0.9995);
    dir.normalize();
    const side = new Vector3().copy(pole).addScaledVector(dir, -pole.dot(dir)).normalize();
    const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(l1 * l1 - along * along, 0));
    const mid = new Vector3().copy(o).addScaledVector(dir, along).addScaledVector(side, h);
    const end = new Vector3().copy(o).addScaledVector(dir, d);
    const u = new Vector3().subVectors(mid, o).normalize(), l = new Vector3().subVectors(end, mid).normalize();
    const hinge = new Vector3().crossVectors(dir, side);
    const hu = new Vector3().crossVectors(hinge, u), hl = new Vector3().crossVectors(hinge, l);
    this.setWorld(a, basis(qa, DOWN, hint0, u, hu));
    this.fk1(b);
    basis(qa, DOWN, hint0, l, hl);
    if (twistB) qa.premultiply(qb.setFromAxisAngle(l, twistB));
    this.setWorld(b, qa);
    this.fk1(c);
  }

  turnTo(i: number, q: Quaternion) { this.local[i].copy(qa.copy(this.world[PARENT[i]]).invert().multiply(q)); this.fk1(i); if (i + 1 < NB && PARENT[i + 1] === i) this.fk1(i + 1); }

  reach(a: number, target: Vector3, fwd = 0.02) {
    const b = a + 1, c = a + 2, o = this.at[a], l1 = this.len(a, b), l2 = this.len(b, c);
    const was = va.subVectors(this.at[c], o).normalize();
    const side = vb.subVectors(this.at[b], o); side.addScaledVector(was, -side.dot(was)); side.z -= fwd;
    const dir = vc.subVectors(target, o);
    const d = Math.min(Math.max(dir.length(), 0.1), (l1 + l2) * 0.999);
    dir.normalize(); side.addScaledVector(dir, -side.dot(dir)).normalize();
    const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(l1 * l1 - along * along, 0));
    const mid = vd.copy(o).addScaledVector(dir, along).addScaledVector(side, h), end = ve.copy(o).addScaledVector(dir, d);
    this.setWorld(a, qa.setFromUnitVectors(va.subVectors(this.at[b], o).normalize(), vb.subVectors(mid, o).normalize()).multiply(this.world[a]));
    this.fk1(b); this.fk1(c);
    this.setWorld(b, qa.setFromUnitVectors(va.subVectors(this.at[c], this.at[b]).normalize(), vb.subVectors(end, this.at[b]).normalize()).multiply(this.world[b]));
    this.fk1(c);
  }

  read(data: Float32Array, row: number) {
    const n = Math.floor(row), f = row - n, W = NB * 8;
    for (let i = 0; i < NB; i++) {
      const o = n * W + i * 8, p = PARENT[i];
      this.world[i].fromArray(data, o);
      if (f > 0) { this.world[i].slerp(qa.fromArray(data, o + W), f); va.set(data[o + W + 4] - data[o + 4], data[o + W + 5] - data[o + 5], data[o + W + 6] - data[o + 6]).multiplyScalar(f); } else va.set(0, 0, 0);
      this.at[i].copy(this.rest[i]).applyQuaternion(this.world[i]); this.at[i].x += data[o + 4] + va.x; this.at[i].y += data[o + 5] + va.y; this.at[i].z += data[o + 6] + va.z;
      if (p < 0) { this.local[i].copy(this.world[i]); this.root.subVectors(this.at[i], this.rest[i]); } else this.local[i].copy(qa.copy(this.world[p]).invert()).multiply(this.world[i]);
    }
    return this;
  }
  blend(o: Rig, k: number) { for (let i = 0; i < NB; i++) this.local[i].slerp(o.local[i], k); this.root.lerp(o.root, k); return this; }
  copy(o: Rig) { for (let i = 0; i < NB; i++) this.local[i].copy(o.local[i]); this.root.copy(o.root); return this; }

  leg(s: number, x: number, y: number, z: number, pitch = 0, yaw = 0, splay = 0.12) {
    const pole = new Vector3(Math.sin(-yaw) + sx(s) * splay, 0, -Math.cos(yaw));
    this.ik(thigh(s), shin(s), foot(s), new Vector3(x, y, z), pole, FWD);
    this.setWorld(foot(s), qa.setFromEuler(e.set(pitch, yaw, 0, 'YXZ')));
    this.rot(toe(s), pitch < 0 && y < this.rest[foot(s)].y + 0.12 ? -pitch : 0);
    this.fk1(toe(s));
  }

  arm(s: number, target: Vector3, elbow: Vector3, palm?: Vector3, point?: Vector3) {
    this.fk1(clav(s));
    this.ik(upper(s), fore(s), hand(s), target, elbow, BACK);
    const f = fore(s), h = hand(s);
    const axis = vd.subVectors(this.at[h], this.at[f]).normalize().clone();
    if (palm) {
      const cur = new Vector3(-sx(s), 0, 0).applyQuaternion(this.world[f]);
      const want = ve.copy(palm).addScaledVector(axis, -palm.dot(axis)).normalize();
      const ang = Math.atan2(new Vector3().crossVectors(cur, want).dot(axis), cur.dot(want));
      this.setWorld(f, qa.setFromAxisAngle(axis, ang * 0.7).multiply(this.world[f]));
      this.fk1(h);
      const dirv = point ? new Vector3().copy(axis).lerp(point.clone().normalize(), 0.85).normalize() : axis;
      this.setWorld(h, basis(qa, DOWN, new Vector3(-sx(s), 0, 0), dirv, palm));
    } else { this.local[h].identity(); this.fk1(h); }
    this.fk1(fing(s));
  }

  swing(s: number, fwd: number, out: number, elbow: number, twist = 0, roll = 0) {
    const k = sx(s);
    this.local[upper(s)].setFromEuler(e.set(fwd, 0, k * out, 'ZXY')).multiply(qa.setFromAxisAngle(DOWN, -k * twist));
    this.rot(fore(s), elbow);
    this.local[fore(s)].multiply(qa.setFromAxisAngle(DOWN, -k * roll));
    this.local[hand(s)].identity();
  }
  grip(s: number, g: number) { this.rot(fing(s), 0, 0, -sx(s) * g * 1.25); }
  shrug(s: number, up: number, fwd = 0) { this.rot(clav(s), 0, sx(s) * fwd, sx(s) * up); }

  write(out: Float32Array, o: number) {
    for (let i = 0; i < NB; i++, o += 8) {
      const q = this.world[i], t = va.copy(this.rest[i]).applyQuaternion(q).negate().add(this.at[i]);
      out[o] = q.x; out[o + 1] = q.y; out[o + 2] = q.z; out[o + 3] = q.w; out[o + 4] = t.x; out[o + 5] = t.y; out[o + 6] = t.z; out[o + 7] = 1;
    }
  }
}
const BACK = new Vector3(0, 0, 1);

export function mixRow(src: Float32Array, a: number, b: number, k: number, out: Float32Array, row: number) {
  const W = NB * 8, na = Math.floor(a), fa = a - na, nb = Math.floor(b), fb = b - nb, o = row * W;
  for (let i = 0; i < W; i += 8) {
    const A = na * W + i, B = nb * W + i;
    qa.fromArray(src, A); if (fa) qa.slerp(qb.fromArray(src, A + W), fa);
    for (let c = 4; c < 7; c++) out[o + i + c] = src[A + c] + (src[A + W + c] - src[A + c]) * fa;
    if (k > 0) { qa.slerp(copyQ.fromArray(src, B).slerp(qb.fromArray(src, B + W), fb), k); for (let c = 4; c < 7; c++) out[o + i + c] += (src[B + c] + (src[B + W + c] - src[B + c]) * fb - out[o + i + c]) * k; }
    qa.toArray(out, o + i);
  }
}
const copyQ = new Quaternion();
