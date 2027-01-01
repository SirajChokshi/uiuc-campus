

import type { Polygon, XZ } from '../../../core/data.ts';
import { areaOf, convexPieces, type InsetCut, type Insets, type InsetVolume } from '../../../core/insets.ts';
import { cover, linings, piece, type Piece } from '../carve.ts';
import { pt2, type MeshBuf } from '../mesh.ts';
import { isOpen, type Detail, type Mass, type Model } from '../model.ts';
import { addCore } from '../realism/shadow-core-cast.ts';
import type { Core } from '../realism/shadow-core.ts';
import { WallCut } from './wall-cut.ts';

const OPEN_ARCH = new Set<string>(['canopy', 'parking', 'greenhouse']);
const PROBE = 0.06;
const THIN = 0.02;

interface Gap { bottom?: number; top: number; pieces: Piece[] }
interface Solid { poly: Polygon; lo: number; hi: number; hollows: Gap[] }
interface Void { v: InsetVolume; pieces: Piece[] }

function solidsOf(m: Model, cuts: readonly InsetCut[]): Solid[] {
  return (m.masses ?? []).flatMap((q, i) => {
    const d = m.detail?.[i], b = q.box;
    if (isOpen(q) || OPEN_ARCH.has(d?.style?.arch ?? '') || !cuts.some(({ bounds: c }) => b.minX < c.maxX + 1 && b.maxX > c.minX - 1 && b.minZ < c.maxZ + 1 && b.maxZ > c.minZ - 1)) return [];
    return [{ poly: q.poly, lo: q.grounded ? -Infinity : q.y0, hi: q.y1, hollows: [...(d?.hollows ?? []), ...recessesOf(q, d)] }];
  });
}

function recessesOf(q: Mass, d: Detail | undefined): Gap[] {
  return (d?.walls ?? []).flatMap(({ e, fit }) => (fit?.panels ?? []).flatMap((p) => {
    if (!p.entered || p.depth >= -0.01) return [];
    const bottom = q.grounded && p.y0 <= q.y0 + 0.01 ? -Infinity : p.y0;
    return [{ bottom, top: p.loft ? Math.min(p.y1, p.loft.from) : p.y1, pieces: [piece([pt2(e, p.s0), pt2(e, p.s1), pt2(e, p.s1, p.depth), pt2(e, p.s0, p.depth)])] }];
  }));
}

export function cutShade(m: Model, cuts: readonly InsetCut[]): Core | null {
  const own = cuts.filter((c) => c instanceof WallCut && c.building === m.id);
  if (!own.length || OPEN_ARCH.has(m.arch)) return null;
  const solids = solidsOf(m, own);
  if (!solids.length) return null;
  const voids: Void[] = cuts.flatMap((c) => c.volumes.map((v) => ({ v, pieces: convexPieces(v.polygon).map(piece) })));
  const mine = new Set(own.flatMap((c) => c.volumes));
  const pos: number[] = [], idx: number[] = [];

  const face = (p: number[][], nx: number, ny: number, nz: number) => {
    const o = pos.length / 3, [a, b, c] = p;
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const flip = (uy * vz - uz * vy) * nx + (uz * vx - ux * vz) * ny + (ux * vy - uy * vx) * nz < 0;
    for (const q of p) pos.push(q[0], q[1], q[2]);
    if (o) idx.push(o - 1, o, o);
    for (let k = 1; k + 1 < p.length; k++) idx.push(o, flip ? o + k + 1 : o + k, flip ? o + k : o + k + 1);
  };
  const openAt = (self: Void, y: number) => voids.flatMap((w) => (w !== self && w.v.bottom < y && w.v.top > y ? w.pieces : []));
  const hollowAt = (s: Solid, y: number) => s.hollows.flatMap((h) => (y < h.top && y > (h.bottom ?? -Infinity) ? h.pieces : []));

  for (const self of voids) {
    const { v, pieces } = self;
    if (!mine.has(v) || !solids.some((s) => cover(s.poly, pieces).reduce((a, r) => a + Math.abs(areaOf(r)), 0) > 0.01)) continue;
    const levels = [v.bottom, v.top];
    const mark = (y: number) => { if (y > v.bottom + THIN && y < v.top - THIN) levels.push(y); };
    for (const s of solids) { mark(s.lo); mark(s.hi); for (const h of s.hollows) { mark(h.top); if (h.bottom !== undefined) mark(h.bottom); } }
    for (const w of voids) if (w !== self) { mark(w.v.bottom); mark(w.v.top); }
    levels.sort((a, b) => a - b);
    for (let i = 0; i + 1 < levels.length; i++) {
      const lo = levels[i], hi = levels[i + 1], y = (lo + hi) / 2;
      if (hi - lo < THIN) continue;
      const open = openAt(self, y);
      for (const s of solids) {
        if (y < s.lo || y > s.hi) continue;
        for (const { e, s0, s1 } of linings(s.poly, pieces, [...open, ...hollowAt(s, y)])) {
          const at = (t: number, h: number) => [e.a[0] + e.tx * t, h, e.a[1] + e.tz * t];
          face([at(s0, lo), at(s1, lo), at(s1, hi), at(s0, hi)], e.nx, 0, e.nz);
        }
      }
    }
    for (const [h, up] of [[v.top, -1], [v.bottom, 1]]) {
      const y = h - up * PROBE, open = openAt(self, y);
      for (const s of solids) {
        if (y < s.lo || y > s.hi) continue;
        for (const r of cover(s.poly, pieces, [...open, ...hollowAt(s, y)])) if (Math.abs(areaOf(r)) > 1e-4) face(r.map(([x, z]: XZ) => [x, h, z]), 0, up, 0);
      }
    }
  }
  return idx.length ? { pos: Float32Array.from(pos), idx: Uint32Array.from(idx) } : null;
}

const made = new WeakMap<object, { cuts: readonly InsetCut[]; shade: Core | null }>();

export function keepCutShade(m: Model, buf: MeshBuf, all: Insets) {
  if (!all.any || !buf.ni) return;
  const cuts = all.near(m.box, 1).filter((c) => !(c instanceof WallCut) || c.building === m.id);
  if (!cuts.some((c) => c instanceof WallCut)) return;
  const key = m.detail ?? m;
  let k = made.get(key);
  if (!k || k.cuts.length !== cuts.length || k.cuts.some((c, i) => c !== cuts[i])) {
    let shade: Core | null = null;
    try { shade = cutShade(m, cuts); } catch (err) { console.warn(`buildings: no shade in the wall cuts of ${m.id}`, err); }
    made.set(key, (k = { cuts, shade }));
  }
  if (k.shade) addCore(buf, m.id, k.shade);
}
