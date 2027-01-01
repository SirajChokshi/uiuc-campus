
import type { Area, XZ } from '../../../core/data.ts';
import type { Put } from '../dressing.ts';
import type { Layout } from '../layout.ts';
import type { Copy } from '../realism/planting-beds.ts';
import { SIZE, type Kind } from '../realism/planting-grow.ts';
import { hash2, hashStr } from '../site.ts';

export const isPlanterBed = (a: Area) => a.tags?.planter === 'yes' && a.polygon?.[0]?.length === 4;

const INSET = 0.38;

type Stock = [kind: Kind, height: number, color?: number];
const LEAFY: Stock[] = [['fountain', 0.68], ['fern', 0.6], ['hosta', 0.52], ['fountain', 0.6], ['hosta_pale', 0.5], ['fern', 0.56]];
const BLOOM: Stock[] = [['cone', 0.72, 0xc8a434], ['shasta', 0.64, 0xb2b0a6], ['salvia', 0.66, 0x6a6290], ['cone', 0.72, 0xbc84ae]];
const TALL: Stock = ['reed', 0.95];

interface Clump { x: number; z: number; stock: Stock; seed: number; grow: number }

function clumps(L: Layout, a: Area, pitch: number): Clump[] {
  const r = a.polygon[0], len = (p: XZ, q: XZ) => Math.hypot(q[0] - p[0], q[1] - p[1]);
  const [o, e, f] = len(r[0], r[1]) >= len(r[0], r[3]) ? [r[0], r[1], r[3]] : [r[0], r[3], r[1]];
  const long = len(o, e), deep = len(o, f), ux = (e[0] - o[0]) / long, uz = (e[1] - o[1]) / long, vx = (f[0] - o[0]) / deep, vz = (f[1] - o[1]) / deep;
  const id = hashStr(a.id) % 9973, site = L.site, out: Clump[] = [];
  const trees = L.near(o[0] + (ux * long + vx * deep) / 2, o[1] + (uz * long + vz * deep) / 2, long / 2 + 2);
  const rows = Math.max(1, Math.round((deep - 2 * INSET) / pitch) + 1), cols = Math.max(1, Math.round((long - 2 * INSET) / pitch) + 1);
  const du = (long - 2 * INSET) / cols, dv = (deep - 2 * INSET) / Math.max(1, rows - 1);
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const k = j * 64 + i, s = hash2(id, k, 1), q = hash2(id, k, 2);
    const u = INSET + (i + (j % 2 ? 0.7 : 0.3) + (s - 0.5) * 0.3) * du, v = rows > 1 ? INSET + j * dv + (q - 0.5) * 0.12 : deep / 2;
    const x = o[0] + ux * u + vx * v, z = o[1] + uz * u + vz * v;
    if (site.roadGap(x, z, false, true) < 0.3 || site.wallGap(x, z) < 0.3 || !site.soft(x, z) || site.blocked(x, z, -0.4) || site.covered(x, z, 0.2) || site.cleared(x, z, 0.2)) continue;
    if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < t.trunk + 0.35)) continue;
    const drift = Math.floor((u + j * 0.8) / 1.6), d = hash2(id, drift, 3);
    const stock = hash2(id, k, 4) < 0.1 ? TALL : d < 0.16 ? BLOOM[Math.floor(hash2(id, drift, 5) * BLOOM.length)] : LEAFY[Math.floor(hash2(id, drift, 6) * LEAFY.length)];
    out.push({ x, z, stock, seed: s, grow: 0.88 + q * 0.24 });
  }
  return out;
}

export function sowPlanter(L: Layout, a: Area, ground: (x: number, z: number) => number, x0: number, z0: number, size: number, out: Copy[]) {
  for (const { x, z, stock: [kind, h, color], seed, grow } of clumps(L, a, 0.58)) {
    if (x < x0 || x >= x0 + size || z < z0 || z >= z0 + size) continue;
    const [W, H] = SIZE[kind], tall = (h * grow) / H, wide = Math.min(1 / W, Math.max(tall * 0.85, Math.min(tall * 1.25, 0.9 / W)));
    out.push({ kind, x, y: ground(x, z) - 0.02, z, yaw: seed * 40, sx: wide, sy: tall, sz: wide, seed, color: color ?? 0xffffff, paint: color === undefined ? 0 : 1 });
  }
}

export function plantPlanter(L: Layout, a: Area, x0: number, z0: number, size: number, put: Put) {
  for (const { x, z, stock: [, h, color], seed, grow } of clumps(L, a, 0.9)) {
    if (x < x0 || x >= x0 + size || z < z0 || z >= z0 + size) continue;
    put(color === undefined ? 'grasses' : 'flowers', x, z, seed * 10, 0.8, h * grow, 0.8, seed, Math.floor(seed * 60));
  }
}
