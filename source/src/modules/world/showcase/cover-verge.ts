
import { COVER_ID } from '../../../core/building-grounds.ts';
import type { Bounds, XZ } from '../../../core/data.ts';
import { zoneTri, type Zone, type Zones } from '../areas.ts';
import type { Layout, Street } from '../layout.ts';
import type { Mesh } from '../mesh.ts';
import { L } from '../surfaces.ts';
import { offLaid } from '../underpass.ts';
import { Grid, area, bbox, clipHalf } from '../util.ts';

const TURF = L.grass * 8 + 2;
type Sides = [number, number, number][];
interface Piece { b: Bounds; sides: Sides }

const known = new WeakMap<Zones, Grid<Piece> | null>();

function piece(ring: XZ[]): Piece {
  const r = area(ring) < 0 ? [...ring].reverse() : ring, sides: Sides = [];
  for (let i = 0; i < r.length; i++) {
    const [ax, az] = r[i], [bx, bz] = r[(i + 1) % r.length], l = Math.hypot(bx - ax, bz - az);
    if (l < 1e-6) continue;
    const nx = (az - bz) / l, nz = (bx - ax) / l;
    sides.push([nx, nz, nx * ax + nz * az]);
  }
  return { b: bbox(r), sides };
}

const convex = (r: XZ[]) => {
  const turn = Math.sign(area(r));
  return r.every((a, i) => { const b = r[(i + 1) % r.length], c = r[(i + 2) % r.length]; return ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) * turn >= -1e-9; });
};

function piecesOf(z: Zone): Piece[] {
  if (z.poly.length === 1 && convex(z.poly[0])) return [piece(z.poly[0])];
  const { pts, idx } = zoneTri(z), out: Piece[] = [];
  for (let i = 0; i < idx.length; i += 3) {
    const t = [pts[idx[i]], pts[idx[i + 1]], pts[idx[i + 2]]];
    if (Math.abs(area(t)) > 1e-6) out.push(piece(t));
  }
  return out;
}

function coversOf(Z: Zones) {
  let G = known.get(Z);
  if (G !== undefined) return G;
  G = null;
  for (const z of Z.list) {
    if (!z.patch?.clear || !z.patch.id.startsWith(COVER_ID)) continue;
    G ??= new Grid<Piece>(16);
    for (const p of piecesOf(z)) G.addB(p, p.b);
  }
  known.set(Z, G);
  return G;
}

export function offCover<O extends { g: Mesh; lod: number }>(build: (o: O, lay: Layout, st: Street, s0: number, s1: number) => void, o: O, lay: Layout, st: Street, s0: number, s1: number) {
  const from = o.g.idx.length;
  build(o, lay, st, s0, s1);
  if (o.lod || st.s.layer === L.grass) return;
  const G = coversOf(lay.zones);
  if (G) trimTurf(o.g, G, from);
}

function trimTurf(g: Mesh, G: Grid<Piece>, from: number) {
  const { pos, nor, uv, col, idx } = g, end = idx.length;
  let w = from;
  const extra: number[] = [];
  for (let t = from; t < end; t += 3) {
    const a = idx[t], b = idx[t + 1], c = idx[t + 2];
    let parts: number[][][] | undefined;
    if (col[a * 4 + 3] === TURF) {
      const x0 = Math.min(pos[a * 3], pos[b * 3], pos[c * 3]), x1 = Math.max(pos[a * 3], pos[b * 3], pos[c * 3]);
      const z0 = Math.min(pos[a * 3 + 2], pos[b * 3 + 2], pos[c * 3 + 2]), z1 = Math.max(pos[a * 3 + 2], pos[b * 3 + 2], pos[c * 3 + 2]);
      const over = (p: Piece) => p.b.minX < x1 && p.b.maxX > x0 && p.b.minZ < z1 && p.b.maxZ > z0;
      if (G.some((x0 + x1) / 2, (z0 + z1) / 2, Math.max(x1 - x0, z1 - z0) / 2, over)) {
        const near = G.box(x0, z0, x1, z1).filter(over);
        const tri = [a, b, c].map((i) => [pos[i * 3], pos[i * 3 + 2], pos[i * 3 + 1], col[i * 4], col[i * 4 + 1], col[i * 4 + 2]]);
        const hit = near.filter((p) => Math.abs(area(p.sides.reduce((q, [nx, nz, d]) => clipHalf(q, nx, nz, d), tri) as XZ[])) > 1e-4);
        if (hit.length) parts = offLaid(hit.map((p) => p.sides), tri);
      }
    }
    if (!parts) { idx[w++] = a; idx[w++] = b; idx[w++] = c; continue; }
    for (const q of parts) {
      if (Math.abs(area(q as XZ[])) < 1e-4) continue;
      const k = g.n;
      for (const [x, z, y, r, gr, bl] of q) {
        pos.push(x, y, z); nor.push(nor[a * 3], nor[a * 3 + 1], nor[a * 3 + 2]); uv.push(x, z); col.push(r, gr, bl, TURF);
      }
      for (let i = 1; i < q.length - 1; i++) extra.push(k, k + i, k + i + 1);
    }
  }
  if (w === end) return;
  idx.length = w;
  for (const i of extra) idx.push(i);
}
