import type { Polygon } from '../../../core/data.ts';
import type { InteriorFloor, InteriorLayout } from '../api.ts';
import { edgeDist, inPoly, inRect, overlaps, polyArea, rArea, rd, rectOf, rw, type Rect } from '../geom.ts';
import type { HeroSpec } from '../hero-spec.ts';
import { normKind } from '../kinds.ts';
import { floorOf } from '../sc-fill/spec.ts';
import { coreDoor, coresOf, shutDoor } from './staircore-spec.ts';

const LEFT = 20;
const off = (p: Polygon, x: number, z: number) => (inPoly(p, x, z) ? 0 : edgeDist(p, x, z));

export function authoredAll(f: InteriorFloor, held: readonly Polygon[], twins: ReadonlySet<string>) {
  const boxes: Rect[] = held.map((p) => rectOf(p[0]));
  let left = 0;
  for (const r of f.rooms) {
    if (r?.kind === 'void' || !r?.polygon?.[0]?.length) continue;
    const q = rectOf(r.polygon[0]), a = polyArea(r.polygon);
    if (twins.has(r.id) && normKind(r.kind, '') !== 'corridor') continue;
    const near = held.filter((_, i) => overlaps(boxes[i], q));
    if (!near.length) { left += a; if (left > LEFT) return false; continue; }
    const n = Math.max(2, Math.min(12, Math.ceil(Math.sqrt(rArea(q)) / 1.5)));
    let seen = 0, out = 0;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const x = q.x0 + ((i + 0.5) / n) * rw(q), z = q.z0 + ((j + 0.5) / n) * rd(q);
      if (!inPoly(r.polygon, x, z)) continue;
      seen++;
      if (!held.some((p, k) => inRect(boxes[k], x, z, 0.6) && off(p, x, z) < 0.6)) out++;
    }
    if (seen) left += (a * out) / seen;
    if (left > LEFT) return false;
  }
  return true;
}

export const authoredFloors = (L: InteriorLayout, specs: readonly HeroSpec[], of: (n: number) => number = (n) => n) => L.floors.filter((f) => {
  const rooms = specs.flatMap((s) => s.levels.filter((l) => of(l.level) === f.level).flatMap((l) => l.rooms));
  return rooms.length > 0 && authoredAll(f, [...rooms.map((r) => r.room.polygon), ...specs.flatMap((s) => coresOf(s).filter((c) => c.levels.some((n) => of(n) === f.level)).map((c) => c.outline))], new Set(rooms.map((r) => r.source).filter(Boolean)));
});

export function closeAuthored(spec: HeroSpec, L: InteriorLayout) {
  if (!spec.partial || !coresOf(spec).length || !L.floors?.length) return;
  const gone = authoredFloors(L, [spec], (n) => floorOf(spec, n));
  if (!gone.length) return;
  for (const k of spec.hops) if (k.leave && (gone.some((f) => f.level === k.to.level) || (coreDoor(k) && !L.floors.some((f) => f.level === k.to.level)))) shutDoor(k);
  if (gone.length === L.floors.length) { spec.partial = false; for (const k of spec.hops) if (k.leave) shutDoor(k); }
}
