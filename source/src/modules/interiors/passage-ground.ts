import type { Building, Polygon, XZ } from '../../core/data.ts';
import { area, edgeDist, inPoly, rectOf } from './geom.ts';

const HEADROOM = 1.2;
const ROOM = 0.3;

const known = new WeakMap<Building, Polygon[] | null>();

function footings(b: Building): Polygon[] | null {
  const had = known.get(b);
  if (had !== undefined) return had;
  const parts = (b.parts ?? []).filter((p) => (p.polygon?.[0]?.length ?? 0) >= 3 && Math.abs(area(p.polygon[0])) >= 0.5 && p.height > Math.max(0, p.minHeight || 0) + 0.3)
    .map((p) => ({ poly: p.polygon, low: (p.minHeight || 0) <= HEADROOM, porch: typeof p.kind === 'string' && p.kind.toLowerCase() === 'porch' }));
  let out: Polygon[] | null = null;
  if (parts.some((p) => !p.porch)) {
    const r = rectOf(b.polygon[0]), n = 14;
    let all = 0, cov = 0;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const x = r.x0 + ((i + 0.5) / n) * (r.x1 - r.x0), z = r.z0 + ((j + 0.5) / n) * (r.z1 - r.z0);
      if (!inPoly(b.polygon, x, z)) continue;
      all++;
      if (parts.some((p) => inPoly(p.poly, x, z))) cov++;
    }
    if (cov / (all || 1) >= 0.5) out = parts.filter((p) => p.low && !p.porch).map((p) => p.poly);
  }
  known.set(b, out);
  return out;
}

export function inPassage(b: Building, [x, z]: XZ) {
  const solid = footings(b);
  return !!solid && !solid.some((p) => inPoly(p, x, z) || edgeDist(p, x, z) < ROOM);
}
