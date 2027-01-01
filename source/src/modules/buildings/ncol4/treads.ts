import type { Tag } from '../../../core/physics.ts';
import { pt2, type MeshBuf } from '../mesh.ts';
import type { Edge } from '../poly.ts';

interface Flight { x: number; z: number; w: number; ax: number; az: number; dx: number; dz: number; top: number; rise: number; n: number; t: number }

const gathered = new WeakMap<MeshBuf, Flight[]>();

export function noteTreads(col: MeshBuf, e: Edge, a: number, b: number, g: number, rise: number, land: number, n: number, t: number) {
  let list = gathered.get(col);
  if (!list) gathered.set(col, (list = []));
  const [x, z] = pt2(e, a, land);
  list.push({ x, z, w: b - a, ax: e.tx, az: e.tz, dx: e.nx, dz: e.nz, top: g + rise, rise, n, t });
}

function treadAt(list: Flight[], x: number, y: number, z: number): number | null {
  for (const f of list) {
    const px = x - f.x, pz = z - f.z, u = px * f.ax + pz * f.az, v = px * f.dx + pz * f.dz, len = f.n * f.t;
    if (u < -0.01 || u > f.w + 0.01 || v < -0.01 || v > len + 0.01) continue;
    if (Math.abs(f.top - (f.rise * v) / len - y) > 0.03) continue;
    const k = Math.max(0, Math.floor(v / f.t)) + 1;
    return k < f.n ? f.top - (k * f.rise) / f.n : -Infinity;
  }
  return null;
}

export function handTreads(col: MeshBuf, tag: Tag | undefined) {
  const list = gathered.get(col);
  if (!list || !tag) return;
  gathered.delete(col);
  tag.ref = { treadAt: (x: number, y: number, z: number) => treadAt(list, x, y, z) };
}
