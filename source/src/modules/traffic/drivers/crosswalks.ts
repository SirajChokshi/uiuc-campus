import type { Prop, Road } from '../../../core/data.ts';
import { isDrivable, SpatialHash } from '../../../core/geo.ts';
import { Regions } from './cells.ts';

export interface Stretch { ax: number; az: number; ex: number; ez: number }

const CELL = 8;
export const DEPTH = 1.5;

function walking(r: Road) {
  const t = r.tags;
  if (!t || isDrivable(r) || r.bridge || r.tunnel || r.kind === 'rail') return false;
  return t.footway === 'crossing' || t.path === 'crossing' || (!!t.crossing && t.crossing !== 'no' && r.kind === 'footway');
}

export class Crosswalks {
  private roads: readonly Road[];
  private props: readonly Prop[];
  private grid = new SpatialHash<Stretch>(CELL);
  private ways = new SpatialHash<Stretch>(16);
  private regions: Regions<Road> | null = null;
  private lones: Regions<Prop> | null = null;

  constructor(roads: readonly Road[], props: readonly Prop[] = []) { this.roads = roads; this.props = props; }

  private add(ax: number, az: number, bx: number, bz: number) {
    const s = { ax, az, ex: bx - ax, ez: bz - az }, p = s.ex || s.ez ? DEPTH + 1.5 : 9.5;
    this.grid.insert(s, { minX: Math.min(ax, bx) - p, maxX: Math.max(ax, bx) + p, minZ: Math.min(az, bz) - p, maxZ: Math.max(az, bz) + p });
  }

  private build() {
    const R = (this.regions = new Regions<Road>((r) => {
      const P = r.points;
      for (let i = 1; i < P.length; i++) {
        const [ax, az] = P[i - 1], [bx, bz] = P[i];
        if (Math.hypot(bx - ax, bz - az) < 0.05) continue;
        this.add(ax, az, bx, bz);
        this.ways.insert({ ax, az, ex: 0, ez: 0 }, { minX: Math.min(ax, bx), maxX: Math.max(ax, bx), minZ: Math.min(az, bz), maxZ: Math.max(az, bz) });
      }
    }));
    for (const r of this.roads) {
      if (!walking(r) || !r.points?.length) continue;
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
      for (const p of r.points) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
      R.add(r, x0 - 4, z0 - 4, x1 + 4, z1 + 4);
    }
    this.lones = new Regions<Prop>((p) => {
      const [x, z] = p.at;
      for (const [u, w] of [[-32, -32], [32, -32], [-32, 32], [32, 32]]) R.need(x + u, z + w);
      if (!this.ways.query(x, z, 8).length) this.add(x, z, x, z);
    });
    for (const p of this.props) if (p.at && /cross(ing|walk)/.test(p.kind) && !/rail/.test(p.kind)) this.lones.add(p, p.at[0] - 10, p.at[1] - 10, p.at[0] + 10, p.at[1] + 10);
    return R;
  }

  on(x: number, z: number, dx: number, dz: number, pad = 0): boolean {
    (this.regions ?? this.build()).need(x, z); this.lones!.need(x, z);
    const c = this.grid.at(x, z);
    if (!c) return false;
    for (const s of c) {
      const l2 = s.ex * s.ex + s.ez * s.ez, rx = x - s.ax, rz = z - s.az;
      if (l2 === 0) {
        if (Math.abs(rx * dx + rz * dz) < DEPTH + pad && Math.abs(rz * dx - rx * dz) < 8) return true;
        continue;
      }
      if (Math.abs(s.ex * dx + s.ez * dz) > 0.94 * Math.sqrt(l2)) continue;
      const t = Math.max(0, Math.min(1, (rx * s.ex + rz * s.ez) / l2)), qx = s.ex * t - rx, qz = s.ez * t - rz, r = DEPTH + pad;
      if (qx * qx + qz * qz < r * r) return true;
    }
    return false;
  }
}
