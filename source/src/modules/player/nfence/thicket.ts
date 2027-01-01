import type { V3 } from '../../../core/physics.ts';
import type { Shrub } from '../../nature/api.ts';

const BODY = 0.2;
const DRAG = 0.6;
const TURN = 0.75;

export class Thicket {
  dx = 0;
  dz = 0;
  depth = 0;
  private source: (x: number, z: number) => readonly Shrub[];
  private armed = false;

  constructor(source: (x: number, z: number) => readonly Shrub[]) { this.source = source; }

  arm() { this.armed = true; }

  hold(f: V3, dx: number, dz: number) {
    this.depth = 0;
    if (!this.armed) return false;
    this.armed = false;
    const len = Math.hypot(dx, dz);
    if (len < 1e-5) return false;
    const ux = dx / len, uz = dz / len;
    let deep = 0, side = 0;
    for (const s of this.source(f.x, f.z)) {
      const ox = s.x - f.x, oz = s.z - f.z, R = s.r + BODY;
      if (Math.abs(ox) > R || Math.abs(oz) > R || f.y > s.y + s.h * 0.8 || f.y < s.y - 1) continue;
      const d = Math.hypot(ox, oz);
      if (d >= R) continue;
      const tall = Math.min(1, Math.max(0.35, (s.h - 0.5) / 0.8)), into = Math.min(1, (1 - d / R) * 1.8) * tall;
      deep = Math.max(deep, into);
      const along = (ox * ux + oz * uz) / Math.max(d, 1e-3), across = (oz * ux - ox * uz) / R;
      if (along > -0.2) side -= Math.sign(across) * Math.min(1, Math.abs(across) * 4) * into * Math.min(1, along + 0.2);
    }
    if (deep <= 0) return false;
    this.depth = deep;
    const bend = Math.max(-1, Math.min(1, side)) * TURN, k = (1 - DRAG * deep) / Math.sqrt(1 + bend * bend);
    this.dx = (dx - dz * bend) * k;
    this.dz = (dz + dx * bend) * k;
    return true;
  }
}
