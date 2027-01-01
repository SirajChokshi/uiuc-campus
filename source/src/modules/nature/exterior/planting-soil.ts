
import type { Plant } from '../layout.ts';
import type { Copy } from '../realism/planting-beds.ts';
import type { Soup } from '../realism/planting-soil.ts';
import { noise2 } from '../site.ts';
import { plantsOf } from './planting-beds.ts';
import { isSet } from './planting-pack.ts';
import { ownerOf } from './planting-walls.ts';

const COLS = 6;
const TOP = 0.05, SINK = -0.06, LIP = 0.1, R = 0.4;

export function bedSoil(b: Plant, s: Soup, under: Copy[], ground: (x: number, z: number) => number): Soup {
  if (!ownerOf(b) || !under.some((u) => isSet(u.kind))) return s;
  const c = Math.cos(b.yaw), n = Math.sin(b.yaw), { pos, nor, uv, col } = s, hx = b.sx / 2, hz = b.sz / 2, rows = pos.length / 3 / COLS;
  const along = (v: number) => (pos[v * 3] - b.x) * n + (pos[v * 3 + 2] - b.z) * c;
  const sunk = (v: number) => pos[v * 3 + 1] - ground(pos[v * 3], pos[v * 3 + 2]) < 0;
  const openA = sunk(2), openB = sunk((rows - 1) * COLS + 2);
  const shade = under.flatMap((u) => (isSet(u.kind) ? plantsOf(u) : []));
  const xs = [-hx - LIP, -hx, -hx * 0.45, hx * 0.45, hx, hx + LIP];
  for (let j = 0; j < rows; j++) {
    const endA = openA && j === 0, endB = openB && j === rows - 1;
    const lz0 = endA ? -hz - LIP : openA && j === 1 ? -hz : openA && j === 2 ? -hz + R : endB ? hz + LIP : openB && j === rows - 2 ? hz : openB && j === rows - 3 ? hz - R : along(j * COLS + 2);
    for (let i = 0; i < COLS; i++) {
      const v = j * COLS + i, o = v * 3, rimX = i === 0 || i === COLS - 1, rim = rimX || endA || endB;
      let lx = xs[i], lz = lz0;
      const cz = openA && lz < -hz + R ? -hz + R : openB && lz > hz - R ? hz - R : null, cx = Math.abs(lx) > hx - R ? Math.sign(lx) * (hx - R) : null;
      if (cz !== null && cx !== null) {
        const dx = lx - cx, dz = lz - cz, k = Math.max(Math.abs(dx), Math.abs(dz)) / (Math.hypot(dx, dz) || 1);
        lx = cx + dx * k; lz = cz + dz * k;
      }
      const x = b.x + lx * c + lz * n, z = b.z - lx * n + lz * c;
      pos[o] = x; pos[o + 1] = ground(x, z) + (rim ? SINK : TOP); pos[o + 2] = z;
      const nx = rimX ? Math.sign(lx) * 0.4 : 0, nz = endA ? -0.4 : endB ? 0.4 : 0;
      nor[o] = nx * c + nz * n; nor[o + 1] = 1; nor[o + 2] = -nx * n + nz * c;
      const ux = lx + (rimX ? Math.sign(lx) * 0.06 : 0), uz = lz + (endA ? -0.06 : endB ? 0.06 : 0);
      uv[v * 2] = b.x + ux * c + uz * n; uv[v * 2 + 1] = b.z - ux * n + uz * c;
      let k = rim ? 0.78 : 0.92 - 0.18 * noise2(x / 3, z / 3, 8);
      if (!rim) for (const u of shade) k = Math.min(k, 0.4 + 0.6 * Math.min(1, Math.max(0, (Math.hypot(u.x - x, u.z - z) - u.r * 0.5) / u.r)));
      col[o] = col[o + 1] = col[o + 2] = k;
    }
  }
  return s;
}
