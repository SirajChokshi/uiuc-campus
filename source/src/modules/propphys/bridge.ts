import { RAPIER, type V3 } from '../../core/physics.ts';
import type { Breakable, Breakables } from '../world/api.ts';

export type { Breakable, Breakables };

interface Item { asset?: string; tags?: Record<string, string>; low?: boolean; src?: { kind?: string; tags?: Record<string, string> } }

interface Inner extends Breakable { yaw?: number; owner?: Item; cols?: { c: RAPIER.Collider }[] }
interface InnerSet extends Breakables { stage?: { model?(o: Item): string | undefined } }

export function describe(set: Breakables, b: Breakable) {
  const i = b as Inner, o = i.owner && typeof i.owner === 'object' ? i.owner : undefined;
  let model: string | undefined;
  if (o) try { model = (set as InnerSet).stage?.model?.(o)?.split('#')[0] || o.asset; } catch { model = o.asset; }
  return {
    yaw: i.yaw ?? 0, model: model || undefined, tags: b.panel ? o?.tags : o?.src?.tags, low: o?.low, mapped: o?.src?.kind,
    colliders: Array.isArray(i.cols) ? i.cols.map((c) => c.c).filter((c) => c?.isValid?.()) : [],
  };
}

export function measure(cols: readonly RAPIER.Collider[], x: number, y: number, z: number, yaw: number) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (const col of cols) {
    if (!col.isValid()) continue;
    const type = col.shapeType();
    let e: V3 | null;
    if (type === RAPIER.ShapeType.Cylinder) { const r = col.radius(); e = { x: r, y: col.halfHeight(), z: r }; }
    else if (type === RAPIER.ShapeType.Cuboid) e = col.halfExtents();
    else continue;
    if (!e) continue;
    const t = col.translation(), dx = t.x - x, dz = t.z - z, lx = dx * c - dz * s, lz = dx * s + dz * c;
    x0 = Math.min(x0, lx - e.x); x1 = Math.max(x1, lx + e.x); y1 = Math.max(y1, t.y - y + e.y); z0 = Math.min(z0, lz - e.z); z1 = Math.max(z1, lz + e.z);
  }
  return x0 > x1 ? null : { x: (x0 + x1) / 2, z: (z0 + z1) / 2, w: x1 - x0, h: Math.max(0.2, y1), d: z1 - z0 };
}
