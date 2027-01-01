import type { XZ } from '../../../core/data.ts';

export function within(a: XZ, b: XZ, r: number) {
  const dx = a[0] - b[0], dz = a[1] - b[1], lim = r + 1e-9 * (r + 1);
  if (dx > lim || dx < -lim || dz > lim || dz < -lim) return false;
  return Math.hypot(dx, dz) < r;
}

export function skirts(p: XZ, a: XZ, b: XZ, r: number) {
  const m = r + 1e-6, x = p[0], z = p[1];
  return !((x < a[0] - m && x < b[0] - m) || (x > a[0] + m && x > b[0] + m) || (z < a[1] - m && z < b[1] - m) || (z > a[1] + m && z > b[1] + m));
}

export function along(who: XZ[], way: XZ[], r: number) {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [x, z] of way) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  const a: XZ = [x0, z0], b: XZ = [x1, z1];
  return who.filter((p) => skirts(p, a, b, r));
}
