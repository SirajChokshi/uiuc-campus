import { Euler, Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import { CHEST, HEAD, HIPS, NB, NECK, SPINE, type Rig, clav, fing, foot, fore, hand, shin, sx, thigh, toe, upper } from '../rig.ts';

export type V = [number, number, number];

export interface Leg {
  at: V;
  knee: V;
  sole?: V;
  follow?: number;
  flex?: number;
  toes?: number;
}
export interface Arm {
  at: V;
  ground?: number;
  elbow: V;
  palm: V;
  point: V;
  grip?: number;
  shrug?: [number, number];
}
export interface Figure {
  hip: V;
  pelvis: V;
  spine: V;
  look: V;
  legs: [Leg, Leg];
  arms: [Arm, Arm];
}

const Z3: V = [0, 0, 0];
const FIELDS = 3 * 4 + 2 * 12 + 2 * 16;
function pack(f: Figure) {
  const o: number[] = [...f.hip, ...f.pelvis, ...f.spine, ...f.look];
  for (const l of f.legs) o.push(...l.at, ...l.knee, ...(l.sole ?? Z3), l.follow ?? 0, l.flex ?? 0, l.toes ?? 0);
  for (const a of f.arms) o.push(...a.at, a.ground ?? 0, ...a.elbow, ...a.palm, ...a.point, a.grip ?? 0.2, ...(a.shrug ?? [0, 0]));
  return Float64Array.from(o);
}

export class Path {
  private t: number[]; private k: Float64Array[]; private m: Float64Array[];
  readonly now = new Float64Array(FIELDS);
  constructor(keys: [number, Figure][]) {
    this.t = keys.map((k) => k[0]); this.k = keys.map((k) => pack(k[1]));
    const n = keys.length;
    this.m = this.k.map((k, i) => k.map((y, j) => {
      if (i === 0 || i === n - 1) return 0;
      const h0 = this.t[i] - this.t[i - 1], h1 = this.t[i + 1] - this.t[i];
      const a = (y - this.k[i - 1][j]) / h0, b = (this.k[i + 1][j] - y) / h1;
      if (a * b <= 0) return 0;
      const w0 = 2 * h1 + h0, w1 = h1 + 2 * h0;
      return (w0 + w1) / (w0 / a + w1 / b);
    }));
  }
  at(t: number) {
    const T = this.t, n = T.length;
    if (t <= T[0]) { this.now.set(this.k[0]); return this.now; }
    if (t >= T[n - 1]) { this.now.set(this.k[n - 1]); return this.now; }
    let i = 0; while (t > T[i + 1]) i++;
    const h = T[i + 1] - T[i], u = (t - T[i]) / h, u2 = u * u, u3 = u2 * u;
    const A = this.k[i], B = this.k[i + 1], MA = this.m[i], MB = this.m[i + 1];
    const a = 2 * u3 - 3 * u2 + 1, b = (u3 - 2 * u2 + u) * h, c = 3 * u2 - 2 * u3, d = (u3 - u2) * h;
    for (let j = 0; j < FIELDS; j++) this.now[j] = a * A[j] + b * MA[j] + c * B[j] + d * MB[j];
    return this.now;
  }
}
export const LEG = (s: number) => 12 + s * 12, ARM = (s: number) => 36 + s * 16;

const e = new Euler(), q = new Quaternion(), q2 = new Quaternion(), q3 = new Quaternion(), m0 = new Matrix4(), m1 = new Matrix4();
const v = new Vector3(), w = new Vector3(), x = new Vector3(), dir = new Vector3(), side = new Vector3(), mid = new Vector3(), end = new Vector3(), hinge = new Vector3(), u1 = new Vector3(), u2 = new Vector3(), tgt = new Vector3(), pole = new Vector3();
const X = new Vector3(1, 0, 0), DOWN = new Vector3(0, -1, 0), FWD = new Vector3(0, 0, -1), BACK = new Vector3(0, 0, 1);
const read = (o: Vector3, p: ArrayLike<number>, i: number) => o.set(p[i], p[i + 1], p[i + 2]);

function frame(m: Matrix4, d: Vector3, h: Vector3) {
  v.copy(d).normalize(); w.copy(h).addScaledVector(v, -h.dot(v)).normalize(); x.crossVectors(v, w);
  return m.makeBasis(x, v, w);
}
export function aim(out: Quaternion, d0: Vector3, h0: Vector3, d1: Vector3, h1: Vector3) {
  return out.setFromRotationMatrix(frame(m1, d1, h1).multiply(frame(m0, d0, h0).transpose()));
}

export function limb(r: Rig, a: number, target: Vector3, toward: Vector3, hint: Vector3) {
  const b = a + 1, c = a + 2;
  r.fk1(a);
  const l1 = r.len(a, b), l2 = r.len(b, c), o = r.at[a], most = (l1 + l2) * 0.998, band = 0.02;
  dir.subVectors(target, o);
  let d = dir.length();
  if (d < 1e-5) { dir.set(0, -1, 0); d = 1e-5; } else dir.divideScalar(d);
  if (d > most - band) d = most - band * Math.exp(-(d - most + band) / band);
  d = Math.max(d, 0.14);
  side.copy(toward).addScaledVector(dir, -toward.dot(dir));
  if (side.lengthSq() < 1e-8) side.set(0, 1, 0).addScaledVector(dir, -dir.y);
  side.normalize();
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(l1 * l1 - along * along, 0));
  mid.copy(o).addScaledVector(dir, along).addScaledVector(side, h); end.copy(o).addScaledVector(dir, d);
  u1.subVectors(mid, o).normalize(); u2.subVectors(end, mid).normalize();
  hinge.crossVectors(dir, side);
  r.setWorld(a, aim(q, DOWN, hint, u1, poleT.crossVectors(hinge, u1)));
  r.fk1(b);
  r.setWorld(b, aim(q, DOWN, hint, u2, poleT.crossVectors(hinge, u2)));
  r.fk1(c);
}
const flat = new Vector3(), poleT = new Vector3(), palm = new Vector3(), point = new Vector3(), cur = new Vector3(), palm0 = new Vector3(), want = new Vector3(), axis = new Vector3();

