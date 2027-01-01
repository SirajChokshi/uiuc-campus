import type { Block, Obstacles } from '../obstacles.ts';
import { crosses, dist, segT } from '../util.ts';

export function toSeg(x: number, z: number, ax: number, az: number, bx: number, bz: number) {
  const t = segT(x, z, ax, az, bx, bz), dx = ax + (bx - ax) * t - x, dz = az + (bz - az) * t - z;
  return dx * dx + dz * dz;
}

export function touches(b: Block, ax: number, az: number, bx: number, bz: number, r: number) {
  const m = r + b.r, c = b.ax, d = b.az, e = b.bx, f = b.bz;
  if (c > ax + m && c > bx + m && e > ax + m && e > bx + m) return false;
  if (c < ax - m && c < bx - m && e < ax - m && e < bx - m) return false;
  if (d > az + m && d > bz + m && f > az + m && f > bz + m) return false;
  if (d < az - m && d < bz - m && f < az - m && f < bz - m) return false;
  const m2 = m * m;
  if (toSeg(c, d, ax, az, bx, bz) < m2) return true;
  if (c === e && d === f) return false;
  return toSeg(e, f, ax, az, bx, bz) < m2 || toSeg(ax, az, c, d, e, f) < m2 || toSeg(bx, bz, c, d, e, f) < m2 || crosses(ax, az, bx, bz, c, d, e, f);
}

function meets(c: Block[] | undefined, ax: number, az: number, bx: number, bz: number, r: number, ignore: string | undefined) {
  if (c) for (let i = 0; i < c.length; i++) {
    const b = c[i];
    if ((ignore === undefined || b.owner !== ignore) && touches(b, ax, az, bx, bz, r)) return b;
  }
  return undefined;
}

export function sweep(obs: Obstacles, ax: number, az: number, bx: number, bz: number, r: number, ignore?: string): Block | undefined {
  const n = Math.max(1, Math.ceil(dist(bx - ax, bz - az) / 2.5));
  let f0: Block[] | undefined, l0: Block[] | undefined;
  for (let i = 0; i <= n; i++) {
    const x = ax + ((bx - ax) * i) / n, z = az + ((bz - az) * i) / n, f = obs.fixedAt(x, z), l = obs.liveAt(x, z);
    if (f !== f0) { f0 = f; const b = meets(f, ax, az, bx, bz, r, ignore); if (b) return b; }
    if (l !== l0) { l0 = l; const b = meets(l, ax, az, bx, bz, r, ignore); if (b) return b; }
  }
  return undefined;
}
