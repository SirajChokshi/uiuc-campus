
import type { XZ } from '../../../../core/data.ts';
import type { Zone, Zones } from '../../areas.ts';
import type { Mesh } from '../../mesh.ts';
import { LAYERS } from '../../surfaces.ts';
import { inPoly, segX } from '../../util.ts';

export const COVER_SLACK = 0.003;
const GAP = 0.003;

const SOFT = LAYERS.map((l) => /^(grass|turf|dirt|mulch|sand|crops|gravel)$/.test(l.id));
const soft = (z: Zone) => !z.water && SOFT[z.s.layer];
const holds = (z: Zone, x: number, zz: number) => (z.index ? z.index.has(x, zz) : inPoly(z.poly, x, zz));

function under(z: Zone, poly: number[][], x0: number, z0: number, x1: number, z1: number) {
  for (const p of poly) if (holds(z, p[0], p[1])) return true;
  for (const r of z.poly) for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[j], b = r[i];
    if ((a[0] < x0 && b[0] < x0) || (a[0] > x1 && b[0] > x1) || (a[1] < z0 && b[1] < z0) || (a[1] > z1 && b[1] > z1)) continue;
    if (a[0] >= x0 && a[0] <= x1 && a[1] >= z0 && a[1] <= z1) return true;
    for (let k = 0; k < poly.length; k++) if (segX(a, b, poly[k] as XZ, poly[(k + 1) % poly.length] as XZ)) return true;
  }
  return false;
}

export function walkFloor(Z: Zones, poly: number[][]) {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const p of poly) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
  const S = Z.grid.size, one = Math.floor(x0 / S) === Math.floor(x1 / S) && Math.floor(z0 / S) === Math.floor(z1 / S);
  const near = one ? Z.grid.at(x0, z0) : Z.grid.box(x0, z0, x1, z1);
  let top = -1;
  for (const z of near) {
    const b = z.b;
    if (z.lift <= top || b.minX > x1 || b.maxX < x0 || b.minZ > z1 || b.maxZ < z0 || !soft(z)) continue;
    if (under(z, poly, x0, z0, x1, z1)) top = z.lift;
  }
  return top < 0 ? -Infinity : top + COVER_SLACK + GAP;
}

const floors = new WeakMap<Zones, (poly: number[][]) => number>();
export function holdAbove(g: Mesh, Z: Zones) {
  if (g.t.flat || !Z.list.length) return;
  let f = floors.get(Z);
  if (!f) floors.set(Z, (f = (poly) => walkFloor(Z, poly)));
  g.floor = f;
}
export function release(g: Mesh) { g.floor = undefined; }
