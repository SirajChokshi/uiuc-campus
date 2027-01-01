
import type { Polygon } from '../../../core/data.ts';
import type { InteriorFloor, InteriorRoom } from '../api.ts';
import { inPoly, type Frame2 } from '../geom.ts';

const TALL = /open to\b.*\bbelow|upper volume|^atrium$/i;
const OUTDOOR = /courtyard|open[- ]air|outdoor|patio|terrace|rooftop/i;

export function indoorVoid(r: InteriorRoom) {
  if (r.kind !== 'void' || !r.polygon?.[0]) return false;
  const t = `${r.name ?? ''} ${r.use ?? ''}`.trim();
  return TALL.test(t) && !OUTDOOR.test(t);
}

export function inTallRoom(f: Pick<InteriorFloor, 'rooms'>, frame: Frame2) {
  const voids: Polygon[] = (f.rooms ?? []).filter((r) => r && indoorVoid(r)).map((r) => frame.polyToLocal(r.polygon));
  return (x: number, z: number) => voids.some((p) => inPoly(p, x, z));
}
