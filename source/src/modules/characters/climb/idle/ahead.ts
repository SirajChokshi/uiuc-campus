import type { Baked } from '../../anims.ts';
import type { Animator } from '../../motion.ts';
import { Rig, fore, hand, upper } from '../../rig.ts';

const RATE = 4;
const seen = new WeakMap<Baked, Float32Array>();
let probe: Rig | null = null;

export function hangOf(R: Rig) {
  const len = R.len(upper(0), fore(0)) + R.len(fore(0), hand(0));
  return Math.min(R.at[upper(0)].y - R.at[hand(0)].y, R.at[upper(1)].y - R.at[hand(1)].y) / len;
}

export const spare = (R: Rig) => (probe ??= new Rig(R.rest.flatMap((p) => p.toArray())));

function table(c: Baked, R: Rig) {
  let T = seen.get(c);
  if (!T) {
    const P = spare(R);
    T = new Float32Array(Math.max(1, Math.ceil(c.clip.dur * RATE)));
    for (let i = 0; i < T.length; i++) { c.clip.pose(P.reset(), i / T.length); T[i] = hangOf(P.fk()); }
    seen.set(c, T);
  }
  return T;
}

export function calmFor(a: Animator, R: Rig, most: number) {
  const c = a.cur, dur = c.clip.dur;
  if (!(dur > 0) || !c.clip.pose) return Infinity;
  const T = table(c, R), n = T.length, i0 = Math.floor(((a.time % dur) / dur) * n), per = dur / n;
  for (let i = 0; i <= Math.min(n, Math.ceil(most / per)); i++) if (T[(i0 + i) % n] < 0.9) return i * per;
  return Infinity;
}

export function raisedIn(c: Baked, R: Rig): [number, number] | null {
  const dur = c.clip.dur;
  if (!(dur > 10) || !c.clip.pose) return null;
  const T = table(c, R), n = T.length, per = dur / n;
  const i = T.findIndex((v) => v < 0.75);
  if (i <= 0) return null;
  let j = i; while (j < n && T[j] < 0.9) j++;
  let s = i; while (s > 0 && T[s] < 0.9) s--;
  return j < n && j - s < 10 * RATE ? [Math.max(0, s * per - 0.5), Math.min(dur - 0.05, j * per + 0.6)] : null;
}
