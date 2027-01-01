import type { Ctx } from '../../core/types.ts';
import { cover, flat, type Standing } from './standing.ts';
import '../nature/api.ts';
import '../world/api.ts';

export function standingAround(ctx: Ctx, x: number, z: number, r: number): Standing[] | undefined {
  const { world, nature } = ctx.services;
  const trees = nature?.treeCount ? nature.treesNear?.(x, z, r) : undefined;
  if (!world?.propsNear) return undefined;
  const out: Standing[] = [];
  for (const t of trees ?? []) {
    const low = t.evergreen || t.height < 5;
    out.push({ x: t.x, z: t.z, r: Math.max(t.trunk || 0.25, low ? Math.min(1.5, (t.radius || 0) * 0.5) : 0), tall: true, tree: true });
  }
  for (const p of nature?.shrubsNear?.(x, z, r) ?? []) out.push(...cover(p.x, p.z, p.yaw, p.sx * 0.85, p.sz * 0.85, p.sy > 1));
  if (world?.footprintsNear) {
    const feet = world.footprintsNear(x, z, r), known = new Set(feet.map((q) => q.id));
    for (const q of feet) out.push(...cover(q.x, q.z, q.yaw, q.w, q.d, /lamp|pole|sign/.test(q.kind)));
    for (const p of world.propsNear(x, z, r)) if (!known.has(p.id) && !flat(p.kind)) out.push({ x: p.x, z: p.z, r: Math.min(p.radius ?? (/rack/.test(p.kind) ? 1.5 : 0.4), 15) });
  } else for (const p of world.propsNear(x, z, r)) if (!flat(p.kind)) out.push({ x: p.x, z: p.z, r: Math.min(p.radius ?? (/rack|bench/.test(p.kind) ? 1.2 : 0.4), 15) });
  for (const p of world.polesNear?.(x, z, r) ?? []) out.push({ x: p.x, z: p.z, r: 0.25, tall: true });
  for (const s of world.parkingStalls?.(x, z, r) ?? []) out.push(...cover(s.x, s.z, s.yaw, s.width, s.length));
  return out;
}
