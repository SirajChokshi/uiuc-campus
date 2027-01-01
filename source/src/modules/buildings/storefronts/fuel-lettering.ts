import { ShapeUtils, Vector2 } from 'three';
import type { XZ } from '../../../core/data.ts';
import type { Station } from '../../world/fuel/plan.ts';
import { LETTERING, letteringWidth } from '../../world/storefronts/fuel-lettering.ts';
import { SURF, at, edgeAB, type Cut, type MeshBuf, type Surf } from '../mesh.ts';
import { segDist, type Edge } from '../poly.ts';
import { kDisc, word, type Glyph } from './fuel-glyphs.ts';

export const LIT: Surf = { c: 0xfbfbf8, s: SURF.lamp };
const GLOW = -1.1, INK_GLOW = -0.8;
const RETURNS: Surf = { c: 0xc9c9c6, s: SURF.plain };
const RAISE = 0.09, STAND = 0.13;
const STEPS = [14, 6, 3];

interface Flat { pts: XZ[]; tris: number[][]; rings: XZ[][] }
const area2 = (r: XZ[]) => r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0);
const wound = (r: XZ[], ccw: boolean) => ((area2(r) > 0) === ccw ? r : [...r].reverse());

function flatten(g: Glyph): Flat {
  const rings = [wound(g.outer, true), ...(g.holes ?? []).map((h) => wound(h, false))];
  const v = rings.map((r) => r.map(([x, y]) => new Vector2(x, y)));
  const tris = ShapeUtils.triangulateShape(v[0], v.slice(1));
  return { pts: rings.flat(), rings, tris };
}

interface Shapes { caps: Flat[]; face: Flat; k: Flat; back: Flat }
const cache = new Map<number, Shapes>();
function shapesAt(lod: number): Shapes {
  const n = STEPS[Math.min(lod, STEPS.length - 1)];
  let s = cache.get(n);
  if (!s) {
    const d = kDisc(n + 4);
    cache.set(n, (s = { caps: word('CIRCLE', LETTERING.word, n).map(flatten), face: flatten(d.face), k: flatten(d.k), back: flatten({ outer: d.rim }) }));
  }
  return s;
}

function fill(b: MeshBuf, e: Edge, f: Flat, u: number, y: number, sx: number, sy: number, o: number, back = false) {
  const i0 = b.nv, d = back ? -1 : 1;
  for (const [p, q] of f.pts) { const s = u + p * sx, h = y + q * sy; b.v(e.a[0] + e.tx * s + e.nx * o, h, e.a[1] + e.tz * s + e.nz * o, e.nx * d, 0, e.nz * d, s, h); }
  for (const [i, j, k] of f.tris) {
    const A = f.pts[i], B = f.pts[j], C = f.pts[k], ccw = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]) > 0;
    if (ccw !== back) b.tri(i0 + i, i0 + j, i0 + k); else b.tri(i0 + i, i0 + k, i0 + j);
  }
}

function returns(b: MeshBuf, e: Edge, ring: XZ[], u: number, y: number, sx: number, sy: number, o: number) {
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length], s0 = u + p[0] * sx, y0 = y + p[1] * sy, s1 = u + q[0] * sx, y1 = y + q[1] * sy;
    const du = s1 - s0, dv = y1 - y0;
    b.faceTo([at(e, s0, y0, 0), at(e, s1, y1, 0), at(e, s1, y1, o), at(e, s0, y0, o)], e.tx * dv, -du, e.tz * dv);
  });
}

export function bareCuts(s: Station, e: Edge): MeshBuf['cuts'] {
  const list: Cut[] = [];
  for (const { lettered } of s.signs) {
    if (!lettered || lettered.facing[0] * e.nx + lettered.facing[1] * e.nz < 0.98) continue;
    const [p, q] = lettered.bare, along = ([x, z]: XZ) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;
    if (Math.abs((p[0] - e.a[0]) * e.nx + (p[1] - e.a[1]) * e.nz) > 0.3) continue;
    const s0 = Math.max(0, Math.min(along(p), along(q))), s1 = Math.min(e.len, Math.max(along(p), along(q)));
    if (s1 - s0 > 0.01) list.push({ s0, s1, y0: s.under - 1, y1: s.top + 1, coat: { c: s.look.fascia, s: SURF.plain } });
  }
  return list.length ? { e, list } : null;
}

export function raiseLettering(b: MeshBuf, e: Edge, u: number, mid: number, w: number, color: number, lod: number) {
  const unit = w / letteringWidth(1), cap = LETTERING.cap * unit, r = (LETTERING.disc * unit) / 2;
  const left = u - w / 2, foot = mid - cap / 2, cx = u + w / 2 - r, { caps, face, k: mark, back } = shapesAt(lod);

  b.paint(LIT, 0, GLOW);
  for (const g of caps) fill(b, e, g, left, foot, cap, cap, RAISE);
  fill(b, e, face, cx, mid, r, r, STAND);
  b.paint({ c: color, s: SURF.lamp }, 0, INK_GLOW);
  fill(b, e, mark, cx, mid, r, r, STAND);
  if (lod > 1) return;
  b.paint(RETURNS);
  if (lod === 0) for (const g of caps) for (const ring of g.rings) returns(b, e, ring, left, foot, cap, cap, RAISE);
  returns(b, e, back.pts, cx, mid, r, r, STAND);
  fill(b, e, back, cx, mid, r, r, 0.004, true);
}

export function fuelLettering(s: Station, edges: Edge[], b: MeshBuf, lod: number) {
  const mid = (s.under + s.top) / 2;
  for (const sign of s.signs) {
    if (!sign.lettered) continue;
    const [nx, nz] = sign.lettered.facing;
    let off = 0, best = 1;
    for (const e of edges) {
      if (e.nx * nx + e.nz * nz < 0.98) continue;
      const { d } = segDist(sign.at[0], sign.at[1], e.a, e.b);
      if (d < best) { best = d; off = (e.a[0] - sign.at[0]) * nx + (e.a[1] - sign.at[1]) * nz; }
    }
    const c: XZ = [sign.at[0] + nx * off, sign.at[1] + nz * off];
    raiseLettering(b, edgeAB(c, [c[0] + nz, c[1] - nx]), 0, mid, sign.w, s.look.fascia, lod);
  }
}
