
import type { Building, Polygon, XZ } from '../../../core/data.ts';
import { inPoly, inRect, rectOf, type Rect } from '../geom.ts';

export const ONROOF = /penthouse|stair|spire|steeple|cupola|turret|chimney|smokestack|bell|clock|antenna/;

const SHARE = 0.3, AREA = 450;
const LEVEL = 0.4, RISE = 1.8;

const mid = (ys: number[], q: number) => ys[Math.min(ys.length - 1, Math.floor(ys.length * q))];
const sorted = (ys: number[]) => ys.sort((a, b) => a - b);

export function recordedTops(b: Building): ((p: XZ) => boolean) | null {
  const caps = (b.parts ?? []).filter((q) => typeof q?.kind === 'string' && ONROOF.test(q.kind.toLowerCase()) && q.polygon?.[0]?.length > 2)
    .map((q): { p: Polygon; box: Rect } => ({ p: q.polygon, box: rectOf(q.polygon[0]) }));
  return caps.length ? ([x, z]) => caps.some((c) => inRect(c.box, x, z) && inPoly(c.p, x, z)) : null;
}

function stepIn(ys: number[], cell: number): [number, number] | null {
  const n = ys.length;
  for (let lo = 0, hi = 0; lo < n; lo++) {
    if (lo && ys[lo] === ys[lo - 1]) continue;
    while (hi < n && ys[hi] <= ys[lo] + 2 * LEVEL) hi++;
    const level = hi - lo, tail = n - hi;
    if (!tail) break;
    if (tail > n * SHARE || tail * cell > AREA || level < n * 0.35) continue;
    const rest = ys.slice(hi), roof = mid(ys.slice(lo, hi), 0.5);
    if (mid(rest, 0.3) - roof >= RISE) return [ys[hi], roof];
  }
  return null;
}

export function withoutTops(ys: number[], told: boolean[], cell: number): number[] {
  const out = ys.slice();
  const cut = stepIn(sorted(ys.slice()), cell);
  if (cut) for (let i = 0; i < out.length; i++) if (out[i] >= cut[0]) out[i] = cut[1];
  const marked = told.filter(Boolean).length;
  if (marked && marked <= ys.length * 0.5) {
    const roof = mid(sorted(out.filter((_, i) => !told[i])), 0.8);
    for (let i = 0; i < out.length; i++) if (told[i] && out[i] - roof >= RISE) out[i] = roof;
  }
  return sorted(out);
}
