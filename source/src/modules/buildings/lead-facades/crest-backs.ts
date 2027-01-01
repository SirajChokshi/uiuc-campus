
import { at, type MeshBuf, type P3 } from '../mesh.ts';
import type { Detail, Mass } from '../model.ts';
import type { Edge } from '../poly.ts';

export const crestFoot = (q: Mass, d: Detail, lo: number, drawn: boolean) => (drawn && d.roof.shape === 'flat' && d.style.parapet > 0 ? Math.max(lo, q.y1 + d.style.parapet) : lo);

export function crestBack(b: MeshBuf, e: Edge, a: number, z: number, lo: number, ya: number, yz: number, o: number) {
  if (ya <= lo + 1e-3 && yz <= lo + 1e-3) return;
  const P = (s: number, y: number) => at(e, s, y, o), cross = () => a + ((z - a) * (lo - ya)) / (yz - ya);
  const pts: P3[] = ya < lo ? [P(cross(), lo), P(z, lo), P(z, yz)] : yz < lo ? [P(a, lo), P(cross(), lo), P(a, ya)] : [P(a, lo), P(z, lo), P(z, yz), P(a, ya)];
  b.faceTo(pts, -e.nx, 0, -e.nz);
}
