import { Euler, Quaternion, Vector3 } from 'three/webgpu';
import { CHEST, HEAD, HIPS, JAW, NECK, SPINE, type Rig, clav, fing, foot, fore, hand, sx, thigh, toe, upper } from '../../characters/rig.ts';

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const ease = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a || 1e-4)); return t * t * (3 - 2 * t); };
export const out2 = (u: number) => { const t = 1 - clamp(u); return 1 - t * t; };
export const out3 = (u: number) => { const t = 1 - clamp(u); return 1 - t * t * t; };
export const in2 = (u: number) => { const t = clamp(u); return t * t; };
export const bump = (a: number, b: number, c: number, d: number, x: number) => ease(a, b, x) * (1 - ease(c, d, x));

const UP = new Vector3(0, 1, 0), X = new Vector3(1, 0, 0);
const q = new Quaternion(), q2 = new Quaternion(), e = new Euler(), v = new Vector3(), w = new Vector3(), ax = new Vector3();

export const bent = (o: Quaternion, lean: number, turn = 0, tilt = 0) => o.setFromEuler(e.set(-lean, turn, -tilt, 'YXZ'));

export function turn(r: Rig, b: number, by: Quaternion) {
  if (b === HIPS) { r.local[HIPS].premultiply(by); r.fk1(HIPS); return; }
  r.fk1(b);
  r.setWorld(b, q.multiplyQuaternions(by, r.world[b]));
}
export const bend = (r: Rig, b: number, lean: number, tw = 0, tilt = 0) => turn(r, b, bent(q2, lean, tw, tilt));

export function yawOf(r: Rig, b: number) { v.set(0, 0, -1).applyQuaternion(r.world[b]); return Math.atan2(-v.x, -v.z); }

export interface Torso { x: number; y: number; z: number; hip: number; chest: number; lean: number; tilt: number }
export const torso = (): Torso => ({ x: 0, y: 0, z: 0, hip: 0, chest: 0, lean: 0, tilt: 0 });

const feet = [0, 1].map(() => ({ p: new Vector3(), q: new Quaternion(), knee: new Vector3() }));
const headWas = new Quaternion();
export const footAt = (s: number) => feet[s];

export function hold(r: Rig) {
  headWas.copy(r.world[HEAD]);
  for (let s = 0; s < 2; s++) {
    const f = feet[s], a = thigh(s);
    f.p.copy(r.at[a + 2]); f.q.copy(r.world[a + 2]);
    v.subVectors(r.at[a + 2], r.at[a]).normalize();
    f.knee.subVectors(r.at[a + 1], r.at[a]); f.knee.addScaledVector(v, -f.knee.dot(v));
  }
}

export function carry(r: Rig, o: Torso) {
  r.root.x += o.x; r.root.y += o.y; r.root.z += o.z;
  bend(r, HIPS, o.lean * 0.25, o.hip, o.tilt * 0.3);
  const rest = o.chest - o.hip;
  bend(r, SPINE, o.lean * 0.38, rest * 0.5, o.tilt * 0.35);
  bend(r, CHEST, o.lean * 0.37, rest * 0.5, o.tilt * 0.35);
  r.fk(NECK);
}

export function steady(r: Rig, keep: number, nod = 0, gaze = 0, cock = 0) {
  r.fk1(NECK); r.fk1(HEAD);
  const d = q2.copy(r.world[HEAD]).invert().premultiply(headWas);
  q.identity().slerp(d, keep * 0.5);
  r.setWorld(NECK, q.multiply(r.world[NECK]));
  r.fk1(HEAD);
  q.copy(r.world[HEAD]).slerp(headWas, keep / (2 - keep));
  r.setWorld(HEAD, q.premultiply(bent(q2, nod, gaze, cock)));
  r.fk1(JAW);
}

export function plant(r: Rig, s: number, dx = 0, lift = 0, dz = 0, pivot = 0, heel = 0, follow = 0) {
  const f = feet[s], a = thigh(s);
  r.fk1(a); r.fk1(a + 1); r.fk1(a + 2);
  const p = w.copy(f.p); p.x += dx; p.y += lift; p.z += dz;
  const rot = fq.copy(f.q);
  if (pivot) rot.premultiply(q.setFromAxisAngle(UP, pivot));
  if (heel > 0.001) {
    v.set(0, 0, -1).applyQuaternion(rot); v.y = 0; v.normalize();
    p.addScaledVector(v, 0.13 * (1 - Math.cos(heel))); p.y += 0.13 * Math.sin(heel);
    ax.crossVectors(UP, v).normalize();
    rot.premultiply(q.setFromAxisAngle(ax, heel));
    r.local[toe(s)].multiply(q.setFromAxisAngle(X, heel));
  }
  const knee = kv.copy(f.knee).applyAxisAngle(UP, follow);
  const side = v.subVectors(r.at[a + 2], r.at[a]).normalize();
  const now = ax.subVectors(r.at[a + 1], r.at[a]); now.addScaledVector(side, -now.dot(side));
  if (now.lengthSq() > 1e-6 && knee.lengthSq() > 1e-6) {
    now.normalize(); knee.addScaledVector(side, -knee.dot(side)).normalize();
    turn(r, a, q2.setFromUnitVectors(now, knee)); r.fk1(a + 1); r.fk1(a + 2);
  }
  r.reach(a, p, 0.03);
  r.turnTo(foot(s), rot);
}
const fq = new Quaternion(), kv = new Vector3();

export function nudge(r: Rig, s: number, dx: number, dy: number, dz: number) {
  if (Math.abs(dx) + Math.abs(dy) + Math.abs(dz) < 1e-4) return;
  const t = nv.copy(r.at[hand(s)]); t.x += dx; t.y += dy; t.z += dz;
  r.reach(upper(s), t, -0.03); r.fk1(fing(s));
}
const nv = new Vector3();

export function shrug(r: Rig, s: number, up: number, fwd: number) {
  r.local[clav(s)].multiply(q.setFromEuler(e.set(0, sx(s) * fwd, sx(s) * up, 'YXZ')));
  for (let i = clav(s); i <= fing(s); i++) r.fk1(i);
}

const kept = [0, 1, 2].map(() => new Quaternion());
export function reachArm(r: Rig, s: number, k: number, at: Vector3, elbow: Vector3, palm: Vector3) {
  if (k <= 0.001) return;
  const a = upper(s);
  for (let i = 0; i < 3; i++) kept[i].copy(r.local[a + i]);
  r.arm(s, at, elbow, palm);
  if (k < 0.999) for (let i = 0; i < 3; i++) r.local[a + i].copy(kept[i].slerp(r.local[a + i], k));
  for (let i = 0; i < 4; i++) r.fk1(a + i);
}

export function flare(r: Rig, s: number, outward: number, fwd = 0, open = 0) {
  r.local[upper(s)].premultiply(q.setFromEuler(e.set(fwd, 0, sx(s) * outward, 'ZXY')));
  if (open) r.local[fore(s)].premultiply(q.setFromAxisAngle(X, -open));
  for (let i = upper(s); i <= fing(s); i++) r.fk1(i);
}

export const jaw = (r: Rig, a: number) => { if (a > 0.001) { r.local[JAW].multiply(q.setFromAxisAngle(X, -a)); r.fk1(JAW); } };
