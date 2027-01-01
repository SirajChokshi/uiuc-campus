import { finish, flood, search, type Field } from '../actors/grid.ts';
import type { Obstacles } from '../obstacles.ts';
import type { Lanes } from './lanes.ts';

export interface Clearance {
  ignore?: string;
  tag?: string;
  road: 'keep' | 'shy' | 'any';
  taken?: (x: number, z: number, r: number) => boolean;
}

const SLACK = 0.6;

export class Around {
  private obs: Obstacles;
  private lanes: Lanes;
  constructor(obs: Obstacles, lanes: Lanes) { this.obs = obs; this.lanes = lanes; }

  open(x: number, z: number, r: number, c: Clearance) {
    const o = this.obs;
    return !o.hits(x, z, r, c.ignore) && !o.inWater(x, z) && !o.buildingAt(x, z) && !c.taken?.(x, z, r);
  }

  clear(ax: number, az: number, bx: number, bz: number, r: number, c: Clearance, head = 0, tail = 0) {
    const o = this.obs, dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz);
    if (len < 1e-3) return true;
    if (o.crossesWall(ax, az, bx, bz, c.ignore)) return false;
    const n = Math.ceil(len / 0.35), keep = c.road === 'keep';
    for (let i = 1; i <= n; i++) {
      const t = (len * i) / n;
      if (t < head || t > len - tail) continue;
      const x = ax + (dx * i) / n, z = az + (dz * i) / n;
      if (o.hits(x, z, r, c.ignore) || o.inWater(x, z) || c.taken?.(x, z, r) || (keep && this.lanes.on(x, z))) return false;
    }
    return true;
  }

  private field(ax: number, az: number, bx: number, bz: number, r: number, c: Clearance, cell: number): Field {
    const ends = (x: number, z: number) => (x - ax) ** 2 + (z - az) ** 2 < SLACK * SLACK || (x - bx) ** 2 + (z - bz) ** 2 < SLACK * SLACK;
    const o = this.obs, inside = !!o.buildingAt(ax, az) || !!o.buildingAt(bx, bz);
    return {
      cost: (x, z) => {
        const road = c.road !== 'any' && this.lanes.on(x, z);
        if (ends(x, z)) return o.hits(x, z, 0.12, c.ignore) ? 0 : road ? 3 : 1.5;
        if (road && c.road === 'keep') return 0;
        if (o.hits(x, z, r, c.ignore) || o.inWater(x, z) || (!inside && o.buildingAt(x, z)) || c.taken?.(x, z, r)) return 0;
        return road ? 6 : 1;
      },
      step: cell < r * 2.2 ? (x, z, u, v) => !(ends(x, z) || ends(u, v)) || !o.crossesWall(x, z, u, v, c.ignore) : (x, z, u, v) => !o.crossesWall(x, z, u, v, c.ignore),
      clear: (x, z, u, v) => {
        const dry = c.road === 'shy' && !this.lanes.on(x, z) && !this.lanes.on(u, v);
        return this.clear(x, z, u, v, r * 0.85, dry ? { ...c, road: 'keep' } : c, ends(x, z) || (x === ax && z === az) ? SLACK * 0.7 : 0, u === bx && v === bz ? SLACK * 0.7 : 0);
      },
    };
  }

  find(ax: number, az: number, bx: number, bz: number, c: Clearance, limit = 1000): number[] | null {
    const d = Math.hypot(bx - ax, bz - az);
    if (d > 60) return null;
    const cell = d < 16 ? 0.4 : d < 30 ? 0.6 : 0.9, margin = Math.min(10, 4 + d * 0.35);
    for (const r of [0.32, 0.24]) {
      const pts = search(this.field(ax, az, bx, bz, r, c, cell), ax, az, bx, bz, { cell, margin, limit: r > 0.3 ? limit * 0.7 : limit * 0.5, weight: 1.4 });
      if (pts) return pts.length >= 4 ? pts.slice(2) : [bx, bz];
      if (d > 24 || limit < 1000) break;
    }
    return null;
  }

  seek<T>(x: number, z: number, c: Clearance, hit: (x: number, z: number) => { v: T; x: number; z: number } | null) {
    const f = finish(flood<T>(this.field(x, z, 1e7, 1e7, 0.4, c, 0.8), x, z, (u, v) => { const h = hit(u, v); return h && { ...h, extra: 0 }; }, { cell: 0.8, reach: 40, limit: 1000 }));
    return f.pts ? { pts: f.pts.length > 4 ? f.pts.slice(2) : [], v: f.v, x: f.pts[f.pts.length - 2], z: f.pts[f.pts.length - 1] } : null;
  }
}

export function lengthOf(x: number, z: number, pts: readonly number[]) {
  let l = 0;
  for (let i = 0; i < pts.length; i += 2) { l += Math.hypot(pts[i] - x, pts[i + 1] - z); x = pts[i]; z = pts[i + 1]; }
  return l;
}
