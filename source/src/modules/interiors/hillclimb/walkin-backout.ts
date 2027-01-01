
import { inPoly, inRect } from '../geom.ts';
import { alongOf, asideOf } from './walkin-portal-scan.ts';
import type { Site } from './walkin-portal-site.ts';

interface V3 { x: number; y: number; z: number }
type Threshold = Pick<Site, 'axes' | 'fit' | 'levels'>;

const HEAD = 1.5;
const CLEAR_OUT = 0.03;
const SLACK = 0.5;
const APART = 0.4;
const DEEP = 6, FAR = 8;

const roomed = (site: Threshold, x: number, y: number, z: number) => {
  for (const l of site.levels) {
    if (y < l.low - 0.5 || y > l.y + l.floor.height + 0.5 || !inRect(l.box, x, z)) continue;
    for (const r of l.rooms) if (inRect(r.box, x, z) && inPoly(r.room.polygon, x, z)) return true;
  }
  return false;
};

export function looksIn(site: Threshold, x: number, y: number, z: number, p: V3): boolean {
  const f = site.axes, D = site.fit.door, W = site.fit.way;
  const a = alongOf(f, x, z) - D.back;
  if (a < CLEAR_OUT || a > FAR + (D.front - D.back)) return false;
  const b = alongOf(f, p.x, p.z) - D.back;
  if (b < -DEEP || Math.hypot(x - p.x, z - p.z) < APART) return false;
  const s = asideOf(f, x, z), q = asideOf(f, p.x, p.z), up = y - f.y, head = p.y + HEAD - f.y;
  const k = b < 0 ? a / (a - b) : 1, at = s + (q - s) * k, h = up + (head - up) * k;
  if (at < Math.min(D.s0, W.s0) - SLACK || at > Math.max(D.s1, W.s1) + SLACK) return false;
  if (h > Math.max(D.y1, W.y1) + SLACK || h < Math.min(D.y0, W.y0) - SLACK) return false;
  return (s > D.s0 - SLACK && s < D.s1 + SLACK) || !roomed(site, x, y, z);
}
