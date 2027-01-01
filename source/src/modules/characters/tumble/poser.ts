import { Euler, Quaternion, Vector3 } from 'three/webgpu';
import { CHEST, HEAD, HIPS, NB, NECK, SPINE, type Rig, clav, foot, hand, shin, sx, thigh, toe, upper } from '../rig.ts';

export type P = readonly [number, number, number];
export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const ease = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

export interface Leg { at: P; knee: P; flat?: number; yaw?: number; pitch?: number; flex?: number }
export interface Arm { at: P; elbow: P; palm?: P; point?: P; grip?: number }
export interface Key { hip: P; tip?: P; bend?: P; nod?: P; legs: [Leg, Leg]; arms: [Arm, Arm] }

const Z3: P = [0, 0, 0];
const FWD = new Vector3(0, 0, -1), X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0);
const e = new Euler();

export function curve(times: number[], rows: number[][]) {
  const n = times.length, m = rows[0].length;
  const slope = rows.map((r, i) => r.map((v, c) => {
    if (i === 0 || i === n - 1) return 0;
    const a = (v - rows[i - 1][c]) / (times[i] - times[i - 1]), b = (rows[i + 1][c] - v) / (times[i + 1] - times[i]);
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  }));
  const out = new Array<number>(m);
  return (t: number) => {
    if (t <= times[0]) return rows[0];
    if (t >= times[n - 1]) return rows[n - 1];
    let i = 0;
    while (t > times[i + 1]) i++;
    const h = times[i + 1] - times[i], u = (t - times[i]) / h, u2 = u * u, u3 = u2 * u;
    const A = 2 * u3 - 3 * u2 + 1, B = (u3 - 2 * u2 + u) * h, C = 3 * u2 - 2 * u3, D = (u3 - u2) * h;
    for (let c = 0; c < m; c++) out[c] = A * rows[i][c] + B * slope[i][c] + C * rows[i + 1][c] + D * slope[i + 1][c];
    return out;
  };
}

function tipQ(q: Quaternion, fwd: number, right: number, yaw: number) {
  const a = Math.hypot(fwd, right);
  q.setFromAxisAngle(Y, yaw);
  if (a > 1e-6) q.multiply(new Quaternion().setFromAxisAngle(new Vector3(-fwd / a, 0, -right / a), a));
  return q;
}
function trunk(r: Rig, v: number[]) {
  r.root.set(v[0] - r.rest[HIPS].x, v[1] - r.rest[HIPS].y, v[2] - r.rest[HIPS].z);
  tipQ(r.local[HIPS], v[3], v[4], v[5]);
  r.bend(SPINE, v[6] / 2, v[7] / 2, v[8] / 2).bend(CHEST, v[6] / 2, v[7] / 2, v[8] / 2);
  r.bend(NECK, v[9] * 0.4, v[10] * 0.4, v[11] * 0.4).bend(HEAD, v[9] * 0.6, v[10] * 0.6, v[11] * 0.6);
  for (let i = 0; i <= 5; i++) r.fk1(i);
  r.fk1(clav(0)); r.fk1(clav(1)); r.fk1(upper(0)); r.fk1(upper(1)); r.fk1(thigh(0)); r.fk1(thigh(1));
}

const head = (k: Key) => [...k.hip, ...(k.tip ?? Z3), ...(k.bend ?? Z3), ...(k.nod ?? Z3)];
const norm = (v: Vector3) => v.normalize().toArray();

const LEG = 13, ARM = 17;

function pack(r: Rig, k: Key) {
  const v = head(k);
  r.reset(); trunk(r, v);
  const inv = (parent: number) => r.world[parent].clone().invert();
  const rel = (root: number, parent: number, at: P) => new Vector3(...at).sub(r.at[root]).applyQuaternion(inv(parent)).toArray();
  const dir = (parent: number, d: P) => norm(new Vector3(...d).applyQuaternion(inv(parent)));
  const aim = (d: P | undefined) => (d ? norm(new Vector3(...d)) : [0, 0, 0]);
  for (const s of [0, 1]) {
    const l = k.legs[s];
    v.push(...rel(thigh(s), HIPS, l.at), ...dir(HIPS, l.knee), ...l.at, l.flat ?? 0, l.yaw ?? -sx(s) * 0.1, l.pitch ?? 0, l.flex ?? -0.25);
  }
  k.arms.forEach((m, s) => {
    v.push(...rel(upper(s), CHEST, m.at), ...dir(CHEST, m.elbow), ...m.at, m.palm ? 1 : 0, ...aim(m.palm), ...aim(m.point), m.grip ?? 0.1);
  });
  return v;
}

