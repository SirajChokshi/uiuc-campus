import type { Bounds, XZ } from '../../../../core/data.ts';
import type { Zone } from '../../areas.ts';
import type { Patch } from '../../grounds.ts';
import { surfaceOf, surf } from '../../surfaces.ts';
import { Grid, bbox, inPoly } from '../../util.ts';

const TOP = 0.02;

export const riseOf = (order: number) => Math.max(0, Math.min(order * 0.002, TOP - 0.018));

const meets = (a: Bounds, b: Bounds) => a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;

export function share(poly: XZ[][], b: Bounds, over: XZ[][][]) {
  const N = 16, w = b.maxX - b.minX, h = b.maxZ - b.minZ;
  let all = 0, hit = 0;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const x = b.minX + ((i + 0.5) / N) * w, z = b.minZ + ((j + 0.5) / N) * h;
    if (!inPoly(poly, x, z)) continue;
    all++;
    if (over.some((o) => inPoly(o, x, z))) hit++;
  }
  return all ? hit / all : 0;
}

const laid = (q: Patch) => q.clear && !!q.surface;

export function beneath(known: Patch[], asked: Patch[]): Patch[] {
  const over = asked.filter(laid).map((q) => ({ q, b: bbox(q.polygon[0]) }));
  if (!over.length) return [...known, ...asked];
  const kept: Patch[] = [];
  for (const q of known) {
    if (!laid(q)) { kept.push(q); continue; }
    const b = bbox(q.polygon[0]), near = over.filter((o) => meets(o.b, b)).map((o) => o.q.polygon);
    if (!near.length) { kept.push(q); continue; }
    const s = share(q.polygon, b, near);
    if (s >= 0.75) continue;
    kept.push(s > 0 ? { ...q, order: q.order - 100 } : q);
  }
  return [...kept, ...asked];
}

const NONE = surf('solid', '');
const recorded = (z: Zone) => surfaceOf(z.a.tags?.surface, NONE) !== NONE;
const mapped = (z: Zone) => z.a.kind === 'plaza' && !z.patch;

export function withoutGuesses(list: Zone[]): Zone[] {
  const hosts = new Grid<Zone>(64);
  for (const z of list) if (mapped(z) && recorded(z)) hosts.addB(z, z.b);
  if (!hosts.cells.size) return list;
  return list.filter((z) => {
    if (!mapped(z) || recorded(z)) return true;
    const near = hosts.box(z.b.minX, z.b.minZ, z.b.maxX, z.b.maxZ).filter((h) => h.size >= z.size && meets(h.b, z.b));
    return !near.length || share(z.poly, z.b, near.map((h) => h.poly)) < 0.9;
  });
}
