import type * as THREE from 'three';
import type { DriverSpot } from '../cabinfit/api.ts';
import { MeshBuilder, RIG, solid, type Mat, type P3, type Rig } from '../mesh.ts';
import type { Part } from '../model.ts';
import type { Survey } from './survey.ts';

const HEADLINER = solid(0x6d6b66, 0.9, 0, 0), TRIM = solid(0x2e2f32, 0.8, 0, 0), CARPET = solid(0x1c1c1e, 0.95, 0, 0);
const SINK = 0.006;

export const hollow = (s: Survey) => s.fore > 1.5 || (s.dash < 0.3 && s.fore > 1.1);

const COARSE = 40000;
export const crude = (parts: readonly Part[], s: Survey) =>
  (s.painted > 0.1 || s.gaps > 0) && parts.reduce((n, q) => n + (q.geo.index?.count ?? 0) / 3, 0) < COARSE;

export const holds = (s: Survey) => s.ahead >= 0.6 && s.room > 0.05;

function reverse(b: MeshBuilder, parts: readonly Part[], e: readonly number[]) {
  for (const q of parts) {
    if (q.glass || q.skin?.double || q.skin?.alphaTest) continue;
    const g = q.geo, pos = g.attributes.position, nrm = g.attributes.normal, rig = g.attributes.rig, I = g.index?.array;
    if (!pos || !I) continue;
    const map = new Int32Array(pos.count).fill(-1);
    const put = (i: number, m: Mat, r: Rig) => {
      if (map[i] >= 0) return map[i];
      const nx = nrm ? nrm.getX(i) : 0, ny = nrm ? nrm.getY(i) : 1, nz = nrm ? nrm.getZ(i) : 0;
      b.rig = r;
      return (map[i] = b.vert(pos.getX(i) + nx * SINK, pos.getY(i) + ny * SINK, pos.getZ(i) + nz * SINK, -nx, -ny, -nz, m));
    };
    for (let t = 0; t < I.length; t += 3) {
      const A = I[t], B = I[t + 1], C = I[t + 2];
      const code = rig ? rig.getW(A) : 0;
      if (code !== RIG.fixed && code !== RIG.door) continue;
      const x = pos.getX(A), y = pos.getY(A), z = pos.getZ(A);
      if (Math.abs(z - e[2]) > 3.5) continue;
      const ux = pos.getX(B) - x, uy = pos.getY(B) - y, uz = pos.getZ(B) - z, vx = pos.getX(C) - x, vy = pos.getY(C) - y, vz = pos.getZ(C) - z;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz);
      if (l < 1e-9) continue;
      if (nx * (e[0] - x) + ny * (e[1] - y) + nz * (e[2] - z) > 0.3 * l) continue;
      const m = ny / l > 0.5 && y > e[1] - 0.05 ? HEADLINER : y < e[1] - 0.75 && Math.abs(ny / l) > 0.6 ? CARPET : TRIM;
      const r: Rig = code === RIG.door ? [rig.getX(A), rig.getY(A), rig.getZ(A), code] : [0, 0, 0, 0];
      b.tri(put(A, m, r), put(C, m, r), put(B, m, r));
    }
  }
  b.rig = [0, 0, 0, 0];
}

function ceiling(b: MeshBuilder, e: readonly number[], s: Survey, width: number) {
  const y = e[1] + (s.up < 1 ? s.up : 0.25), hw = width / 2 - 0.25, z0 = e[2] - 0.5, z1 = e[2] + 1.2;
  const q: P3[] = [[-hw, y, z0], [hw, y, z0], [hw, y, z1], [-hw, y, z1]];
  b.quad(q[0], q[1], q[2], q[3], HEADLINER);
}

export function lining(parts: readonly Part[], d: DriverSpot, s: Survey, width: number, open = false): THREE.BufferGeometry | null {
  const b = new MeshBuilder(0);
  reverse(b, parts, d.eye);
  if (!open && s.roof === 0 && s.up === Infinity) ceiling(b, d.eye, s, width);
  return b.count ? b.build() : null;
}
