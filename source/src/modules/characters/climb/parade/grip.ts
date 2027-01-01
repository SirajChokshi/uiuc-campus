import { Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import { CHEST, HEAD, SPINE, type Rig, clav, fing, hand, sx } from '../../rig.ts';
import type { ParadeItem } from './names.ts';

type P3 = readonly [number, number, number];
const V = (p: P3) => new Vector3(p[0], p[1], p[2]);

export interface Fit {
  axis: Vector3;
  face: Vector3;
  at: Vector3;
  seat: Vector3;
  turn?: Quaternion;
}

const lean = (deg: number): P3 => [0, Math.cos((deg * Math.PI) / 180), -Math.sin((deg * Math.PI) / 180)];
const fit = (axis: P3, face: P3, at: P3, seat: P3 = [0, 0, 0]): Fit => ({ axis: V(axis).normalize(), face: V(face).normalize(), at: V(at).add(V(seat)), seat: V(seat) });

function flag(deg: number, fly: P3, seat: P3): Fit {
  const f = fit(lean(deg), fly, [0, 0, 0], seat);
  f.face.addScaledVector(f.axis, -f.face.dot(f.axis)).normalize();
  const x = f.face.clone().negate(), z = new Vector3().crossVectors(x, f.axis);
  f.turn = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, f.axis, z));
  return f;
}

function stick(deg: number, from: number, seat: P3): Fit {
  const was = V(lean(55)), tip = V([0, 0.1606, -0.2354]), fulcrum = tip.clone().addScaledVector(was, -0.28);
  const f = fit(lean(deg), lean(deg - 90), [0, 0, 0], seat);
  f.turn = new Quaternion().setFromUnitVectors(was, f.axis);
  f.seat.add(fulcrum).sub(fulcrum.clone().applyQuaternion(f.turn)).addScaledVector(f.axis, 0.14 - from);
  f.at.copy(tip).applyQuaternion(f.turn).add(f.seat);
  return f;
}

export const FITS: Record<Exclude<ParadeItem, 'snare'>, Fit> = {
  kazoo: fit([0, -0.9659, 0.2588], [0.2588, -0.25, -0.933], [-0.01, 0.1143, -0.038]),
  megaphone: fit([0, -0.3872, -0.922], [0, 0.922, -0.3872], [-0.004, 0.166, 0.0774], [0.004, 0, 0.004]),
  stick: stick(45, 0.115, [0.006, 0, 0.004]),
  pompom: fit(lean(50), lean(140), [0, 0, 0], [0.006, 0, 0.004]),
  paddle: fit(lean(40), lean(130), [-0.004, 0.1721, -0.1536], [0.006, 0, 0.004]),
  balloon: fit([0, 1, 0], [0, 0, -1], [0, 0, 0], [-0.042, 0.005, 0.004]),
  flag: flag(40, [1, 0, 0], [0.004, 0, 0.002]),
};

export const SNARE = { wear: new Vector3(0, 0.955, -0.15), head: new Vector3(0, 0.075, -0.2228), radius: 0.17 };

export const LIPS = new Vector3(0, 1.556, -0.104);

const G = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(new Vector3(1, 0, 0), new Vector3(0, 0, -1), new Vector3(0, 1, 0)));
const GI = G.clone().invert();

const offset = (r: Rig, s: number, out: Vector3) => out.subVectors(r.rest[fing(s)], r.rest[hand(s)]).multiplyScalar(0.85).setX(out.x - sx(s) * 0.03);

const m0 = new Matrix4(), m1 = new Matrix4(), a = new Vector3(), b = new Vector3(), c = new Vector3();
function basis(m: Matrix4, u: Vector3, v: Vector3) {
  a.copy(u).normalize();
  b.copy(v).addScaledVector(a, -v.dot(a)).normalize();
  return m.makeBasis(a, b, c.crossVectors(a, b));
}
const side = (s: number, v: Vector3, out: Vector3) => out.set(s ? v.x : -v.x, v.y, v.z);
const u0 = new Vector3(), v0 = new Vector3(), PALM = new Vector3(-1, 0, 0), FINGERS = new Vector3(0, 0, -1);

export function aim(f: Fit, s: number, axis: Vector3, toward: Vector3, by: 'face' | 'palm' | 'fingers' = 'face', out = new Quaternion()) {
  basis(m0, side(s, f.axis, u0), side(s, by === 'face' ? f.face : by === 'palm' ? PALM : FINGERS, v0)).transpose();
  return out.setFromRotationMatrix(basis(m1, axis, toward).multiply(m0));
}

const p0 = new Vector3();
export const gripFor = (f: Fit, s: number, target: Vector3, q: Quaternion, out = new Vector3()) => out.copy(target).sub(side(s, f.at, p0).applyQuaternion(q));

const hq = new Quaternion(), off = new Vector3(), wrist = new Vector3(), palm = new Vector3(), point = new Vector3();
const kept = [0, 1, 2, 3].map(() => new Quaternion());

export function holdAt(r: Rig, s: number, at: Vector3, q: Quaternion, elbow: Vector3, grip = 0.85, k = 1) {
  if (k <= 0.001) return;
  const base = clav(s);
  if (k < 0.999) for (let i = 0; i < 4; i++) kept[i].copy(r.local[base + 1 + i]);
  hq.copy(q).multiply(GI);
  wrist.copy(at).sub(offset(r, s, off).applyQuaternion(hq));
  r.arm(s, wrist, elbow, palm.set(-sx(s), 0, 0).applyQuaternion(hq), point.set(0, -1, 0).applyQuaternion(hq));
  r.turnTo(hand(s), hq);
  r.grip(s, grip);
  if (k < 0.999) for (let i = 0; i < 4; i++) r.local[base + 1 + i].copy(kept[i].slerp(r.local[base + 1 + i], k));
  for (let i = 1; i < 5; i++) r.fk1(base + i);
}

export function gripOf(r: Rig, s: number, at: Vector3, q: Quaternion) {
  at.copy(offset(r, s, off)).applyQuaternion(r.world[hand(s)]).add(r.at[hand(s)]);
  q.multiplyQuaternions(r.world[hand(s)], G);
}
export function pointOf(r: Rig, f: Fit, s: number, out = new Vector3()) {
  gripOf(r, s, out, hq);
  return out.add(side(s, f.at, p0).applyQuaternion(hq));
}

export const onHead = (r: Rig, p: Vector3, out = new Vector3()) => r.carry(HEAD, p.x, p.y, p.z, out);

const w0 = new Vector3();
export function wornFrame(r: Rig, at: Vector3, q: Quaternion) {
  const w = SNARE.wear;
  r.carry(CHEST, w.x, w.y, w.z, at).lerp(r.carry(SPINE, w.x, w.y, w.z, w0), 0.4);
  q.slerpQuaternions(r.world[CHEST], r.world[SPINE], 0.4);
}
