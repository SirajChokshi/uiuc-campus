
import { Quaternion, Vector3 } from 'three/webgpu';
import type { Baked } from '../../characters/anims.ts';
import { NB } from '../../characters/rig.ts';

const N = 96, W = NB * 8;
const AGREE = 0.05;
const STEADY = 0.02;

const q = new Quaternion(), p = new Vector3(), rest = new Vector3();

function travel(c: Baked, entering: boolean, poses: Float32Array, hip: Vector3) {
  const [dx, , dz] = c.clip.door!, far = dx * dx + dz * dz || 1;
  const frame = (f: number) => {
    const o = (c.start + f) * W;
    p.copy(hip).applyQuaternion(q.fromArray(poses, o));
    return ((p.x + poses[o + 4]) * dx + (p.z + poses[o + 6]) * dz) / far;
  };
  const out = (i: number) => {
    const u = ((entering ? i : N - i) / N) * c.frames, f = Math.min(c.frames - 1, Math.floor(u)), x = frame(f);
    return x + (frame(f + 1) - x) * (u - f);
  };
  const a = out(0), span = a - out(N) || 1, t = new Float32Array(N + 1);
  let most = 0;
  for (let i = 0; i <= N; i++) t[i] = most = Math.min(1, Math.max(most, (a - out(i)) / span));
  return t;
}

const at = (t: Float32Array, s: number) => {
  const u = Math.min(1, Math.max(0, s)) * N, i = Math.min(N - 1, Math.floor(u));
  return t[i] + (t[i + 1] - t[i]) * (u - i);
};
function where(t: Float32Array, y: number) {
  let i = 0;
  while (i < N - 1 && t[i + 1] < y) i++;
  return Math.min(1, Math.max(0, (i + (y - t[i]) / (t[i + 1] - t[i] || 1)) / N));
}

export interface Pairing { into: Float32Array; out: Float32Array }

export function pairClips(into: Baked, out: Baked, poses: Float32Array, joints: ArrayLike<number>): Pairing | null {
  if (!into.clip.door || !out.clip.door || into.frames < 2 || out.frames < 2) return null;
  rest.set(joints[0], joints[1], joints[2]);
  const a = travel(into, true, poses, rest), b = travel(out, false, poses, rest);
  let apart = 0;
  for (let i = 0; i <= N; i++) apart = Math.max(apart, Math.abs(a[i] - b[i]));
  if (apart < AGREE) return null;
  for (const t of [a, b]) for (let i = 0; i <= N; i++) t[i] = (1 - STEADY) * t[i] + (STEADY * i) / N;
  return { into: a, out: b };
}

export function paired(m: Pairing | null, seated: number, entering: boolean) {
  if (!m) return seated;
  return entering ? where(m.into, at(m.out, seated)) : where(m.out, at(m.into, seated));
}
