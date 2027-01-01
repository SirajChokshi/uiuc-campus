import type { Bounds, XZ } from '../../../../core/data.ts';
import type { Model } from '../../model.ts';
import { bbox, inPoly } from '../../util.ts';

export const PREFIX = 'breezeway:';

export function yieldBreezeways(M: Model) {
  let others: { poly: XZ[][]; b: Bounds }[] | undefined;
  const kept = M.input.areas.filter((a) => {
    if (!a?.id?.startsWith(PREFIX)) return true;
    others ??= [...M.patches.map((p) => p.polygon), ...M.input.areas.filter((o) => o?.tags?.campus_site !== undefined && !o.id?.startsWith(PREFIX) && o.polygon?.[0]?.length >= 3).map((o) => o.polygon)].map((poly) => ({ poly, b: bbox(poly[0]) }));
    const b = bbox(a.polygon[0]), near = others.filter(({ b: q }) => q.minX < b.maxX && q.maxX > b.minX && q.minZ < b.maxZ && q.maxZ > b.minZ);
    if (!near.length) return true;
    let all = 0, hit = 0;
    for (let i = 0; i < 10; i++) for (let j = 0; j < 10; j++) {
      const x = b.minX + ((i + 0.5) / 10) * (b.maxX - b.minX), z = b.minZ + ((j + 0.5) / 10) * (b.maxZ - b.minZ);
      if (!inPoly(a.polygon, x, z)) continue;
      all++;
      if (near.some((p) => inPoly(p.poly, x, z))) hit++;
    }
    return hit <= all * 0.15;
  });
  if (kept.length < M.input.areas.length) M.input.areas = kept;
}
