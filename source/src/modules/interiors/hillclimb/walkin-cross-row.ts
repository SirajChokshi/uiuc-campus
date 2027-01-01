import type { V3 } from '../../../core/physics.ts';
import { along, aside, point, type Doorway } from './walkin-api.ts';
import { SQUARE, type Mouth } from './walkin-cross-intent.ts';

const FROM = 5.5;
const PIER = 3.5;

export function rowAim(row: readonly Doorway[], p: V3, wx: number, wz: number, side: number, mouth: (d: Doorway) => Mouth, had?: Doorway | null): Doorway | null {
  if (row.length < 2) return null;
  const o = row[0], toward = -(wx * o.nx + wz * o.nz) * side, across = wz * o.nx - wx * o.nz;
  if (toward < SQUARE || Math.abs(p.y - o.at.y) > 1.6) return null;
  const a = along(o, p.x, p.z) * side, reach = mouth(o).reach;
  if (a < 0.05 || a > reach + FROM) return null;
  const hit = aside(o, p.x, p.z) + across * (Math.max(0, a - reach) / toward);
  const list = row.map((d) => ({ d, s: aside(o, d.at.x, d.at.z) + mouth(d).side, half: Math.max(0.1, d.width / 2 - 0.3) })).sort((m, n) => m.s - n.s);
  if (list.some((q) => Math.abs(hit - q.s) <= q.half)) return null;
  for (let i = 1; i < list.length; i++) {
    const l = list[i - 1], r = list[i];
    if (hit < l.s || hit > r.s) continue;
    if (r.s - l.s - l.d.width / 2 - r.d.width / 2 > PIER) return null;
    if (had === l.d || had === r.d) return had;
    const dl = hit - l.s, dr = r.s - hit;
    if (Math.abs(dl - dr) < 0.15) return row.indexOf(l.d) < row.indexOf(r.d) ? l.d : r.d;
    return dl < dr ? l.d : r.d;
  }
  return null;
}

export function rowStep(d: Doorway, m: Mouth, p: V3, side: number): V3 {
  const a = along(d, p.x, p.z) * side, line = Math.min(m.reach, 0.8) + 0.2, s = aside(d, p.x, p.z), off = Math.abs(s - m.side);
  const t = a > line + 0.3 ? line : Math.max(0.4, a - 0.6 * Math.max(0, 1 - off));
  return point(d, t * side, m.side, p.y);
}
