import type { XZ } from '../../../core/data.ts';
import { dist, Path } from '../graph.ts';

const WHOLE = new WeakMap<Path, XZ[]>();

export function stretch(c: Path, from: number, to: number): XZ[] {
  const a = Math.min(Math.max(from, 0), c.length), b = Math.min(Math.max(to, a), c.length), out: XZ[] = [c.sample(a).at];
  for (let i = 0; i < c.points.length; i++) if (c.s[i] > a + 0.5 && c.s[i] < b - 0.5) out.push(c.points[i].at);
  out.push(c.sample(b).at);
  return out;
}
export function outline(c: Path): readonly XZ[] {
  let o = WHOLE.get(c);
  if (!o) WHOLE.set(c, (o = c.points.map((p) => p.at)));
  return o;
}

export function coursePath(c: Path, along: number, gate: number | undefined, target: XZ | undefined): XZ[] | undefined {
  if (gate === undefined || !target || along > gate || dist(c.sample(gate).at, target) > 15) return undefined;
  return stretch(c, along, gate);
}

export const lengthOf = (pts: readonly XZ[]) => { let t = 0; for (let i = 1; i < pts.length; i++) t += dist(pts[i - 1], pts[i]); return t; };
