import { depthOf } from './fixtures.ts';
import { faceOf, glassOf, type Placed } from './kit/place.ts';
import { clamp } from './util.ts';

export interface Span { u0: number; u1: number; d: number }

export const LEAF = 0.07;
const STEP = 0.06;
const MOST = 1.2;
export const INTO = 0.3;

export const bodyOf = (p: Placed) => clamp(Math.max(faceOf(p), p.glass.length ? glassOf(p) : 0), 0, MOST);
export const leafOf = (dd: number, k?: Placed) => clamp(k && !k.glass.length ? depthOf(k.fx) : dd + LEAF, 0, MOST);

export function outline(a: number, c: number, d: number, parts: readonly Span[]): Span[] {
  const out: Span[] = [];
  const put = (u0: number, u1: number, k: number) => {
    u0 = Math.max(u0, a); u1 = Math.min(u1, c);
    if (u1 - u0 < 0.01) return;
    const last = out[out.length - 1];
    if (last && Math.abs(last.d - k) < STEP) { last.u1 = u1; last.d = Math.max(last.d, k); } else out.push({ u0, u1, d: k });
  };
  let u = a;
  for (const p of [...parts].sort((m, n) => m.u0 - n.u0)) {
    put(u, p.u0, d);
    put(Math.max(u, p.u0), p.u1, p.d);
    u = Math.max(u, Math.min(p.u1, c));
  }
  put(u, c, d);
  return out;
}
