import { Quaternion, Vector3 } from 'three/webgpu';
import type { Clip } from '../../anims.ts';
import { addBend } from '../../motionfx/pose.ts';
import { CHEST, HEAD, HIPS, NB, NECK, Rig, SPINE, clav, foot, hand, sx, thigh, upper } from '../../rig.ts';

export const twin = (r: Rig) => new Rig(r.rest.flatMap((p) => p.toArray()));
export const posed = (c: Clip, r: Rig, t: number) => { c.pose(r.reset(), t); return r.fk(); };

const q = new Quaternion(), UP = new Vector3(0, 1, 0), X = new Vector3(1, 0, 0), Z = new Vector3(0, 0, 1);

export function swingBy(r: Rig, b: number, lean: number, turn = 0, tilt = 0) {
  q.identity();
  const d = new Quaternion();
  if (turn) q.multiply(d.setFromAxisAngle(UP, turn));
  if (lean) q.multiply(d.setFromAxisAngle(X, -lean));
  if (tilt) q.multiply(d.setFromAxisAngle(Z, -tilt));
  q.multiply(r.world[b]);
  if (b === HIPS) r.local[HIPS].copy(q); else r.setWorld(b, q);
  r.fk(b);
}

export function bendTorso(r: Rig, lean: number, turn = 0, tilt = 0) {
  addBend(r, SPINE, lean * 0.45, turn * 0.45, tilt * 0.45);
  addBend(r, CHEST, lean * 0.55, turn * 0.55, tilt * 0.55);
  r.fk(SPINE);
}
export function bendHead(r: Rig, down: number, turn = 0, tilt = 0) {
  addBend(r, NECK, down * 0.4, turn * 0.4, tilt * 0.4);
  addBend(r, HEAD, down * 0.6, turn * 0.6, tilt * 0.6);
  r.fk(NECK);
}
export function raiseShoulder(r: Rig, s: number, up: number, fwd = 0) {
  r.local[clav(s)].multiply(q.setFromAxisAngle(Z, sx(s) * up)).multiply(new Quaternion().setFromAxisAngle(UP, sx(s) * fwd));
  r.fk(clav(s));
}

export interface Ends { feet: Vector3[]; soles: Quaternion[]; hands: Vector3[] }
export const ends = (r: Rig): Ends => ({
  feet: [0, 1].map((s) => r.at[foot(s)].clone()),
  soles: [0, 1].map((s) => r.world[foot(s)].clone()),
  hands: [0, 1].map((s) => r.at[hand(s)].clone()),
});
export function putFoot(r: Rig, s: number, at: Vector3, sole: Quaternion) {
  r.reach(thigh(s), at, 0.04);
  r.turnTo(foot(s), sole);
}
export function putHand(r: Rig, s: number, at: Vector3) {
  const was = r.world[hand(s)].clone();
  r.reach(upper(s), at, 0);
  r.turnTo(hand(s), was);
}

export function amplify(r: Rig, rest: Rig, k: number, from = 0, to: number = NB) {
  for (let i = from; i < to; i++) {
    q.copy(rest.local[i]).invert().multiply(r.local[i]);
    const d = new Quaternion().slerp(q, k);
    r.local[i].multiplyQuaternions(rest.local[i], d);
  }
}

export function baked(like: Clip, rig: Rig, frames: number, pose: (r: Rig, t: number) => void): Clip {
  const r = twin(rig), W = NB * 4 + 3, data = new Float32Array((frames + 1) * W);
  for (let f = 0; f <= frames; f++) {
    pose(r.reset(), like.loop && f === frames ? 0 : f / frames);
    for (let i = 0; i < NB; i++) r.local[i].toArray(data, f * W + i * 4);
    r.root.toArray(data, f * W + NB * 4);
  }
  const a = new Quaternion(), b = new Quaternion(), o = NB * 4;
  return { ...like, frames, pose(out, t) {
    const x = Math.min(Math.max(t, 0), 1) * frames, i = Math.min(Math.floor(x), frames - 1), u = x - i, p = i * W, n = p + W;
    for (let k = 0; k < NB; k++) out.local[k].slerpQuaternions(a.fromArray(data, p + k * 4), b.fromArray(data, n + k * 4), u);
    out.root.set(data[p + o] + (data[n + o] - data[p + o]) * u, data[p + o + 1] + (data[n + o + 1] - data[p + o + 1]) * u, data[p + o + 2] + (data[n + o + 2] - data[p + o + 2]) * u);
  } };
}
