import type { V3 } from '../../../core/physics.ts';
import type { Ground } from '../melee/footing.ts';

const SOLID = 2 | 8 | 32;
const LOW = 0.55, HIGH = 1.25;
const RISE = 0.36;

export class Probe {
  private G: Ground;
  private a = { x: 0, y: 0, z: 0 }; private b = { x: 0, y: 0, z: 0 };
  constructor(G: Ground) { this.G = G; }

  floor(x: number, y: number, z: number, up = RISE, down = RISE) {
    const f = this.G.floorAt?.(x, y + up, z, up + down + 0.02);
    return f && f.y >= y - down ? f.y : undefined;
  }
  ray(ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
    const a = this.a, b = this.b;
    a.x = ax; a.y = ay; a.z = az; b.x = bx; b.y = by; b.z = bz;
    return this.G.clearLine(a, b, SOLID);
  }
  open(ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
    return this.ray(ax, ay + LOW, az, bx, by + LOW, bz) && this.ray(ax, ay + HIGH, az, bx, by + HIGH, bz);
  }
  wide(ax: number, ay: number, az: number, bx: number, by: number, bz: number, half = 0.24) {
    if (!this.open(ax, ay, az, bx, by, bz)) return false;
    const l = Math.hypot(bx - ax, bz - az);
    if (l < 0.05 || half <= 0) return true;
    const ox = (-(bz - az) / l) * half, oz = ((bx - ax) / l) * half;
    return this.ray(ax + ox, ay + LOW, az + oz, bx + ox, by + LOW, bz + oz) && this.ray(ax - ox, ay + LOW, az - oz, bx - ox, by + LOW, bz - oz)
      && this.ray(ax + ox, ay + HIGH, az + oz, bx + ox, by + HIGH, bz + oz) && this.ray(ax - ox, ay + HIGH, az - oz, bx - ox, by + HIGH, bz - oz);
  }
  free(p: V3, dx: number, dz: number, len: number, up = HIGH) {
    const y = p.y + up;
    if (this.ray(p.x, y, p.z, p.x + dx * len, y, p.z + dz * len)) return len;
    let lo = 0, hi = len;
    for (let i = 0; i < 4; i++) {
      const m = (lo + hi) / 2;
      if (this.ray(p.x, y, p.z, p.x + dx * m, y, p.z + dz * m)) lo = m; else hi = m;
    }
    return (lo + hi) / 2;
  }
  walk(p: V3, dx: number, dz: number, len: number, half = 0.22) {
    const n = Math.max(1, Math.ceil(len / 0.3)), ox = -dz * half, oz = dx * half;
    let x = p.x, y = p.y, z = p.z, gone = 0;
    const l = this.ray(x, y + LOW, z, x + ox, y + LOW, z + oz), r = this.ray(x, y + LOW, z, x - ox, y + LOW, z - oz);
    for (let i = 1; i <= n; i++) {
      const s = (len * i) / n, nx = p.x + dx * s, nz = p.z + dz * s, ny = this.floor(nx, y, nz);
      if (ny === undefined || !this.open(x, y, z, nx, ny, nz)) break;
      if ((l && !this.ray(x + ox, y + LOW, z + oz, nx + ox, ny + LOW, nz + oz)) || (r && !this.ray(x - ox, y + LOW, z - oz, nx - ox, ny + LOW, nz - oz))) break;
      x = nx; y = ny; z = nz; gone = s;
    }
    return gone;
  }
}
