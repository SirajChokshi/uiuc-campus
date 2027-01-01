import type { Vehicle } from '../../vehicles/api.ts';

export function sirenComing(v: Vehicle, x: number, z: number) {
  const sp = Math.abs(v.speed || 0);
  if (sp <= 4) return false;
  const dx = x - v.position.x, dz = z - v.position.z;
  if (dx * dx + dz * dz >= 55 * 55) return false;
  const k = v.speed < 0 ? -1 : 1, fx = -Math.sin(v.yaw) * k, fz = -Math.cos(v.yaw) * k, ahead = dx * fx + dz * fz;
  return ahead > -5 && ahead < Math.max(30, sp * 6) && Math.abs(dz * fx - dx * fz) < 18 + Math.max(0, ahead) * 0.25;
}
