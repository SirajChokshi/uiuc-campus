import type { XZ } from '../../../../core/data.ts';
import { bbox } from '../../util.ts';
import type { SiteBuilding } from '../types.ts';
import type { Layout } from './layout.ts';

export function roundOf(r: XZ[]) {
  if (r.length < 8) return null;
  const b = bbox(r), x = (b.minX + b.maxX) / 2, z = (b.minZ + b.maxZ) / 2, ds = r.map((q) => Math.hypot(q[0] - x, q[1] - z)), R = ds.reduce((s, d) => s + d, 0) / ds.length;
  return ds.every((d) => Math.abs(d - R) < R * 0.1) ? { x, z, r: Math.max(...ds) } : null;
}

export function cowls(L: Layout, b: SiteBuilding) {
  const out: { x: number; z: number; r: number }[] = [];
  for (const q of b.parts ?? []) {
    if (!q.minHeight || q.height - q.minHeight > 5 || q.roof?.shape !== 'flat') continue;
    const c = roundOf(q.polygon[0]);
    if (!c || c.r < 1.2 || c.r > 7) continue;
    out.push(c);
    L.plumes.push({ x: c.x, y: b.baseY + q.height, z: c.z, r: c.r * 0.8 });
  }
  return out;
}

