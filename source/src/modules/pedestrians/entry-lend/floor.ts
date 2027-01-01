import type { XZ } from '../../../core/data.ts';
import type { V3 } from '../../../core/physics.ts';
import { seek } from '../../player/melee/footing.ts';
import type { Lodging } from './api.ts';

const WALLS = 2 | 32, GROUND = 1, BUILT = 2, DOWN = { x: 0, y: -1, z: 0 };
type Cast = (o: V3, d: V3, max: number, mask: number) => { dist: number; point: V3 } | null;

export class Floor {
  private ray: Cast;
  constructor(ray: Cast) { this.ray = ray; }

  free(x: number, y: number, z: number, dx: number, dz: number, len: number, h = 0.55) {
    return this.ray({ x, y: y + h, z }, { x: dx, y: 0, z: dz }, len, WALLS)?.dist ?? len;
  }
  under(x: number, y: number, z: number) {
    const o = { x, y: y + 0.4, z }, hit = this.ray(o, DOWN, 0.9, BUILT) ?? this.ray(o, DOWN, 0.9, GROUND);
    return hit ? hit.point.y : NaN;
  }
  clear(ax: number, az: number, bx: number, bz: number, y: number, h = 0.55) {
    const d = Math.hypot(bx - ax, bz - az);
    return d < 1e-3 || this.free(ax, y, az, (bx - ax) / d, (bz - az) / d, d, h) >= d;
  }
  fits(x: number, y: number, z: number, L: Lodging) {
    if (L.open && !L.open(x, z, y)) return false;
    if (!(Math.abs(this.under(x, y, z) - y) < 0.3)) return false;
    if (this.ray({ x, y: y + 1.3, z }, DOWN, 0.9, WALLS)) return false;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (this.free(x, y, z, dx, dz, 0.22) < 0.22) return false;
    return true;
  }

  beside(seat: V3, yaw: number, y: number, me: V3, L: Lodging, crowded: (x: number, z: number) => boolean, afar = false): V3 | null {
    const toward = Math.atan2(me.x - seat.x, me.z - seat.z), front = Math.atan2(-Math.sin(yaw), -Math.cos(yaw));
    let best: V3 | null = null, low = Infinity;
    for (const r of [0.5, 0.7, 0.95, 1.25, 1.6]) {
      for (let i = 0; i < 12; i++) {
        const a = toward + (i * Math.PI) / 6, x = seat.x + Math.sin(a) * r, z = seat.z + Math.cos(a) * r;
        const gap = Math.hypot(x - me.x, z - me.z);
        if (gap < 0.7 || (!afar && gap > 2.6)) continue;
        const cost = r + (afar ? (1 - Math.cos(a - toward)) * 0.4 : Math.abs(gap - 1.1) * 0.8) + (1 - Math.cos(a - front)) * 0.15;
        if (cost >= low || crowded(x, z) || !this.fits(x, y, z, L)) continue;
        const g = this.under(x, y, z);
        if (!this.clear(seat.x, seat.z, x, z, y, 1.25) || (!afar && !this.clear(x, z, me.x, me.z, g, 1.2))) continue;
        best = { x, y: g, z }; low = cost;
      }
      if (best && r > low) break;
    }
    return best;
  }

  away(p: V3, me: V3, L: Lodging, crowded: (x: number, z: number) => boolean, far = 4, wide = false): V3 | null {
    const d0 = Math.hypot(p.x - me.x, p.z - me.z), a0 = Math.atan2(p.z - me.z, p.x - me.x);
    let best: V3 | null = null, most = d0 + (wide ? 0.3 : 0.8);
    for (const t of wide ? [0.22, -0.22, 0.67, -0.67, 1.12, -1.12, 1.57, -1.57, 2.1, -2.1, 0, 0.9, -0.9] : [0, 0.45, -0.45, 0.9, -0.9, 1.35, -1.35, 1.8, -1.8]) {
      const dx = Math.cos(a0 + t), dz = Math.sin(a0 + t);
      let len = Math.min(this.free(p.x, p.y, p.z, dx, dz, far + 0.4), this.free(p.x, p.y, p.z, dx, dz, far + 0.4, 1.3)) - 0.4;
      let y = p.y, gone = 0;
      for (let s = 0.5; s <= len + 1e-3; s += 0.5) {
        const x = p.x + dx * s, z = p.z + dz * s, g = this.under(x, y, z);
        if (!(Math.abs(g - y) < 0.25) || (L.open && !L.open(x, z, y)) || crowded(x, z)) break;
        y = g; gone = s;
      }
      len = gone;
      if (len < 1) continue;
      const x = p.x + dx * len, z = p.z + dz * len, score = Math.hypot(x - me.x, z - me.z) - Math.abs(t) * 0.3;
      if (score > most) { most = score; best = { x, y, z }; }
    }
    return best;
  }

  way(p: V3, to: V3, L: Lodging): XZ[] {
    const end: XZ = [to.x, to.z];
    const clear = (ax: number, az: number, bx: number, bz: number) => this.clear(ax, az, bx, bz, p.y) && this.clear(ax, az, bx, bz, p.y, 1.3);
    if (clear(p.x, p.z, to.x, to.z)) return [end];
    const own = L.way?.([p.x, p.z], end);
    if (own?.length) return [...own.slice(1), end];
    const r = seek(p.x, p.z, to.x, to.z, clear, 300), out: XZ[] = [];
    for (let i = 0; i < r.length; i += 2) out.push([r[i], r[i + 1]]);
    return out;
  }

  reaches(p: V3, to: V3, L: Lodging) {
    const w = this.way(p, to, L);
    if (!w.length) return false;
    let len = 0, x = p.x, z = p.z;
    for (const q of w) { len += Math.hypot(q[0] - x, q[1] - z); [x, z] = q; }
    return len < Math.hypot(to.x - p.x, to.z - p.z) * 1.6 + 3;
  }
}
