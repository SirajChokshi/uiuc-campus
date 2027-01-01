import type { XZ } from '../../../core/data.ts';
import { dist, type Obstacles, Path } from '../nav.ts';

type Ground = Pick<Obstacles, 'inBuilding' | 'free' | 'findPath' | 'crosses' | 'nearestFree'>;

export const covered = (o: Pick<Obstacles, 'free'>, x: number, z: number) => !o.free(x, z, 0.01, false);

export function through(o: Pick<Obstacles, 'free'>, ax: number, az: number, bx: number, bz: number, step = 1) {
  const l = dist(ax, az, bx, bz), n = Math.max(1, Math.ceil(l / step));
  let k = 0;
  for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; if (covered(o, ax + (bx - ax) * t, az + (bz - az) * t)) k++; }
  return (k / n) * l;
}

export function landing(o: Pick<Obstacles, 'free'>, x: number, z: number, max: number, walk: (x: number, z: number) => boolean | XZ): XZ | null {
  const first: { x: number; z: number; d: number }[] = [];
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2, ux = Math.cos(a), uz = Math.sin(a);
    for (let d = 1; d <= max; d += 1) {
      if (!covered(o, x + ux * d, z + uz * d)) {
        const px = x + ux * (d + 1), pz = z + uz * (d + 1);
        if (o.free(px, pz, 0.45)) first.push({ x: px, z: pz, d });
        break;
      }
    }
  }
  first.sort((m, n) => m.d - n.d);
  for (const c of first) {
    const w = walk(c.x, c.z);
    if (w) return w === true ? [c.x, c.z] : w;
  }
  return null;
}

export function outside(o: Pick<Obstacles, 'free'>, x: number, z: number, max = 16): XZ | null {
  return landing(o, x, z, max, () => true);
}

export function via(o: Ground, ax: number, az: number, at: XZ, tx: number, tz: number): Path | null {
  const d = dist(ax, az, tx, tz), l = dist(at[0], at[1], tx, tz) || 1, along = ((ax - tx) * (at[0] - tx) + (az - tz) * (at[1] - tz)) / l, off = Math.abs((az - tz) * (at[0] - tx) - (ax - tx) * (at[1] - tz)) / l;
  if ((along > 0 && along < l + 0.5 && off < 1) || (d < 3.5 && off < 3 && along > -0.5)) return new Path([[ax, az], [tx, tz]]);
  const pts = o.findPath(ax, az, at[0], at[1], 0.4, 1.5, 4000), e = pts[pts.length - 1];
  if (!e || dist(e[0], e[1], at[0], at[1]) > 2.5) return null;
  return new Path([...pts, [tx, tz]]);
}

export function shore(o: Ground, ax: number, az: number, tx: number, tz: number, spread = 0): Path | null {
  const l = dist(ax, az, tx, tz) || 1, ux = (ax - tx) / l, uz = (az - tz) / l;
  let at: XZ | null = null;
  for (let d = 1; d < l; d += 1.5) {
    const x = tx + ux * (d + 1.5), z = tz + uz * (d + 1.5);
    if (!covered(o, tx + ux * d, tz + uz * d) && o.free(x, z, 0.6)) {
      at = spread && o.free(x - uz * spread, z + ux * spread, 0.6) ? [x - uz * spread, z + ux * spread] : [x, z];
      break;
    }
  }
  at ??= o.nearestFree(tx, tz, 0.6, 60);
  if (covered(o, at[0], at[1])) return null;
  if (dist(ax, az, at[0], at[1]) < 1.5) return new Path([[ax, az], [ax + 0.01, az]]);
  const pts = o.findPath(ax, az, at[0], at[1], 0.4, 1.5, 3000);
  return pts.length > 1 ? new Path(pts) : null;
}
