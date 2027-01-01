import type { Bounds, XZ } from '../../../../core/data.ts';
import { zoneTri, type Zone } from '../../areas.ts';
import { B_HARD, type Out } from '../../build-roads.ts';
import type { Mesh } from '../../mesh.ts';
import type { Model } from '../../model.ts';
import { L } from '../../surfaces.ts';
import type { Terrain } from '../../terrain.ts';
import { clipHalf, hash2 } from '../../util.ts';
import { AT, BED, CHANNEL, STONE, type Finish, type Laid } from './upwells.ts';

const clipBox = (p: number[][], b: Bounds) => (p.every((q) => q[0] >= b.minX && q[0] <= b.maxX && q[1] >= b.minZ && q[1] <= b.maxZ) ? p
  : clipHalf(clipHalf(clipHalf(clipHalf(p, 1, 0, b.minX), -1, 0, -b.maxX), 0, 1, b.minZ), 0, -1, -b.maxZ));
const use = (m: Mesh, f: Finish, bias: number, k = 1) => m.use(L[f.layer], f.tint, f.gain * k, bias);

export function buildUpwells(o: Out, M: Model, z: Zone, laid: Laid, b: Bounds) {
  const { g, lod } = o, f = laid.finish, k = 1 / f.scale, c = Math.cos(f.turn) * k, s = Math.sin(f.turn) * k;
  const V = ([x, y]: XZ) => [x, y, x * c + y * s, -x * s + y * c, z.lift];
  const { pts, idx } = zoneTri(z), tol = g.tol;
  g.tol = lod > 0 ? 0.03 : 0;
  use(g, f, B_HARD);
  for (let i = 0; i < idx.length; i += 3) {
    const poly = clipBox([V(pts[idx[i]]), V(pts[idx[i + 1]]), V(pts[idx[i + 2]])], b);
    if (poly.length >= 3) g.drape(poly);
  }
  g.tol = tol;
  if (laid.channel && lod < 2 && AT[0] >= b.minX && AT[0] < b.maxX && AT[1] >= b.minZ && AT[1] < b.maxZ) channel(o.s, M.t, laid.channel.y, laid.channel.start, lod);
}

function slab(m: Mesh, t: Terrain, x0: number, x1: number, z0: number, z1: number, top: number, ease: number) {
  const r: XZ[] = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const inner = r.map(([x, z]) => [x + Math.sign(cx - x) * ease, top, z + Math.sign(cz - z) * ease]);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4, [ax, az] = r[i], [bx, bz] = r[j], nx = (ax + bx) / 2 - cx, nz = (az + bz) / 2 - cz;
    const A = [ax, top - ease, az], B = [bx, top - ease, bz];
    m.faceTo([ax, t.at(ax, az) - 0.3, az], [bx, t.at(bx, bz) - 0.3, bz], B, A, nx, 0, nz);
    if (ease) m.faceTo(A, B, inner[j], inner[i], nx, Math.hypot(nx, nz), nz);
  }
  quad(m, inner, 1);
}

function quad(m: Mesh, q: number[][], s: number) {
  const i = m.n;
  for (const [x, y, z] of q) m.v(x, y, z, 0, 1, 0, (z - AT[1]) * s, (x - AT[0]) * s);
  m.up(i, i + 1, i + 2); m.up(i, i + 2, i + 3);
}

function channel(m: Mesh, t: Terrain, y: number, start: number, lod: number) {
  const C = CHANNEL, h = C.width / 2, k = h + C.kerb, end = C.len - C.kerb, top = y + C.height;
  const ease = lod ? 0 : 0.02, n = lod ? 1 : Math.max(1, Math.round((end - start) / 1.4)), step = (end - start) / n, gap = lod ? -0.01 : 0.003;
  const box = (u0: number, u1: number, v0: number, v1: number) => slab(m, t, AT[0] + v0, AT[0] + v1, AT[1] - u1, AT[1] - u0, top, ease);
  for (let i = 0; i < n; i++) for (const sg of [-1, 1]) {
    use(m, STONE, 0, 0.96 + hash2(i, sg, 29) * 0.06);
    box(start + i * step + (i ? gap : 0), start + (i + 1) * step - gap, sg < 0 ? -k : h, sg < 0 ? -h : k);
  }
  use(m, STONE, 0);
  box(end, C.len, -k, k);
  use(m, BED, 0);
  quad(m, [[start - 0.1, -h - 0.05], [end + 0.05, -h - 0.05], [end + 0.05, h + 0.05], [start - 0.1, h + 0.05]].map(([u, v]) => [AT[0] + v, y + C.bed, AT[1] - u]), 1 / BED.scale);
}
