import type { Baked } from '../../anims.ts';
import type { Animator } from '../../motion.ts';
import { clamp } from '../../motionfx/pose.ts';
import { Rig, clav } from '../../rig.ts';
import { hangOf, raisedIn, spare } from './ahead.ts';
import { type Link, drift, drifting, share, via } from './link.ts';

export type Rest = 'hang' | 'fiddle' | 'cross';

export interface Take { clip: Baked; from: number; to: number; whole: boolean }

const found = new WeakMap<Baked, Map<Rest, Take>>();
let src: Rig | null = null;

export function takesOf(a: Animator, R: Rig): Map<Rest, Take> {
  const c = a.cur;
  let M = found.get(c);
  if (M) return M;
  found.set(c, (M = new Map()));
  const up = raisedIn(c, R);
  if (up) M.set('fiddle', { clip: c, from: up[0], to: up[1], whole: true });
  const x = a.clip('idle4');
  if (x?.clip.pose && x.clip.loop) {
    x.clip.pose(spare(R).reset(), 0.3);
    if (hangOf(spare(R).fk()) < 0.8) M.set('cross', { clip: x, from: 0, to: x.clip.dur, whole: false });
  }
  return M;
}

export function sample(R: Rig, T: Take, t: number) {
  const S = (src ??= new Rig(R.rest.flatMap((p) => p.toArray()))), d = T.clip.clip.dur;
  T.clip.clip.pose(S.reset(), (T.whole ? Math.min(T.to, T.from + t) : (T.from + t) % d) / d);
  return S;
}

export function takeArm(S: Rig, L: Link, s: number, T: Take, k: number, lead: number, left: number) {
  const A = L.arms[s], c0 = clav(s);
  for (let i = 0; i < 5; i++) A.q[i].copy(S.local[c0 + i]);
  A.via = T.whole ? 0 : 1; A.left = left;
  A.k = T.whole ? k : clamp((k - (s === lead ? 0 : 0.15)) / 0.85);
}

export function wearArm(R: Rig, L: Link, s: number) {
  const A = L.arms[s], c0 = clav(s);
  const d = drifting(A);
  if (A.k <= 0.001) {
    if (d) { drift(A, s, 1, R.local[c0 + 1]); drift(A, s, 2, R.local[c0 + 2]); R.fk(c0); }
    return;
  }
  for (let i = 0; i < 5; i++) A.under[i].copy(R.local[c0 + i]);
  if (d) { drift(A, s, 1, R.local[c0 + 1]); drift(A, s, 2, R.local[c0 + 2]); }
  for (let i = 0; i < 5; i++) via(A, s, i, R.local[c0 + i].slerp(A.q[i], share(A, i)));
  R.fk(c0);
}
