import type { Frame } from '../mesh.ts';
import type { Frontage } from '../layout.ts';

export function carriedDepth(f: Frontage, at: Frame, u: number, v: number, w: number, top: number, face: number) {
  const dx = at.x(u, 0) - f.ox, dz = at.z(u, 0) - f.oz, along = dx * f.tx + dz * f.tz, off = dx * f.nx + dz * f.nz;
  const on = (f.mode === 'full' || f.mode === 'office') && at.nx * f.nx + at.nz * f.nz > 0.95 && Math.abs(off) < 0.6
    && along + w / 2 > 0.1 && along - w / 2 < f.width - 0.1 && at.oy + v - f.y < top - 0.1;
  return on ? face - off : 0.02;
}
