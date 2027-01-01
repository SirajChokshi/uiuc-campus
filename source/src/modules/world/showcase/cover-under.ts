
import { COVER_ID } from '../../../core/building-grounds.ts';
import type { Bounds, XZ } from '../../../core/data.ts';
import { zoneTri, type Zone, type Zones } from '../areas.ts';
import type { Mesh } from '../mesh.ts';
import type { Model } from '../model.ts';
import { offLaid } from '../underpass.ts';
import { area, bbox, clipHalf } from '../util.ts';

type Sides = [number, number, number][];
interface Piece { b: Bounds; sides: Sides }
interface Over { b: Bounds; pieces: Piece[] }

const known = new WeakMap<Zones, Map<Zone, Over[]>>();
const meets = (a: Bounds, b: Bounds) => a.minX < b.maxX && a.maxX > b.minX && a.minZ < b.maxZ && a.maxZ > b.minZ;
const size = (p: number[][]) => (p.length < 3 ? 0 : Math.abs(area(p as XZ[])));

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

const same = (a: XZ, b: XZ) => a[0] === b[0] && a[1] === b[1];

function join(p: XZ[], q: XZ[]) {
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], j = q.findIndex((c, k) => same(c, b) && same(q[(k + 1) % q.length], a));
    if (j < 0) continue;
    const r = [...p.slice(i + 1), ...p.slice(0, i + 1), ...[...q.slice(j + 2), ...q.slice(0, j)]];
    return convex(r) ? r : undefined;
  }
  return undefined;
}

function over(z: Zone): Over {
  if (z.poly.length === 1 && convex(z.poly[0])) return { b: z.b, pieces: [piece(z.poly[0])] };
  const { pts, idx } = zoneTri(z), rings: XZ[][] = [];
  for (let i = 0; i < idx.length; i += 3) {
    const t = [pts[idx[i]], pts[idx[i + 1]], pts[idx[i + 2]]], s = area(t);
    if (Math.abs(s) < 1e-6) continue;
    const r = s < 0 ? t.reverse() : t;
    let joined = false;
    for (let k = rings.length - 1; k >= Math.max(0, rings.length - 12) && !joined; k--) {
      const m = rings[k].length < 16 ? join(rings[k], r) : undefined;
      if (m) { rings[k] = m; joined = true; }
    }
    if (!joined) rings.push(r);
  }
  return { b: z.b, pieces: rings.map(piece) };
}

function outside(poly: number[][], pieces: Piece[], out: number[][][]) {
  if (size(poly) < 1e-4) return;
  const pb = bbox(poly as XZ[]), hit = pieces.filter((p) => meets(p.b, pb) && size(p.sides.reduce((q, [nx, nz, d]) => clipHalf(q, nx, nz, d), poly)) > 1e-6);
  if (!hit.length) { out.push(poly); return; }
  const w = pb.maxX - pb.minX, h = pb.maxZ - pb.minZ;
  if (hit.length > 1 && Math.max(w, h) > 4) {
    const [nx, nz, c] = w > h ? [1, 0, (pb.minX + pb.maxX) / 2] : [0, 1, (pb.minZ + pb.maxZ) / 2];
    outside(clipHalf(poly, nx, nz, c), hit, out);
    outside(clipHalf(poly, -nx, -nz, -c), hit, out);
    return;
  }
  for (const q of offLaid(hit.map((p) => p.sides), poly)) if (size(q) > 1e-4) out.push(q);
}

const loose = (z: Zone) => !z.hard && !z.water && !z.front && !z.patch && z.a.kind !== 'pitch';

function coversOver(Z: Zones) {
  let all = known.get(Z);
  if (all) return all;
  known.set(Z, (all = new Map()));
  for (const c of Z.list) {
    if (!c.patch?.id.startsWith(COVER_ID) || c.front) continue;
    let o: Over | undefined;
    for (const z of Z.grid.box(c.b.minX, c.b.minZ, c.b.maxX, c.b.maxZ)) {
      if (!loose(z) || z.pri > c.pri || !meets(z.b, c.b)) continue;
      o ??= over(c);
      const l = all.get(z);
      if (l) l.push(o); else all.set(z, [o]);
    }
  }
  return all;
}

export function underCover<O extends { g: Mesh; lod: number }>(build: (o: O, water: Mesh, M: Model, z: Zone, b: Bounds) => void, o: O, water: Mesh, M: Model, z: Zone, b: Bounds) {
  const list = o.lod < 2 && loose(z) ? coversOver(M.zones).get(z)?.filter((c) => meets(c.b, b)) : undefined;
  if (!list?.length) return build(o, water, M, z, b);
  const g = o.g, own = Object.hasOwn(g, 'drape') ? g.drape : undefined, drape = g.drape.bind(g);
  g.drape = (poly: number[][]) => {
    const pb = bbox(poly as XZ[]), cut: Piece[] = [];
    for (const c of list) if (meets(c.b, pb)) for (const p of c.pieces) {
      if (meets(p.b, pb) && size(p.sides.reduce((q, [nx, nz, d]) => clipHalf(q, nx, nz, d), poly)) > 1e-4) cut.push(p);
    }
    if (!cut.length) return drape(poly);
    const tol = g.tol, left: number[][][] = [];
    outside(poly, cut, left);
    g.tol = o.lod ? 0.03 : 0;
    for (const q of left) drape(q);
    g.tol = tol;
  };
  try { build(o, water, M, z, b); } finally { if (own) g.drape = own; else delete (g as Partial<Mesh>).drape; }
}
