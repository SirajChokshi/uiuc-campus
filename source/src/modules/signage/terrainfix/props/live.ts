import { insetsOf } from '../../../../core/insets.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { PlantSpot } from '../../../nature/api.ts';
import { liveRadius } from '../../build.ts';
import type { Frontage } from '../../layout.ts';
import type { Obstacle } from '../../trucks.ts';
import { Verges, type Verge } from './verge.ts';

const known = new WeakMap<Frontage, () => Verge | null | undefined>();

export const vergeOf = (f: Frontage) => known.get(f)?.();

export function keepOffLots(ctx: Ctx, fronts: readonly Frontage[], ground: (x: number, z: number) => number) {
  const W = ctx.services.world;
  if (!W?.surfaceAt) return;
  const y = (x: number, z: number) => ctx.geo.height(x, z) + 0.3, insets = insetsOf(ctx);
  const V = new Verges({
    geo: ctx.geo, areas: ctx.data.areas ?? [], props: ctx.data.props ?? [], ground,
    surface: (x, z) => W.surfaceAt(x, z, y(x, z)),
    roadway: (x, z) => !!W.concreteRoadAt?.(x, z, y(x, z)),
    entrances: (b) => ctx.services.buildings?.entrances?.(b) ?? b.entrances ?? [],
    barred: (x, z, ux, uz, hu, hv) => !!W.walkways?.blocks(x, z, ux, uz, hu, hv) || !!W.cuts?.clears(x, z, hu) || W.railClearance?.clear(x, z, hu, 3) === false || insets.cuts(x, y(x, z), z, hu),
    obstacles(x, z, r) {
      const S = ctx.services, out: Obstacle[] = [];
      const trees = S.nature?.treeCount ? S.nature.treesNear(x, z, r) : [];
      for (const t of trees) out.push({ x: t.x, z: t.z, r: t.evergreen || t.height < 7 ? Math.max(1, t.radius * 0.8) : (t.trunk || 0.25) + 1.2 });
      for (const p of W.propsNear?.(x, z, r + 15) ?? []) {
        if (/manhole|tree|marking|decal/.test(p.kind)) continue;
        out.push({ x: p.x, z: p.z, r: liveRadius(p.kind, p.radius) + (/hydrant/.test(p.kind) ? 1.5 : 0.3) });
      }
      for (const p of W.polesNear?.(x, z, r) ?? []) out.push({ x: p.x, z: p.z, r: 1 });
      for (const s of S.transit?.stops?.() ?? []) if (Math.abs(s.at[0] - x) < r && Math.abs(s.at[1] - z) < r) out.push({ x: s.at[0], z: s.at[1], r: s.shelter ? 4 : 2 });
      for (const c of S.dressing?.covers?.(x, z, r) ?? []) out.push({ x: c.x, z: c.z, r: Math.hypot(c.sx, c.sz) / 2 });
      return out;
    },
  }, fronts);
  const beds: PlantSpot[] = [];
  const near = (x: number, z: number, r: number) => beds.filter((q) => Math.abs(q.x - x) < r + 3 && Math.abs(q.z - z) < r + 3);
  for (const f of fronts) if (f.post) known.set(f, () => {
    const v = V.of(f);
    known.set(f, () => v);
    if (v) {
      beds.push({ x: v.x, z: v.z, yaw: v.yaw, sx: v.hu * 2, sy: 0, sz: v.hv * 2 });
      ctx.services.nature?.keepLawnOff?.(near, 'sign-beds');
    }
    return v;
  });
}
