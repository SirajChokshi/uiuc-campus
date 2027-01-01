import type { Release, WorldArea } from './api.ts';

export class Area {
  readonly x0: number; readonly z0: number; readonly x1: number; readonly z1: number;
  readonly r: number;
  readonly pts: Float64Array;

  constructor(a: WorldArea) {
    const list = 'path' in a ? a.path : [a.at];
    this.r = Math.max(0, a.r || 0);
    this.pts = new Float64Array(list.length * 2);
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    list.forEach(([x, z], i) => {
      this.pts[i * 2] = x; this.pts[i * 2 + 1] = z;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
    });
    this.x0 = x0 - this.r; this.x1 = x1 + this.r; this.z0 = z0 - this.r; this.z1 = z1 + this.r;
  }

  has(x: number, z: number, pad = 0) {
    if (x < this.x0 - pad || x > this.x1 + pad || z < this.z0 - pad || z > this.z1 + pad) return false;
    const P = this.pts, r = this.r + pad, rr = r * r;
    if (P.length === 2) return (x - P[0]) ** 2 + (z - P[1]) ** 2 <= rr;
    for (let i = 2; i < P.length; i += 2) {
      const ax = P[i - 2], az = P[i - 1], dx = P[i] - ax, dz = P[i + 1] - az, l = dx * dx + dz * dz;
      const t = l > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l)) : 0;
      const ex = x - ax - dx * t, ez = z - az - dz * t;
      if (ex * ex + ez * ez <= rr) return true;
    }
    return false;
  }

  near(x0: number, z0: number, x1: number, z1: number, pad = 0) {
    return x1 >= this.x0 - pad && x0 <= this.x1 + pad && z1 >= this.z0 - pad && z0 <= this.z1 + pad;
  }
}

export function hold<T>(list: T[], item: T, gone?: () => void): Release {
  list.push(item);
  return () => {
    const i = list.indexOf(item);
    if (i < 0) return;
    list.splice(i, 1);
    gone?.();
  };
}
