import type { Floors } from '../floors.ts';

interface V { x: number; y: number; z: number }
interface Q extends V { w: number }

export class Slabs {
  private laid = new Set<string>();

  lay(floors: Floors, kind: string | undefined, t: V, e: V, q: Q, ground: (x: number, z: number) => number, shut: (x: number, z: number) => boolean) {
    if (kind !== 'home' || Math.min(e.x, e.z) < 0.5 || Math.abs(q.x) + Math.abs(q.z) > 0.02) return;
    const key = `${t.x},${t.y},${t.z}`;
    if (this.laid.has(key)) return;
    this.laid.add(key);
    const top = t.y + e.y, g = ground(t.x, t.z);
    if (top - g >= 0.4 || top - g < -0.3 || t.y - e.y > g) return;
    const ux = 1 - 2 * q.y * q.y, uz = -2 * q.y * q.w, r = Math.hypot(e.x, e.z);
    for (let i = Math.floor((t.x - r) * 2); i * 0.5 < t.x + r; i++) for (let j = Math.floor((t.z - r) * 2); j * 0.5 < t.z + r; j++) {
      const x = i * 0.5 + 0.25, z = j * 0.5 + 0.25, ox = x - t.x, oz = z - t.z;
      if (Math.abs(ox * ux + oz * uz) > e.x || Math.abs(oz * ux - ox * uz) > e.z) continue;
      const rise = top - ground(x, z);
      if (rise > 0.05 && rise < 0.6 && !(floors.at(x, z) >= top) && !shut(x, z)) floors.set(x, z, top);
    }
  }

  ramp(floors: Floors, v: ArrayLike<number>, idx: ArrayLike<number>, t: V, ground: (x: number, z: number) => number, shut: (x: number, z: number) => boolean) {
    if (idx.length < 3 || idx.length > 600 || v.length < 9) return;
    const key = `m${t.x + v[0]},${t.y + v[1]},${t.z + v[2]},${idx.length}`;
    if (this.laid.has(key)) return;
    this.laid.add(key);
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i + 2 < v.length; i += 3) {
      x0 = Math.min(x0, v[i] + t.x); x1 = Math.max(x1, v[i] + t.x); z0 = Math.min(z0, v[i + 2] + t.z); z1 = Math.max(z1, v[i + 2] + t.z); y1 = Math.max(y1, v[i + 1] + t.y);
    }
    if (Math.min(x1 - x0, z1 - z0) < 1 || Math.max(x1 - x0, z1 - z0) > 40 || y1 - ground((x0 + x1) / 2, (z0 + z1) / 2) > 0.8) return;
    for (let k = 0; k + 2 < idx.length; k += 3) {
      const a = idx[k] * 3, b = idx[k + 1] * 3, c = idx[k + 2] * 3;
      const ax = v[a] + t.x, ay = v[a + 1] + t.y, az = v[a + 2] + t.z;
      const ux = v[b] - v[a], uy = v[b + 1] - v[a + 1], uz = v[b + 2] - v[a + 2], wx = v[c] - v[a], wy = v[c + 1] - v[a + 1], wz = v[c + 2] - v[a + 2];
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx;
      if (Math.abs(ny) < 0.02 || ny * ny < 0.8 * (nx * nx + ny * ny + nz * nz)) continue;
      const inv = 1 / (ux * wz - uz * wx);
      for (let i = Math.floor((ax + Math.min(0, ux, wx)) * 2); i * 0.5 < ax + Math.max(0, ux, wx); i++) for (let j = Math.floor((az + Math.min(0, uz, wz)) * 2); j * 0.5 < az + Math.max(0, uz, wz); j++) {
        const x = i * 0.5 + 0.25, z = j * 0.5 + 0.25, px = x - ax, pz = z - az, s = (px * wz - pz * wx) * inv, r = (ux * pz - uz * px) * inv;
        if (s < -1e-6 || r < -1e-6 || s + r > 1 + 1e-6) continue;
        const y = ay + uy * s + wy * r, rise = y - ground(x, z);
        if (rise > 0.05 && rise < 0.6 && !(floors.at(x, z) >= y) && !shut(x, z)) floors.set(x, z, y);
      }
    }
  }
}
