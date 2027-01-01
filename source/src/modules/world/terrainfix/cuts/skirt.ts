
import type { Cut, Cuts } from '../../cuts/plan.ts';
import { cellY, inCell, SEAM, type Cell } from '../../cuts/shape.ts';
import { Mesh, type MeshData } from '../../mesh.ts';
import { L } from '../../surfaces.ts';
import type { Terrain } from '../../terrain.ts';
import { segDist } from '../../util.ts';

const DEEPEST = 0.45;
const BACK = 0.02;
const UNDER = 0.2;
const STEP = 1;

const joined = (near: Cell[], x: number, z: number) => near.some((c) => inCell(c, x, z, 0.002));

const lined = (c: Cut) => c.kind === 'ramp' && !(c.owner && c.site !== c.owner);

export function skirtCuts(ground: MeshData | null, C: Cuts, t: Terrain, x0: number, z0: number, size: number): MeshData | null {
  if (!ground) return ground;
  let m: Mesh | undefined;
  for (const { cell, cut } of C.parts) {
    const B = cell.b;
    if (!lined(cut) || B.maxX < x0 || B.minX > x0 + size || B.maxZ < z0 || B.minZ > z0 + size) continue;
    const near = C.openings(B.minX - 1, B.minZ - 1, B.maxX + 1, B.maxZ + 1).filter((c) => c !== cell);
    cell.ring.forEach((a, i) => {
      const b = cell.ring[(i + 1) % cell.ring.length], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 0.05) return;
      const dx = (b[0] - a[0]) / len, dz = (b[1] - a[1]) / len, nx = -dz, nz = dx, n = Math.ceil(len / STEP);
      const at = (k: number) => {
        const x = a[0] + (dx * len * k) / n, z = a[1] + (dz * len * k) / n;
        return { x, z, g: t.at(x, z), f: cellY(cell, x, z) };
      };
      let p = at(0);
      for (let k = 1; k <= n; k++) {
        const q = at(k), mx = (p.x + q.x) / 2, mz = (p.z + q.z) / 2, d0 = p.g - p.f, d1 = q.g - q.f;
        const from = p; p = q;
        if (mx < x0 || mx >= x0 + size || mz < z0 || mz >= z0 + size) continue;
        if (Math.max(d0, d1) <= 0.01 || Math.min(d0, d1) > DEEPEST) continue;
        if ([from, q, { x: mx, z: mz }].some((s) => joined(near, s.x - nx * SEAM, s.z - nz * SEAM))) continue;
        if (cut.spec.open?.some((l) => l.some((v, j) => j > 0 && segDist(mx, mz, l[j - 1], v) < 0.4))) continue;
        m ??= new Mesh(t).use(L.dirt, 0xffffff, 0.7, 0);
        const top = (s: typeof from) => [s.x, s.g, s.z], low = (s: typeof from) => [s.x - nx * BACK, Math.min(s.f, s.g) - UNDER, s.z - nz * BACK];
        const lip = (s: typeof from) => [s.x - nx * BACK, s.g - BACK, s.z - nz * BACK];
        m.faceTo(top(from), top(q), lip(q), lip(from), nx, -1, nz);
        m.faceTo(lip(from), lip(q), low(q), low(from), nx, 0, nz);
      }
    });
  }
  const add = m?.data();
  if (!add) return ground;
  const join = <T extends Float32Array | Int8Array | Uint8Array>(a: T, b: T) => { const o = new (a.constructor as new (n: number) => T)(a.length + b.length); o.set(a); o.set(b, a.length); return o; };
  const idx = new Uint32Array(ground.idx.length + add.idx.length), base = ground.pos.length / 3;
  idx.set(ground.idx);
  for (let i = 0; i < add.idx.length; i++) idx[ground.idx.length + i] = add.idx[i] + base;
  return { ...ground, pos: join(ground.pos, add.pos), nor: join(ground.nor, add.nor), uv: join(ground.uv, add.uv), col: join(ground.col, add.col), idx };
}
