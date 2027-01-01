import type { LawnMask } from '../../../core/hillclimb/walkin-street.ts';
import { edgeDist, inPoly, inRect } from '../geom.ts';
import type { HeroLevel } from '../hero-spec.ts';

const CELL = 0.5, EDGE = 0.4;
const MOST = 128;
const FEW = 2;

export function lawnClear(mask: LawnMask | undefined, l: HeroLevel): boolean {
  if (!mask) return false;
  const b = l.box, size = Math.max(b.x1 - b.x0, b.z1 - b.z0);
  if (!(size > 0)) return false;
  const n = Math.min(MOST, Math.ceil(size / CELL)), cell = size / n, out = new Uint8Array(n * n);
  mask(b.x0, b.z0, n, cell, out);
  let found = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    if (!out[j * n + i]) continue;
    const x = b.x0 + (i + 0.5) * cell, z = b.z0 + (j + 0.5) * cell;
    for (const r of l.rooms) if (inRect(r.box, x, z) && inPoly(r.room.polygon, x, z)) {
      if (edgeDist(r.room.polygon, x, z) > EDGE && ++found > FEW) return false;
      break;
    }
  }
  return true;
}
