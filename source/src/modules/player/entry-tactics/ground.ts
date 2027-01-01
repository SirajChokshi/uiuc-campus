import type { Road } from '../../../core/data.ts';
import type { RoadHit } from '../../../core/geo.ts';
import type { V3 } from '../../../core/physics.ts';
import type { Puppet } from '../brawl/api.ts';

const street = (r: Road) => !r.tunnel && !r.bridge && (r.kind === 'primary' || r.kind === 'secondary' || r.kind === 'tertiary' || r.kind === 'residential' || r.kind === 'busway');
const half = (r: Road) => Math.min(20, Math.max(1.25, (r.width || 8) / 2));
const CLIMB = 0.75;

interface Bump { x: number; z: number; dx: number; dz: number; until: number }

export class Turf {
  private roads: RoadHit[] = [];
  private rx = 1e9; private rz = 0;
  private bumps: Bump[] = [];
  private at = { x: 0, y: 0, z: 0 };
  private clock = 0;
  kerbed = false;
  astray = false;

  tick(dt: number) {
    this.clock += dt;
    if (this.bumps.length && this.bumps[0].until < this.clock) this.bumps.shift();
  }

  survey(f: Puppet, me: V3) {
    const ctx = f.arena?.world, geo = ctx?.geo, S = ctx?.services, p = f.body.position;
    this.kerbed = this.astray = false;
    if (!geo?.roadsNear || S?.interiors?.inside || S?.homes?.current) { this.roads.length = 0; return; }
    if (Math.hypot(me.x - this.rx, me.z - this.rz) > 3) { this.rx = me.x; this.rz = me.z; this.roads = geo.roadsNear(me.x, me.z, 30, street); }
    if (!this.roads.length || this.road(me.x, me.z, -0.6)) return;
    const g = S?.world?.groundY?.(me.x, me.z);
    if (g !== undefined && Math.abs(g - me.y) > 1.5) return;
    this.kerbed = true;
    this.astray = this.road(p.x, p.z, 0);
  }

  private verge(x: number, z: number) {
    let best = 99;
    for (const h of this.roads) {
      const pts = h.road.points, r = half(h.road);
      for (let i = Math.max(1, h.seg - 1); i < Math.min(pts.length, h.seg + 4); i++) {
        const [ax, az] = pts[i - 1], [bx, bz] = pts[i], ex = bx - ax, ez = bz - az;
        const t = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez || 1)));
        best = Math.min(best, Math.hypot(ax + ex * t - x, az + ez * t - z) - r);
      }
    }
    return best;
  }
  road(x: number, z: number, margin = 0.2) { return this.roads.length > 0 && this.verge(x, z) < margin; }

  bump(p: V3, dx: number, dz: number) {
    if (this.bumps.length > 5) this.bumps.shift();
    this.bumps.push({ x: p.x, z: p.z, dx, dz, until: this.clock + 3 });
  }

  room(f: Puppet, me: V3, dx: number, dz: number, len: number, wide = false) {
    const p = f.body.position;
    let free = f.room ? f.room(p, dx, dz, len) : len;
    for (const b of this.bumps) if (b.dx * dx + b.dz * dz > 0.6 && Math.hypot(b.x - p.x, b.z - p.z) < 0.8) return 0;
    if (wide && f.room && free > 0) {
      for (const s of [-0.28, 0.28]) {
        this.at.x = p.x - dz * s; this.at.y = p.y; this.at.z = p.z + dx * s;
        free = Math.min(free, f.room(this.at, dx, dz, len));
      }
    }
    const G = f.arena?.ground, climb = G?.floorAt && Math.abs(p.y - me.y) > 0.12;
    if (!this.kerbed && !climb) return free;
    const v0 = this.kerbed ? this.verge(p.x, p.z) : 99, h0 = Math.abs(p.y - me.y);
    for (let s = 0.4; s <= free + 0.01; s += 0.4) {
      const x = p.x + dx * s, z = p.z + dz * s;
      if (this.kerbed) { const v = this.verge(x, z); if (v < 0.25 && v < v0 - 0.05) return s - 0.4; }
      if (climb) {
        const y = G!.floorAt!(x, p.y + 0.8, z, 2.4)?.y;
        if (y !== undefined && Math.abs(y - me.y) > Math.max(CLIMB, h0 + 0.05)) return s - 0.4;
      }
    }
    return free;
  }
}
