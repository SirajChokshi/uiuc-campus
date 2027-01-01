import type { V3 } from '../../../core/physics.ts';
import type { Ground } from '../melee/footing.ts';

const SOLID = 2 | 32, CARS = 8, FLOORS = 1 | 2 | 32;
const UP = 0.5, DOWN = 0.8, GIRTH = 0.28;
const TURNS = [0.6, -0.6, 1.15, -1.15];

export class Stride {
  private G: Ground;
  private p: V3;
  private floor: number;
  private sure: boolean;
  private guess?: (x: number, z: number, y: number) => number | undefined;
  private bars?: (x: number, z: number) => boolean;
  private loose: boolean;
  private a = { x: 0, y: 0, z: 0 }; private c = { x: 0, y: 0, z: 0 };
  by: { position: V3; size?: V3 } | null = null;
  private last = { x: 0, z: 0, dx: 0, dz: 0, ok: false };

  constructor(G: Ground, p: V3, bars?: (x: number, z: number) => boolean, guess?: (x: number, z: number, y: number) => number | undefined) {
    this.G = G; this.p = p; this.bars = bars; this.guess = guess; this.floor = p.y;
    const f = this.under(p.x, p.y, p.z);
    this.sure = f !== undefined && Math.abs(f - p.y) < 0.6;
    if (this.sure) this.floor = f!;
    else if (guess) { const g = guess(p.x, p.z, p.y); if (g === undefined || !(Math.abs(g - p.y) < 0.6)) this.guess = undefined; }
    this.loose = !!bars?.(p.x, p.z);
  }

  private under(x: number, y: number, z: number) { return this.G.floorAt?.(x, y + UP, z, UP + DOWN + 0.1, FLOORS)?.y; }
  private clear(ax: number, az: number, bx: number, bz: number, h: number, mask: number) {
    const a = this.a, c = this.c;
    a.x = ax; a.z = az; c.x = bx; c.z = bz; a.y = c.y = this.floor + h;
    return this.G.clearLine(a, c, mask);
  }

  private try(dx: number, dz: number, len: number) {
    const p = this.p, x = p.x + dx * len, z = p.z + dz * len, reach = len + GIRTH, by = this.by, mask = by && Math.hypot(by.position.x - p.x, by.position.z - p.z) < (by.size?.z || 4.5) / 2 + 1.2 ? SOLID : SOLID | CARS;
    const ex = p.x + dx * reach, ez = p.z + dz * reach;
    if (!this.clear(p.x, p.z, ex, ez, 1.0, mask) || !this.clear(p.x, p.z, ex, ez, 0.6, mask)) return undefined;
    const sx = -dz * 0.2, sz = dx * 0.2, k = len + 0.18;
    if (!this.clear(p.x + sx, p.z + sz, p.x + sx + dx * k, p.z + sz + dz * k, 1.0, mask) && this.clear(p.x, p.z, p.x + sx, p.z + sz, 1.0, mask)) return undefined;
    if (!this.clear(p.x - sx, p.z - sz, p.x - sx + dx * k, p.z - sz + dz * k, 1.0, mask) && this.clear(p.x, p.z, p.x - sx, p.z - sz, 1.0, mask)) return undefined;
    if (this.bars && !this.loose && this.bars(x, z)) return undefined;
    if (this.sure) {
      const f = this.under(x, this.floor, z);
      return f === undefined || f < this.floor - DOWN ? undefined : f;
    }
    const g = this.guess?.(x, z, this.floor);
    if (g === undefined || !Number.isFinite(g)) return this.floor;
    return Math.abs(g - this.floor) > DOWN ? undefined : g;
  }

  barred(x: number, z: number) { return !!this.bars && !this.loose && this.bars(x, z); }

  move(vx: number, vz: number, dt: number) {
    if (!(dt > 0)) return;
    const p = this.p, sp = Math.hypot(vx, vz);
    if (sp > 1e-3 && Number.isFinite(sp)) {
      const n = Math.min(8, Math.ceil((sp * dt) / 0.25)), len = (sp * dt) / n;
      for (let i = 0; i < n; i++) this.step(vx / sp, vz / sp, len);
    }
    p.y += (this.floor - p.y) * Math.min(1, dt * 16);
    if (Math.abs(this.floor - p.y) < 0.002) p.y = this.floor;
  }

  private step(dx: number, dz: number, len: number) {
    const p = this.p, L = this.last;
    let f: number | undefined;
    if (L.ok && dx * L.dx + dz * L.dz > 0.98 && Math.hypot(p.x - L.x, p.z - L.z) + len < 0.08) f = this.floor;
    else {
      f = this.try(dx, dz, len);
      L.ok = f !== undefined; L.x = p.x; L.z = p.z; L.dx = dx; L.dz = dz;
    }
    if (f === undefined) for (const t of TURNS) {
      const c = Math.cos(t), s = Math.sin(t), ox = dx * c - dz * s, oz = dx * s + dz * c;
      f = this.try(ox, oz, len * c);
      if (f !== undefined) { dx = ox; dz = oz; len *= c; break; }
    }
    if (f === undefined) return;
    p.x += dx * len; p.z += dz * len; this.floor = f;
    if (this.loose && !this.bars!(p.x, p.z)) this.loose = false;
  }

  land() { this.p.y = this.floor; }
}
