import { Quaternion, Vector3 } from 'three/webgpu';
import type { Digit, Hand } from './bind.ts';
import { THUMB, THUMB_MOST, bendOf, toward } from './joints.ts';

export function curled(H: Hand, d: Digit, u: number) {
  const c = toward(u), out = [d.at[0].clone()], q = new Quaternion().setFromAxisAngle(H.fan, d.gather * c * c), r = new Quaternion();
  for (let j = 0; j < 3; j++) {
    q.multiply(r.setFromAxisAngle(d.axis[j], bendOf(d, j, u)));
    out.push(d.at[j + 1].clone().sub(d.at[j]).applyQuaternion(q).add(out[j]));
  }
  return out;
}

const NONE = new Quaternion();
const dir = (a: Vector3, b: Vector3) => b.clone().sub(a).normalize();

export function solveThumb(H: Hand, ix: Vector3[], md: Vector3[]): Quaternion[] {
  const t = H.digits[THUMB];
  const L = [0, 1, 2].map((j) => t.at[j].distanceTo(t.at[j + 1])), F = H.size * 0.165;
  const core = (f: Vector3[]) => f[0].clone().lerp(f[3], 0.5);
  const on = (f: Vector3[], u: number, off = 1) => {
    const p = f[1].clone().lerp(f[2], u), seg = dir(f[1], f[2]), o = p.clone().sub(core(f));
    o.addScaledVector(H.across, -o.dot(H.across)).addScaledVector(seg, -o.dot(seg)).normalize();
    return p.addScaledVector(o, F * off);
  };
  const second = on(ix, 0.6).addScaledVector(H.across, F * 0.5), aim = on(md, 0.5, 0.85).addScaledVector(H.across, -F * 0.5);
  const root = t.at[0], to = second.clone().sub(root), far = to.length();
  to.divideScalar(far);
  const d = Math.min(Math.max(far, Math.abs(L[0] - L[1]) + 0.005), (L[0] + L[1]) * 0.97);
  const x = (L[0] * L[0] - L[1] * L[1] + d * d) / (2 * d), y = Math.sqrt(Math.max(0, L[0] * L[0] - x * x));
  const pole = H.across.clone().multiplyScalar(0.8).addScaledVector(H.palm, 0.6).addScaledVector(H.along, -0.3);
  pole.addScaledVector(to, -pole.dot(to)).normalize();
  const end = root.clone().addScaledVector(to, d), knee = root.clone().addScaledVector(to, x).addScaledVector(pole, y);
  const want = [dir(root, knee), dir(knee, end), dir(end, aim)];

  const pad = H.across.clone().negate().lerp(H.palm, 0.45).normalize(), face = H.palm.clone().negate().lerp(H.across, -0.3).normalize();
  const world = new Quaternion(), out: Quaternion[] = [], here = root.clone(), got = new Vector3();
  for (let j = 0; j < 3; j++) {
    if (j) { here.addScaledVector(got, L[j - 1]); want[j] = dir(here, j === 1 ? end : aim); }
    const from = dir(t.at[j], t.at[j + 1]), now = from.clone().applyQuaternion(world), r = new Quaternion().setFromUnitVectors(now, want[j]);
    const swing = 2 * Math.acos(Math.min(1, Math.abs(r.w)));
    if (j < 2) {
      const a = want[j], p0 = pad.clone().applyQuaternion(world).applyQuaternion(r), p1 = face.clone();
      p0.addScaledVector(a, -p0.dot(a)).normalize(); p1.addScaledVector(a, -p1.dot(a)).normalize();
      const roll = Math.atan2(p0.clone().cross(p1).dot(a), p0.dot(p1)) * (j ? 0.5 : 0.6);
      const left = Math.sqrt(Math.max(0, THUMB_MOST[j] ** 2 - swing ** 2));
      r.premultiply(new Quaternion().setFromAxisAngle(a, Math.max(-left, Math.min(left, roll))));
    }
    const local = world.clone().invert().multiply(r).multiply(world), turn = 2 * Math.acos(Math.min(1, Math.abs(local.w)));
    if (turn > THUMB_MOST[j]) local.slerp(NONE, 1 - THUMB_MOST[j] / turn);
    out.push(local);
    world.multiply(local); got.copy(from).applyQuaternion(world);
  }
  return out;
}
