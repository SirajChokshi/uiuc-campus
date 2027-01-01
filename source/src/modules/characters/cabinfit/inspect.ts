import { Line3, Vector3 } from 'three/webgpu';
import { SEATS } from '../anims.ts';
import { gripFrame } from '../held.ts';
import { NB, Rig, hand, shin, thigh } from '../rig.ts';
import { regionOf } from './fit.ts';
import { matrices, pose, type Skin } from './hull.ts';
import type { SteeringWheel } from './types.ts';

const M = new Float32Array(NB * 12), mid = new Vector3();

export function drawn(s: Skin, row: Float32Array, k: number, out = new Float32Array(s.n * 3)) {
  return pose(s, matrices(row, 0, M), out, k, 0, -SEATS.drive * k, 0);
}

export function thin(s: Skin, cell = 0.015): Skin {
  const seen = new Set<number>(), keep: number[] = [];
  for (let i = 0; i < s.n; i++) {
    const key = ((regionOf(s.bone[i * 4]) * 512 + Math.floor(s.pos[i * 3] / cell) + 256) * 512 + Math.floor(s.pos[i * 3 + 1] / cell) + 128) * 512 + Math.floor(s.pos[i * 3 + 2] / cell) + 256;
    if (!seen.has(key)) { seen.add(key); keep.push(i); }
  }
  const q: Skin = { n: keep.length, pos: new Float32Array(keep.length * 3), bone: new Uint8Array(keep.length * 4), w: new Float32Array(keep.length * 4) };
  keep.forEach((i, j) => { q.pos.set(s.pos.subarray(i * 3, i * 3 + 3), j * 3); q.bone.set(s.bone.subarray(i * 4, i * 4 + 4), j * 4); q.w.set(s.w.subarray(i * 4, i * 4 + 4), j * 4); });
  return q;
}

export function judgeHands(r: Rig, row: Float32Array, k: number, wheel?: SteeringWheel) {
  r.read(row, 0);
  const fists = [0, 1].map((s) => new Vector3().setFromMatrixPosition(gripFrame(r, s)));
  let off = 0, lap = 0;
  const near = new Vector3(), seg = new Line3();
  const onThigh = (t: number, u: number, out: Vector3) => (t < 2 ? out.lerpVectors(r.at[thigh(t)], r.at[shin(t)], u)
    : out.lerpVectors(r.at[thigh(0)], r.at[shin(0)], u).lerp(mid.lerpVectors(r.at[thigh(1)], r.at[shin(1)], u), 0.5));
  for (const s of [0, 1]) {
    const f = r.carry(hand(s), fists[s].x, fists[s].y, fists[s].z);
    if (wheel) {
      const axis = new Vector3(...wheel.axis).normalize(), d = near.set(f.x * k, (f.y - SEATS.drive) * k, f.z * k).sub(new Vector3(...wheel.at)), h = d.dot(axis);
      off = Math.max(off, Math.hypot(Math.sqrt(Math.max(0, d.lengthSq() - h * h)) - wheel.r, h));
      continue;
    }
    let best = Infinity;
    for (let t = 0; t < 3; t++) { onThigh(t, 0.2, seg.start); onThigh(t, 0.75, seg.end); best = Math.min(best, seg.closestPointToPoint(f, true, near).distanceTo(f)); }
    lap = Math.max(lap, best);
  }
  return { off, lap };
}

export const ON_WHEEL = 0.04, IN_LAP = 0.2;