const t1 = new Vector3(), t2 = new Vector3(), pole = new Vector3(), q1 = new Quaternion(), q2 = new Quaternion();
function unpack(r: Rig, v: number[]) {
  trunk(r, v);
  for (const s of [0, 1]) {
    const o = 12 + s * LEG, f = thigh(s), flat = v[o + 9];
    t1.set(v[o], v[o + 1], v[o + 2]).applyQuaternion(r.world[HIPS]).add(r.at[f]).lerp(t2.set(v[o + 6], v[o + 7], v[o + 8]), flat);
    t1.y = Math.max(t1.y, 0.06);
    pole.set(v[o + 3], v[o + 4], v[o + 5]).applyQuaternion(r.world[HIPS]);
    r.ik(f, shin(s), foot(s), t1, pole, FWD);
    q1.setFromAxisAngle(X, v[o + 12]).premultiply(r.world[shin(s)]);
    q2.setFromEuler(e.set(v[o + 11], v[o + 10], 0, 'YXZ'));
    r.setWorld(foot(s), q1.slerp(q2, flat));
    r.rot(toe(s), Math.max(0, -v[o + 11]) * flat);
  }
  for (const s of [0, 1]) {
    const o = 12 + 2 * LEG + s * ARM, k = v[o + 9];
    t1.set(v[o], v[o + 1], v[o + 2]).applyQuaternion(r.world[CHEST]).add(r.at[upper(s)]);
    t2.set(v[o + 6], v[o + 7], v[o + 8]);
    t1.lerp(t2, k);
    t1.y = Math.max(t1.y, 0.04);
    pole.set(v[o + 3], v[o + 4], v[o + 5]).applyQuaternion(r.world[CHEST]);
    const aim = new Vector3(v[o + 10], v[o + 11], v[o + 12]), pt = new Vector3(v[o + 13], v[o + 14], v[o + 15]);
    if (k > 0.01 && aim.lengthSq() > 1e-6) {
      const target = t1.clone();
      r.arm(s, target, pole);
      const a = r.local[upper(s) + 1].clone();
      r.arm(s, target, pole, aim.normalize(), pt.lengthSq() > 1e-4 ? pt.normalize() : undefined);
      if (k < 0.99) { r.local[upper(s) + 1].copy(a.slerp(r.local[upper(s) + 1], k)); r.local[hand(s)].slerp(q1.identity(), 1 - k); }
    } else r.arm(s, t1.clone(), pole);
    r.grip(s, v[o + 16]);
  }
  r.fk(clav(0));
  floor(r);
}

function floor(r: Rig) {
  let lo = 0;
  for (let i = 0; i < NB; i++) lo = Math.min(lo, r.at[i].y - (i <= CHEST ? 0.1 : i === HEAD ? 0.09 : i > 15 && (i - 16) % 4 === 1 ? 0.05 : 0.02));
  if (lo < 0) { r.root.y -= lo; r.fk(); }
}

export type Track = [number, Key][];

export function sequence(keys: Track) {
  const cache = new Map<number, (t: number) => number[]>();
  return (r: Rig, t: number) => {
    const id = r.rest[HIPS].y;
    let c = cache.get(id);
    if (!c) { cache.set(id, (c = curve(keys.map((k) => k[0]), keys.map((k) => pack(r, k[1]))))); r.reset(); }
    unpack(r, c(clamp(t)));
  };
}

const swap = (i: number) => (i < 6 ? i : i < 11 ? i + 5 : i < 16 ? i - 5 : i < 20 ? i + 4 : i - 4);
const spare = Array.from({ length: NB }, () => new Quaternion());
export function mirror(pose: (r: Rig, t: number) => void) {
  return (r: Rig, t: number) => {
    pose(r, t);
    for (let i = 0; i < NB; i++) { const q = r.local[i]; spare[swap(i)].set(q.x, -q.y, -q.z, q.w); }
    for (let i = 0; i < NB; i++) r.local[i].copy(spare[i]);
    r.root.x = -r.root.x;
    r.fk();
  };
}