export function soleLow(r: Rig, s: number, o: Quaternion) {
  const h = r.rest[foot(s)].y, f = r.rest[toe(s)].z - r.rest[foot(s)].z;
  let lo = 9;
  for (const [y, z, k] of SOLE) lo = Math.min(lo, v.set(k * 0.04, -h * y, z < 0 ? f * -z : z).applyQuaternion(o).y);
  return lo;
}
const SOLE: V[] = [[0.9, 0.05, 0], [1, -0.9, 1], [1, -0.9, -1], [0.85, -1.35, 0], [0.8, 0.03, 1], [0.8, 0.03, -1]];

export function pose(r: Rig, p: ArrayLike<number>, floor = true) {
  r.reset();
  r.bend(HIPS, p[3], p[4], p[5]);
  r.bend(SPINE, p[6] * 0.5, p[7] * 0.45, p[8] * 0.5).bend(CHEST, p[6] * 0.5, p[7] * 0.55, p[8] * 0.5);
  r.fk();
  v.addVectors(r.at[thigh(0)], r.at[thigh(1)]).multiplyScalar(0.5);
  r.root.x += p[0] - v.x; r.root.y += p[1] - v.y; r.root.z += p[2] - v.z;
  r.fk();
  q2.setFromEuler(e.set(-p[9], p[10], -p[11], 'YXZ'));
  r.setWorld(NECK, q3.slerpQuaternions(r.world[CHEST], q2, 0.45));
  r.setWorld(HEAD, q2);

  for (let s = 0; s < 2; s++) {
    const i = LEG(s), follow = p[i + 9];
    read(tgt, p, i); read(pole, p, i + 3);
    for (let pass = 0; pass < 2; pass++) {
      limb(r, thigh(s), tgt, pole, FWD);
      q2.setFromEuler(e.set(p[i + 6], p[i + 7], -p[i + 8], 'YXZ'));
      if (follow > 0) q2.slerp(q3.copy(r.world[shin(s)]).multiply(q.setFromAxisAngle(X, p[i + 10])), Math.min(1, follow));
      if (!floor || pass) break;
      const low = r.at[foot(s)].y + soleLow(r, s, q2);
      if (low > -0.002) break;
      tgt.y = r.at[foot(s)].y - low;
    }
    r.setWorld(foot(s), q2);
    r.rot(toe(s), p[i + 11]); r.fk1(toe(s));
  }

  for (let s = 0; s < 2; s++) {
    const i = ARM(s), g = p[i + 3];
    r.shrug(s, p[i + 14], p[i + 15]); r.fk1(clav(s)); r.fk1(upper(s));
    read(tgt, p, i).addScaledVector(r.at[upper(s)], 1 - g);
    if (floor) tgt.y = Math.max(tgt.y, 0.045);
    limb(r, upper(s), tgt, read(pole, p, i + 4), BACK);
    read(palm, p, i + 7).normalize(); read(point, p, i + 10).normalize();
    palm0.set(-sx(s), 0, 0);
    axis.subVectors(r.at[hand(s)], r.at[fore(s)]).normalize();
    want.copy(point);
    const bendBy = axis.angleTo(want);
    if (bendBy > 1e-3) { q.setFromUnitVectors(axis, want); want.copy(axis).applyQuaternion(q3.identity().slerp(q, Math.min(0.7, 1.0 / bendBy))); }
    cur.copy(palm0).applyQuaternion(r.world[fore(s)]);
    aim(q2, DOWN, palm0, want, palm);
    flat.copy(palm0).applyQuaternion(q2); flat.applyQuaternion(q.setFromUnitVectors(want, axis));
    const sure = Math.min(1, poleT.copy(palm).addScaledVector(want, -palm.dot(want)).length() * 2.5);
    let ang = Math.atan2(v.crossVectors(cur, flat).dot(axis), cur.dot(flat));
    ang *= -sx(s);
    if (ang < -1.6) ang += Math.PI * 2;
    if (ang > 3.6) ang = 3.6 - (ang - 3.6) * 4.4;
    ang = Math.max(-1.6, Math.min(2.8, ang)) * -sx(s) * sure;
    r.setWorld(fore(s), q.setFromAxisAngle(axis, ang * 0.65).multiply(r.world[fore(s)]));
    r.fk1(hand(s));
    q3.copy(r.world[fore(s)]);
    q3.premultiply(q.setFromAxisAngle(axis, ang * 0.35));
    r.setWorld(hand(s), q3.premultiply(q.setFromUnitVectors(axis, want)));
    r.grip(s, p[i + 13]); r.fk1(fing(s));
  }
  return r;
}

export const armOn = (s: number, a: Arm): Arm => (s ? a : { ...a, at: [-a.at[0], a.at[1], a.at[2]], elbow: [-a.elbow[0], a.elbow[1], a.elbow[2]], palm: [-a.palm[0], a.palm[1], a.palm[2]], point: [-a.point[0], a.point[1], a.point[2]] });
export const legOn = (s: number, l: Leg): Leg => (s ? l : { ...l, at: [-l.at[0], l.at[1], l.at[2]], knee: [-l.knee[0], l.knee[1], l.knee[2]], sole: l.sole && [l.sole[0], -l.sole[1], -l.sole[2]] });

const OTHER = Array.from({ length: NB }, (_, i) => (i < 6 ? i : i < 11 ? i + 5 : i < 16 ? i - 5 : i < 20 ? i + 4 : i - 4));

export function mirrorPose(r: Rig) {
  for (let i = 0; i < NB; i++) { const j = OTHER[i]; if (j > i) { qm.copy(r.local[i]); r.local[i].copy(r.local[j]); r.local[j].copy(qm); } }
  for (let i = 0; i < NB; i++) { const o = r.local[i]; o.y = -o.y; o.z = -o.z; }
  r.root.x = -r.root.x;
}

const qm = new Quaternion();
