import type { XZ } from '../../../core/data.ts';
import type { Model } from '../model.ts';
import { watersOf, type Body, type Edge } from '../realism/water-site.ts';
import { Grid, edgeDist, inPoly, segDist } from '../util.ts';

const CREEK = /boneyard/i;
const BANK: Record<Edge, number> = { stone: 0.9, concrete: 0.7, sheet: 0.7, kept: 0.7, natural: 0.5, mown: 0.5 };
const WALL = 0.7;
const ALONG = 25;

interface Keep { a: XZ; b: XZ; r: number }

export function creekTreeless(M: Model): (x: number, z: number) => boolean {
  const bodies = watersOf(M).bodies.filter((b) => !b.hidden && CREEK.test(b.z.a.name ?? ''));
  if (!bodies.length) return () => false;
  const water = new Grid<Body>(64), edges = new Grid<Keep>(8);
  const add = (a: XZ, b: XZ, r: number) => edges.add({ a, b, r }, Math.min(a[0], b[0]) - r, Math.min(a[1], b[1]) - r, Math.max(a[0], b[0]) + r, Math.max(a[1], b[1]) + r);
  for (const b of bodies) {
    water.addB(b, b.z.b, ALONG);
    for (const ring of b.z.poly) for (let i = 0; i < ring.length; i++) add(ring[i], ring[(i + 1) % ring.length], BANK[b.edge]);
  }
  for (const w of M.F.barriers) {
    if (w.off || (w.kind !== 'wall' && w.kind !== 'curbwall')) continue;
    const [x, z] = w.pts[0];
    if (!water.at(x, z).some((b) => edgeDist(b.z.poly, x, z) < ALONG)) continue;
    for (let i = 1; i < w.pts.length; i++) add(w.pts[i - 1], w.pts[i], WALL);
  }
  return (x, z) => {
    const near = water.at(x, z);
    if (!near.length) return false;
    for (const e of edges.at(x, z)) if (segDist(x, z, e.a, e.b) < e.r) return true;
    for (const { z: q } of near) if (x >= q.b.minX && x <= q.b.maxX && z >= q.b.minZ && z <= q.b.maxZ && inPoly(q.poly, x, z)) return true;
    return false;
  };
}
