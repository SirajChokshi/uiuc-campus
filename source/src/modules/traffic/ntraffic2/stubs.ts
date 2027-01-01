import type { Road } from '../../../core/data.ts';

const lengthOf = (r: Road) => { let d = 0; for (let i = 1; i < r.points.length; i++) d += Math.hypot(r.points[i][0] - r.points[i - 1][0], r.points[i][1] - r.points[i - 1][1]); return d; };
const count = (r: Road) => Math.max(1, Math.round(Number(r.lanes) || Number(r.tags?.lanes) || 2));

export function mainLayout(end: Road, main: Road, len: number): Road | null {
  if (count(end) === count(main)) return null;
  const stub = lengthOf(end);
  return stub <= 25 && len - stub >= 2.5 * stub ? main : null;
}
