import type { Animator } from '../../motion.ts';
import type { Rig } from '../../rig.ts';
import { carriesOn, readLeaving, recovering } from './blows.ts';
import { TAKEN } from './takes.ts';

export const dodging = (a: Animator) => a.layer?.clip.clip.name === 'react_dodge';

export const joltShare = (a: Animator) => (TAKEN.has(a.cur.clip.pose) ? 0.25 : 1);

export function settle(a: Animator, snap: Rig, spare: Rig, data: Float32Array, fade: number) {
  const f = a.leaving;
  if (!f || f.clip.loop || !TAKEN.has(f.clip.pose) || a.cutDur < 0.25 || a.rowA < f.start || a.rowA >= f.start + f.frames || carriesOn(a)) return;
  snap.blend(readLeaving(a, spare, data), Math.min(1, fade * 3));
}

export const unlooking = (a: Animator) => recovering(a) || ((a.cur.clip.name === 'startle' || a.cur.clip.name === 'hit') && TAKEN.has(a.cur.clip.pose));
