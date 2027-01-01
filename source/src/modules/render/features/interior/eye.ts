import type { N } from '../../tsl.ts';
import { smooth } from '../../weather.ts';
import { BY_DAY } from '../roomlight/dusk.ts';
import { DUSK, leans, NEAR } from '../roomlight/mood.ts';
import { L, type Field } from './bake.ts';

const SPOTS: [number, number][] = [[0, 0], [2, 0], [4, 0], [4, 2.5], [4, -2.5], [7, 0], [7, 3], [7, -3], [10, 0]];
const USUAL = 0.42, MAKE_UP = 0.6;

export interface Gains { sky: number; skyFill: number; lamp: number; lampFill: number; bounce: number }

export function adapt(f: Field, K: Gains, x: number, z: number, fx: number, fz: number, day: number): number | null {
  const here = f.roomAt(x, z);
  if (here < 0) return null;
  const out = 1 + (BY_DAY - 1) * day, night = Math.min(1, Math.max(0, (out - 0.6) * 2.5));
  let sum = 0, n = 0;
  for (const [a, b] of SPOTS) {
    const px = x + fx * a - fz * b, pz = z + fz * a + fx * b;
    if (f.roomAt(px, pz) !== here) continue;
    const E = Math.max(0, f.read(L.day, 0, px, pz)), fill = f.read(L.day, 3, px, pz), A = f.read(L.lamp, 0, px, pz), W = f.read(L.lamp, 3, px, pz);
    const power = 1 + (out - 1) * smooth(0.08, 0.5, E + 3 * Math.max(fill - 0.15, 0)), eve = leans(fill) * night;
    const lamp = power * (A * K.lamp * 0.8 * (1 + (NEAR - 1) * eve) + W * K.lampFill * (1 + (DUSK - 1) * eve));
    const sky = day * (K.sky * E * 0.6 + K.skyFill * fill);
    sum += Math.log(Math.max(0.03, (sky + lamp) * (1 + K.bounce * 0.3))); n++;
  }
  return n ? Math.min(1.8, Math.max(0.6, (USUAL / Math.exp(sum / n)) ** MAKE_UP)) : null;
}

export const FIXED = 1.22;

type Mood = { readonly bias: number; readonly adapt: number };
interface Graded { readonly heroGrade?: unknown; readonly roomGrade?: Mood | null }
export const authored = (I: object | null | undefined) => !!(I as Graded | null | undefined)?.heroGrade;
export const moodOf = (I: object | null | undefined) => (I as Graded | null | undefined)?.roomGrade;
export const metered = (shared: Record<string, N>) => typeof shared.exposure?.bias === 'function';
