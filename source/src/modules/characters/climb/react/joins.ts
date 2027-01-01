import { Quaternion, Vector3 } from 'three/webgpu';
import type { Clip } from '../../anims.ts';
import { BONES, CHEST, HEAD, HIPS, NB, type Rig, foot, hand } from '../../rig.ts';
import { posed, twin } from './shape.ts';

export const JOIN = 0.3;
export const MOST_TURN = 900;

const ease = (x: number) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };
const fwd = new Vector3(), q = new Quaternion(), none = new Quaternion();

export function facingUp(r: Rig) {
  return fwd.set(0, 0, -1).applyQuaternion(r.world[CHEST]).y + fwd.set(0, 0, -1).applyQuaternion(r.world[HIPS]).y;
}

const MARKS = [HIPS, CHEST, HEAD, hand(0), hand(1), foot(0), foot(1)];
export function apart(a: Rig, b: Rig) {
  let d = 0;
  for (const i of MARKS) d += a.at[i].distanceTo(b.at[i]);
  return d / MARKS.length + Math.abs(facingUp(a) - facingUp(b));
}

export interface Pair { fall: Clip; rise: Clip }

export function pairFalls(falls: readonly Clip[], rises: readonly Clip[], rig: Rig): Pair[] {
  const a = twin(rig), starts = rises.map((c) => posed(c, twin(rig), 0));
  return falls.flatMap((fall) => {
    posed(fall, a, 1);
    const up = facingUp(a) >= 0;
    let best = -1, near = Infinity;
    starts.forEach((s, i) => {
      if ((facingUp(s) >= 0) !== up) return;
      const d = apart(a, s);
      if (d < near) { near = d; best = i; }
    });
    if (best < 0) return [];
    return [{ fall, rise: leaveFrom(rises[best], twin(rig).copy(a), starts[best]) }];
  });
}

function leaveFrom(c: Clip, from: Rig, first: Rig): Clip {
  const off = BONES.map((_, i) => from.local[i].clone().multiply(q.copy(first.local[i]).invert()));
  const shift = from.root.clone().sub(first.root), k = Math.min(1, JOIN / c.dur);
  return { ...c, pose: (r, t) => {
    c.pose(r, t);
    const w = 1 - ease(t / k);
    if (w <= 0) return;
    for (let i = 0; i < NB; i++) r.local[i].premultiply(q.slerpQuaternions(none, off[i], w));
    r.root.addScaledVector(shift, w);
  } };
}

export function fastestTurn(p: Pair, rig: Rig, fps = 30) {
  const r = twin(rig), was = BONES.map(() => new Quaternion());
  let most = 0, bone = '', at = 0, first = true, clock = 0;
  for (const c of [p.fall, p.rise]) {
    const n = Math.round(c.dur * fps);
    for (let f = 0; f <= n; f++) {
      c.pose(r.reset(), f / n);
      if (!first) for (let i = 0; i < NB; i++) {
        const d = ((was[i].angleTo(r.local[i]) * 180) / Math.PI) * fps;
        if (d > most) { most = d; bone = BONES[i]; at = clock + f / fps; }
      }
      for (let i = 0; i < NB; i++) was[i].copy(r.local[i]);
      first = false;
    }
    clock += c.dur;
  }
  return { most, bone, at };
}
