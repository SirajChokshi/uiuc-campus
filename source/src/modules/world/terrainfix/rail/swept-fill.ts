import type { Bank, Station } from '../../infra/earthworks/bank.ts';
import { CREST, REACH } from '../../infra/earthworks/shared.ts';
import type { V } from '../../infra/kit.ts';
import { clamp, lerp, smooth } from '../../util.ts';

export interface Sweep { f0: number; f1: number }

function front(w: { o0: number; o1: number }, S: Sweep, o: number) {
  if (o < w.o0) return Math.max(0, S.f0 + 0.2) * clamp((o - CREST - 0.6) / Math.max(0.3, w.o0 - CREST - 0.6), 0, 1);
  return Math.max(0, lerp(S.f0, S.f1, clamp((o - w.o0) / Math.max(0.1, w.o1 - w.o0), 0, 1.3)) + 0.2);
}

export function setback(B: Bank, q: Station, o: number) {
  if (q.off >= REACH) return 0;
  const w = B.wallNear(q.s);
  return w?.sweep ? front(w, w.sweep, o) * (1 - q.off / REACH) : 0;
}

function inward(B: Bank, q: Station): [number, number] {
  const k = !B.walls[1] || (B.walls[0] && q.s - B.s0 < B.s1 - q.s) ? 1 : -1;
  return [q.nz * B.d * k, -q.nx * B.d * k];
}

export function behind(B: Bank, q: Station, o: number, y: number): V {
  const x = q.x + q.nx * o, z = q.z + q.nz * o, m = setback(B, q, o);
  if (!m) return [x, y, z];
  const [ix, iz] = inward(B, q), X = x + ix * m, Z = z + iz * m, t = B.M.t, g = t.at(x, z);
  return [X, y + (t.at(X, Z) - g) * (1 - clamp((y - g) / 1.5, 0, 1)), Z];
}

export function unshear(B: Bank, s: number, o: number) {
  for (const k of [0, 1]) {
    const w = B.walls[k];
    if (!w?.sweep) continue;
    const off = k ? B.s1 - s : s - B.s0;
    if (off >= REACH) continue;
    const f = front(w, w.sweep, o);
    if (off < f) return -1;
    const u = ((off - f) * REACH) / (REACH - f);
    return k ? B.s1 - u : B.s0 + u;
  }
  return s;
}

export const sweptHold = (off: number, o: number, foot: number) => (1 - smooth(0.6, REACH, off)) * lerp(1, 1 - smooth(0.6, 3.5, off), smooth(foot - 2.5, foot, o));
