import type { Surround } from './doll.ts';

export function awayFrom(S: Surround, x: number, y: number, z: number, out: Float64Array) {
  let nx = 0, nz = 0;
  for (const W of S.walls) {
    if (Math.abs(W.ny) > 0.7 || y > W.top + 0.3) continue;
    const px = x - W.x, pz = z - W.z, d = px * W.nx + pz * W.nz;
    if (d < 0.9 && d > -0.2 && Math.abs(-px * W.nz + pz * W.nx) < W.wide + 0.3) { nx += W.nx; nz += W.nz; }
  }
  for (const B of S.hulls) {
    if (y > B.y + B.y1 + 0.3) continue;
    const px = x - B.x, pz = z - B.z, f = px * B.fx + pz * B.fz - (B.ahead - B.behind) / 2, s = -px * B.fz + pz * B.fx;
    const ef = Math.abs(f) - (B.ahead + B.behind) / 2, es = Math.abs(s) - B.hw;
    if (Math.max(ef, es) > 0.9 || Math.max(ef, es) < -0.2) continue;
    if (es > ef) { const k = s >= 0 ? 1 : -1; nx -= B.fz * k; nz += B.fx * k; } else { const k = f >= 0 ? 1 : -1; nx += B.fx * k; nz += B.fz * k; }
  }
  const l = Math.hypot(nx, nz);
  if (l < 0.1) return false;
  nx /= l; nz /= l;
  const m = Math.hypot(out[0], out[1]) || 1, along = (-out[0] * nz + out[1] * nx) / m, k = along >= 0 ? 0.6 : -0.6;
  out[0] = nx - nz * k; out[1] = nz + nx * k;
  return true;
}
