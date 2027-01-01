import { Quaternion } from 'three/webgpu';
import { mixGreets } from '../../animcrowd/greetrows.ts';
import type { Baked } from '../../anims.ts';
import type { Animator } from '../../motion.ts';
import { NB, mixRow } from '../../rig.ts';
import { moodOf } from './play.ts';
import { Bystanders, type Take } from './table.ts';

const W = NB * 8, spare = new Float32Array(W), qa = new Quaternion(), qb = new Quaternion();

const takeOf = (T: Bystanders, a: Animator, b: Baked): Take | null => {
  const n = b.clip.name, m = moodOf(a, n);
  if (m) return T.pick(m, a);
  return n === 'stagger' || n === 'point' || !T.by.has(n) ? null : T.pick(n, a);
};

const rowIn = (t: Take, b: Baked, row: number) => {
  const u = (row - b.start) / b.frames, c = t.baked;
  return c.start + Math.min(1, Math.max(0, u)) * c.frames;
};

export function farBystander(a: Animator, shared: Float32Array, out: Float32Array, row: number) {
  const T = Bystanders.now;
  if (!T.by.size || a.hero || a.moving) return false;
  const now = takeOf(T, a, a.cur), from = a.mix > 0 ? a.leaving : null, was = from ? takeOf(T, a, from) : null;
  if (!now && !was) return false;
  const B = now ? T.data : shared, rb = now ? rowIn(now, a.cur, a.rowB) : a.rowB;
  if (!from) { mixRow(B, rb, rb, 0, out, row); return true; }
  const A = was ? T.data : shared, ra = was ? rowIn(was, from, a.rowA) : a.rowA;
  if (was || !mixGreets(A, ra, ra, 0, out, row)) mixRow(A, ra, ra, 0, out, row);
  if (now || !mixGreets(B, rb, rb, 0, spare, 0)) mixRow(B, rb, rb, 0, spare, 0);
  const o = row * W, k = a.mix;
  for (let i = 0; i < W; i += 8) {
    qa.fromArray(out, o + i).slerp(qb.fromArray(spare, i), k).toArray(out, o + i);
    for (let c = 4; c < 7; c++) out[o + i + c] += (spare[i + c] - out[o + i + c]) * k;
  }
  return true;
}
