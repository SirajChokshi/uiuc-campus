import type { Hull } from './doll.ts';

interface Q { x: number; y: number; z: number; w: number }
interface V { x: number; y: number; z: number }

export const overturned = (q: Q) => 1 - 2 * (q.x * q.x + q.z * q.z) < 0.7;

export function wreckHull(p: V, q: Q, size: V, vx: number, vz: number, out: Hull) {
  const { x, y, z, w } = q;
  const rx = 1 - 2 * (y * y + z * z), ry = 2 * (x * y + w * z), rz = 2 * (x * z - w * y);
  const ux = 2 * (x * y - w * z), uy = 1 - 2 * (x * x + z * z), uz = 2 * (y * z + w * x);
  const bx = 2 * (x * z + w * y), by = 2 * (y * z - w * x), bz = 1 - 2 * (x * x + y * y);
  const H = Math.min(size.y, 4.5), hw = size.x / 2 - 0.08, hh = H / 2 - 0.05, hl = size.z / 2 - 0.05;
  let fx = -bx, fz = -bz, l = Math.hypot(fx, fz);
  if (l < 0.3) { fx = ux; fz = uz; l = Math.hypot(fx, fz) || 1; }
  fx /= l; fz /= l;
  const along = Math.abs(rx * fx + rz * fz) * hw + Math.abs(ux * fx + uz * fz) * hh + Math.abs(bx * fx + bz * fz) * hl;
  const across = Math.abs(rz * fx - rx * fz) * hw + Math.abs(uz * fx - ux * fz) * hh + Math.abs(bz * fx - bx * fz) * hl;
  const tall = Math.abs(ry) * hw + Math.abs(uy) * hh + Math.abs(by) * hl, cy = p.y + uy * H / 2;
  return Object.assign(out, { x: p.x + ux * H / 2, y: cy - tall, z: p.z + uz * H / 2, fx, fz, hw: across, ahead: along, behind: along, y0: -1, y1: tall * 2, vx, vz });
}
