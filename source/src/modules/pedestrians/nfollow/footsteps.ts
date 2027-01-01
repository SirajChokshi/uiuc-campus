import type { Route } from '../actors/router.ts';
import type { Obstacles } from '../obstacles.ts';

type Open = (ax: number, az: number, bx: number, bz: number, y: number) => boolean;

export function footsteps(trail: readonly number[], p: { x: number; y: number; z: number }, t: { x: number; y?: number; z: number }, mapped: Route | null,
  obs: Obstacles, open: Open | undefined, straight: (pts: number[]) => Route): Route | null {
  if (!open || trail.length < 4 || Math.abs((t.y ?? p.y) - p.y) > 1.5) return null;
  const d = Math.hypot(t.x - p.x, t.z - p.z);
  if (d > 30 || (mapped && !mapped.slip && mapped.line.len < d * 2.5 + 12)) return null;
  let at = -1, best = 8;
  for (let i = trail.length - 2; i >= Math.max(0, trail.length - 80); i -= 2) {
    const g = Math.hypot(trail[i] - p.x, trail[i + 1] - p.z);
    if (g < best) { best = g; at = i; }
  }
  if (at < 0) return null;
  const pts = [p.x, p.z, ...trail.slice(at), t.x, t.z];
  let len = 0, crossed = false;
  for (let i = 2; i < pts.length; i += 2) {
    const ax = pts[i - 2], az = pts[i - 1], bx = pts[i], bz = pts[i + 1], l = Math.hypot(bx - ax, bz - az);
    if (l < 0.05) continue;
    len += l;
    if (obs.inWater(bx, bz) || obs.buildingAt(bx, bz) || obs.buildingAt((ax + bx) / 2, (az + bz) / 2)) return null;
    const ex = ((bx - ax) / l) * 0.4, ez = ((bz - az) / l) * 0.4;
    if (!open(ax - ex, az - ez, bx + ex, bz + ez, p.y)) return null;
    crossed ||= !obs.clearLine(ax, az, bx, bz, 0.2);
  }
  if (!crossed || (mapped && !mapped.slip && len > mapped.line.len * 0.5)) return null;
  const r = straight(pts);
  r.slip = { s: r.line.len, x: t.x, z: t.z };
  r.trod = true;
  return r;
}
