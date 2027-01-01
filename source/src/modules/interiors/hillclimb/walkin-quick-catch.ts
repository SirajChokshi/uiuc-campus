
import { middle, onWay, type Way } from '../ewperf/inwalk-way.ts';

const ASIDE = 2.4, BEFORE = 0.6;

export function catchUp(w: Way, x: number, z: number): boolean {
  if (w.held || w.side < 0) return false;
  if (w.guide) return w.guide.catch(w, x, z, ASIDE, BEFORE);
  const q = onWay(w, x, z);
  if (q.t > w.out + BEFORE || q.t < -Math.max(w.in, 3)) return false;
  const m = middle(w, w.out), off = Math.abs(q.s - middle(w, q.t));
  const straight = w.span ? Math.abs(q.s - Math.max(Math.min(0, m), Math.min(Math.max(0, m), q.s))) : Math.abs(q.s - m);
  if (Math.min(off, straight) > ASIDE) return false;
  w.held = true; w.armed = true; w.deep = q.t < 0;
  return true;
}

export const recessed = (w: Way, x: number, z: number) => !w.guide && !w.held && w.side > 0 && onWay(w, x, z).t < 0.3;
