import type { XZ } from '../../../core/data.ts';
import type { InteriorFloor } from '../api.ts';
import { edgeDist, inPoly, inRect, overlaps, rectOf, type Rect } from '../geom.ts';

type Links = NonNullable<InteriorFloor['links']>;
type R = { p: InteriorFloor['rooms'][number]['polygon']; b: Rect; g: number };
const off = (q: R, [x, z]: XZ, max: number) => (!inRect(q.b, x, z, max) ? max : inPoly(q.p, x, z) ? 0 : Math.min(max, edgeDist(q.p, x, z)));

export function spareLinks(beyond: InteriorFloor, all: Links, kept: Links): Links {
  const dropped = all.filter((l) => l?.at && !kept.includes(l));
  if (!dropped.length) return kept;
  const rooms: R[] = beyond.rooms.filter((r) => r?.kind !== 'void' && r?.polygon?.[0]?.length > 2).map((r) => ({ p: r.polygon, b: rectOf(r.polygon[0]), g: -1 }));
  const at = (p: XZ) => { let best: R | undefined, bd = 4; for (const q of rooms) { const d = off(q, p, bd); if (d < bd) { bd = d; best = q; } } return best; };
  const served = kept.filter((l) => l?.at).map((l) => at(l.at)).filter((q): q is R => !!q);
  const touch = (A: R, B: R) => A.p[0].some((p) => off(B, p, 0.4) < 0.4);
  const fill = (s: R, g: number) => {
    const body = [s];
    s.g = g;
    for (const m of body) for (const n of rooms) if (n.g < 0 && overlaps(m.b, { x0: n.b.x0 - 0.4, z0: n.b.z0 - 0.4, x1: n.b.x1 + 0.4, z1: n.b.z1 + 0.4 }) && (touch(m, n) || touch(n, m))) { n.g = g; body.push(n); }
  };
  for (const q of served) if (q.g < 0) fill(q, 0);
  const more = new Set<Links[number]>();
  for (const l of dropped.slice().sort((m, n) => +(m.kind === 'elevator') - +(n.kind === 'elevator'))) {
    const q = at(l.at);
    if (q && q.g < 0) { fill(q, 1); more.add(l); }
  }
  return more.size ? all.filter((l) => kept.includes(l) || more.has(l)) : kept;
}
