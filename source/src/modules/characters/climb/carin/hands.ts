import type { Clip } from '../../anims.ts';

export interface Touch { side: number; on: 'handle' | 'leaf'; a: number; b: number; c: number; d: number }

const touches = new WeakMap<Clip['pose'], Touch[]>();

export function readHands(m: unknown): Touch[] | null {
  const list = (m as { hands?: unknown } | undefined)?.hands;
  if (!Array.isArray(list)) return null;
  const out: Touch[] = [];
  for (const t of list) {
    if (!Array.isArray(t) || t.length !== 6) continue;
    const [side, on, a, b, c, d] = t;
    if ((side !== 0 && side !== 1) || (on !== 'handle' && on !== 'leaf') || ![a, b, c, d].every(Number.isFinite)) continue;
    out.push({ side, on, a, b, c, d });
  }
  return out;
}
export const setHands = (c: Clip, t: Touch[]) => { touches.set(c.pose, t); };
export const handsOf = (c: Clip) => touches.get(c.pose);

const fitted = new WeakMap<object, number>();
export const markFitted = (a: { cut: number }) => { fitted.set(a, a.cut); };
export const fittedToCar = (a: { cut: number }) => fitted.get(a) === a.cut;
